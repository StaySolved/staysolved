// server/routes/safety.js

const express = require('express');
const { getFacilityTimezone } = require('../config/timezone.config');
const moment = require('moment-timezone');
const { searchRegex } = require('../utils/textSearch');
const router = express.Router();
const { APIError, catchAsync } = require('../utils/APIError');
const { auth, optionalAuth } = require('../middleware/auth');
const { isOptionOn } = require('../services/plantSettingsService');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const { auditLog } = require('../utils/auditLogger');
const responsePatterns = require('../utils/responseHelper');
const SafetyIncident = require('../models/SafetyIncident');
const { SafetyValidationChains } = require('../utils/validationRules');
const { logger } = require('../utils/errorHandler');
const { validationResult } = require('express-validator');
const multer = require('multer');
const {
  createMulterConfig,
  processFilesMetadata,
  deleteCloudinaryFiles,
  cleanupUploadedFiles
} = require('../utils/fileUtils');
const { DEFAULT_PAGE, DEFAULT_PAGE_SIZE_SMALL } = require('../constants/pagination');
const { SAFETY_INCIDENT_STATUS } = require('../constants/statusEnums');
const actionService = require('../services/actionService');
const { csvText } = require('../utils/csvText');

// Multer configuration for file uploads
const upload = multer(createMulterConfig('staysolved-safety-incidents', 'safety-incident'));

// ============= Business Logic Functions =============

/**
 * Generate incident number and save with atomic retry on collision
 */
async function generateAndSaveIncident(cleanedIncidentData) {
  const maxAttempts = 10;
  
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      
      // Generate incident number using existing logic
      const currentYear = new Date().getFullYear();
      
      // (a deleted incident keeps its number, so it counts here: its number is never given again)
      const lastIncident = await SafetyIncident.findOne({
        incidentNumber: new RegExp(`^SI-${currentYear}-\\d{4}$`)
      }).sort({ incidentNumber: -1 }).setOptions({ includeDeleted: true });
            
      const nextNumber = lastIncident 
        ? parseInt(lastIncident.incidentNumber.split('-')[2]) + 1
        : 1;
      
      const incidentNumber = `SI-${currentYear}-${nextNumber.toString().padStart(4, '0')}`;
      
      // Create and save incident atomically
      const incident = new SafetyIncident({
        ...cleanedIncidentData,
        incidentNumber,
        status: SAFETY_INCIDENT_STATUS.REPORTED
      });
      
      await incident.save();
      return incident;
         
    } catch (error) {
      // If duplicate key error on incidentNumber, retry
      if (error.code === 11000 && error.message.includes('incidentNumber')) {
        continue;
      }
      // For any other error, throw immediately
      throw error;
    }
  }
       
  throw new Error('Failed to generate unique incident number after maximum attempts');
}

/**
 * Check if incident requires escalation
 */
const requiresEscalation = (incident) => {
  const criticalConditions = [
    incident.daysOpen > 30 && incident.status !== SAFETY_INCIDENT_STATUS.CLOSED
  ];
  return criticalConditions.some(condition => condition === true);
};

/**
 * Validate incident data according to business rules
 */
const validateIncidentData = (incidentData) => {
  const errors = [];

  // Reporter validation
  if (!incidentData.reporterName?.trim()) {
    errors.push('Reporter name is required');
  }

  // Basic incident info validation
  if (!incidentData.areaDescription?.trim()) {
    errors.push('Area description is required');
  }
  if (!incidentData.location?.trim()) {
    errors.push('Location is required');
  }
  if (!incidentData.description?.trim()) {
    errors.push('Incident description is required');
  }
  if (!incidentData.immediateActions?.trim()) {
    errors.push('Immediate actions taken is required');
  }
  if (!incidentData.incidentTypes || incidentData.incidentTypes.length === 0) {
    errors.push('At least one incident type must be selected');
  }

  // Date validation
  if (!incidentData.dateOccurred) {
    errors.push('Incident date is required');
  } else {
    const incidentDate = new Date(incidentData.dateOccurred);
    const now = new Date();
    const oneYearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
    
    // (ten minutes of slack for a clock that runs a little ahead)
    if (incidentDate.getTime() > now.getTime() + 10 * 60 * 1000) {
      errors.push('Incident date cannot be in the future');
    }
    if (incidentDate < oneYearAgo) {
      errors.push('Incident date cannot be more than one year ago');
    }
  }

  // Time validation
  if (!incidentData.timeOccurred) {
    errors.push('Time is required');
  } else if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(incidentData.timeOccurred)) {
    errors.push('Time must be in HH:MM format');
  }

  // Type-specific validation
  if (incidentData.incidentTypes?.includes('injury')) {
    if (!incidentData.individualName?.trim()) {
      errors.push('Individual name is required for injury incidents');
    }
  }
  
  if (incidentData.incidentTypes?.includes('hazard')) {
    if (!incidentData.hazardDetails?.hazardType?.trim()) {
      errors.push('Hazard type is required for hazard incidents');
    }
  }

  return errors;
};

/**
 * What each picked kind of incident counts as (the plant's list, config/lists.js:
 * incident_types): the form's questions and the checks follow the meaning, so a plant's own
 * "Slip or trip" that counts as an injury asks who was hurt. A kind that is not the plant's
 * is refused; one that was switched off is kept on an incident that had it.
 * @param {string[]} types - the keys sent
 * @param {string[]} [had] - the keys the incident had already
 * @returns {Promise<string[]>} the meanings, in order
 */
const typesMeaning = async (types, had = []) => {
  const keys = Array.isArray(types) ? types : [];
  const byKey = await require('../services/listService').byKey('incident_types');
  const unknown = keys.filter(key => !byKey.has(key) || (byKey.get(key).switchedOffAt && !had.includes(key)));
  if (unknown.length) throw APIError.validation(`Not one of the plant's kinds of incident: ${unknown.join(', ')}`);
  return keys.map(key => byKey.get(key).means || key);
};

/**
 * Where it happened, picked from the plant's tree: the area or line's name becomes the
 * area's words. A place that is not in the tree is refused; none sent leaves the words as typed.
 */
const placeFrom = async (data) => {
  if (!data.area) return { ...data, area: null };
  const place = /^[a-f0-9]{24}$/i.test(String(data.area)) && await require('../models/Asset').findOne({ _id: data.area, role: { $in: ['area', 'line'] } }).inUse().select('name').lean();
  if (!place) throw APIError.validation('That place is not one of the plant\'s areas or lines');
  return { ...data, area: place._id, areaDescription: place.name };
};

// What a report says: the fields its form fills in
const REPORT_FIELDS = [
  'reporterName', 'reporterRelationship', 'injuredPersonSameAsReporter',
  'individualName', 'affectedIndividualType', 'department', 'jobTitle', 'supervisor',
  'dateOccurred', 'timeOccurred', 'area', 'areaDescription', 'location',
  'incidentTypes', 'description', 'immediateActions', 'incidentCauses', 'witnesses',
  'injuryDetails', 'fireDetails', 'damageDetails', 'environmentalDetails', 'securityDetails', 'hazardDetails'
];

/**
 * The report's own fields, and nothing else that was sent with them. Photos come only from
 * the files uploaded (a photo's record names the file that goes when the incident is
 * deleted), and the investigation, the corrective actions, the status and who closed it
 * are written only by their own routes.
 */
const reportOnly = data => Object.fromEntries(REPORT_FIELDS.filter(key => data[key] !== undefined).map(key => [key, data[key]]));

/**
 * Clean empty enum values from form data
 * @param {string[]} [means] - what the picked kinds count as (typesMeaning)
 */
const cleanEmptyEnumValues = (data, means = data.incidentTypes || []) => {
  const cleaned = { ...data };
  
  // Clean injury details enum fields
  if (cleaned.injuryDetails) {
    if (cleaned.injuryDetails.injurySide === '' || 
        (cleaned.injuryDetails.injurySide === 'both' && 
         !means.includes('injury'))) {
      delete cleaned.injuryDetails.injurySide;
    }
  }
  
  return cleaned;
};

/**
 * Get incident trends analytics
 */
/**
 * When it happened, as a moment. The form gives the plant's date and clock time; kept as a
 * bare date it became midnight UTC, which reads as the evening before in the Americas and
 * could be refused as "in the future" east of Greenwich.
 */
const occurredAt = (date, time) => {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const clock = /^\d{1,2}:\d{2}$/.test(time || '') ? time : '12:00';
  return moment.tz(`${date} ${clock}`, 'YYYY-MM-DD HH:mm', getFacilityTimezone()).toDate();
};

// Incidents per month, in the plant's months (one row per month)
const getIncidentTrends = async (match) => {
  const timezone = getFacilityTimezone();
  return SafetyIncident.aggregate([
    { $match: match },
    {
      $group: {
        _id: {
          year: { $year: { date: '$dateOccurred', timezone } },
          month: { $month: { date: '$dateOccurred', timezone } }
        },
        count: { $sum: 1 }
      }
    },
    {
      $sort: {
        '_id.year': 1,
        '_id.month': 1
      }
    }
  ]);
};

// Request logging middleware for safety routes
router.use((req, res, next) => {
  logger.info('Safety route accessed', {
    method: req.method,
    path: req.path,
    userId: req.user?.id
  });
  next();
});

// ============= Route Handlers =============

// GET /api/safety/incidents - Get all incidents with filtering
/**
 * Incidents hold health information. Only people who manage incidents, or hold
 * VIEW_SAFETY_PERSONAL_DETAILS, see the injured person's and witnesses' names; everyone else
 * gets the incident with those names left out.
 */
const canSeeNames = (user) => {
  const permissions = user?.permissions || [];
  return ['SUPER_ADMIN', 'MANAGE_SAFETY_INCIDENTS', 'VIEW_SAFETY_PERSONAL_DETAILS'].some(p => permissions.includes(p));
};

function forViewer(incident, user) {
  if (canSeeNames(user)) return incident;
  const hidden = { ...incident, namesHidden: true, individualName: null };
  if (Array.isArray(incident.witnesses)) hidden.witnesses = incident.witnesses.map(w => ({ ...w, name: null }));
  // The reporter was the injured person: their name would give it away
  if (incident.injuredPersonSameAsReporter) hidden.reporterName = null;
  return hidden;
}

router.get('/incidents',
  auth(['VIEW_SAFETY_INCIDENTS']), 
  readOperationsLimiter,
  catchAsync(async (req, res) => {
    
    const { status, startDate, endDate, q, page = DEFAULT_PAGE, limit = DEFAULT_PAGE_SIZE_SMALL } = req.query;
    // The dashboard's filter sends incidentTypes; type is the older name
    const type = req.query.type || req.query.incidentTypes;

    const query = {};
    if (status) query.status = status;
    // The search box: the incident number, what happened and where
    if (q && String(q).trim()) {
      const words = searchRegex(String(q).trim());
      query.$or = [{ incidentNumber: words }, { description: words }, { location: words }, { areaDescription: words }];
    }
    if (type) {
      if (Array.isArray(type)) {
        query.incidentTypes = { $in: type };
      } else {
        query.incidentTypes = type;
      }
    }
    if (startDate || endDate) {
      query.dateOccurred = {};
      if (startDate) query.dateOccurred.$gte = new Date(startDate);
      // A bare date as the end means through that day
      if (endDate) query.dateOccurred.$lte = /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? new Date(new Date(endDate).getTime() + 24 * 60 * 60 * 1000 - 1) : new Date(endDate);
    }


    const skip = (page - 1) * limit;

    
    // FIXED: Removed population of non-existent fields
    const [incidents, total] = await Promise.all([
      SafetyIncident.find(query)
        // Only populate fields that actually exist in the schema
        .populate({
          path: 'investigation.conductedBy',
          select: 'name email'
        })
        // Each corrective action is an action hung on the incident
        .populate('correctiveActions.action')
        .sort('-dateOccurred')
        .skip(skip)
        .limit(parseInt(limit)),
      SafetyIncident.countDocuments(query)
    ]);


    // Add escalation status to each incident
    const incidentsWithEscalation = incidents.map(incident => {
      const incidentObj = forViewer(incident.toJSON(), req.user);
      incidentObj.requiresEscalation = requiresEscalation(incident);
      return incidentObj;
    });

    const totalPages = Math.ceil(total / limit);

    responsePatterns.success(res, {
      incidents: incidentsWithEscalation,
      pagination: {
        currentPage: parseInt(page),
        totalPages,
        totalItems: total,
        itemsPerPage: parseInt(limit),
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1
      }
    });
  })
);

// GET /api/safety/incidents/export
router.get('/incidents/export',
  auth(['VIEW_SAFETY_INCIDENTS']),
  readOperationsLimiter,
  catchAsync(async (req, res) => {
    const { startDate, endDate, format = 'csv' } = req.query;
    
    const query = {};
    if (startDate || endDate) {
      query.dateOccurred = {};
      if (startDate) query.dateOccurred.$gte = new Date(startDate);
      if (endDate) query.dateOccurred.$lte = new Date(endDate);
    }

    const incidents = await SafetyIncident.find(query)
      .sort('-dateOccurred');

    if (format === 'csv') {
      const columns = ['Incident Number', 'Date Occurred', 'Types', 'Status', 'Reported By', 'Description', 'Location', 'Escalation Required'];
      const rows = incidents.map((incident) => {
        // (the injured person's name only for those who may see it)
        const { reporterName } = forViewer(incident.toJSON(), req.user);
        return {
          'Incident Number': incident.incidentNumber,
          'Date Occurred': incident.dateOccurred.toISOString().split('T')[0],
          Types: (incident.incidentTypes || []).join('; '),
          Status: incident.status,
          'Reported By': reporterName || 'Anonymous',
          Description: incident.description,
          Location: incident.location,
          'Escalation Required': requiresEscalation(incident) ? 'Yes' : 'No'
        };
      });

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=safety-incidents-${Date.now()}.csv`);
      res.send(csvText(columns, rows));
    } else {
      // Return JSON format
      const incidentsWithEscalation = incidents.map(incident => {
        const incidentObj = forViewer(incident.toJSON(), req.user);
        incidentObj.requiresEscalation = requiresEscalation(incident);
        return incidentObj;
      });
      
      responsePatterns.success(res, { incidents: incidentsWithEscalation });
    }
  })
);

// GET /api/safety/incidents/:id - Get single incident
router.get('/incidents/:id',
  auth(['VIEW_SAFETY_INCIDENTS']),
  readOperationsLimiter,
  catchAsync(async (req, res) => {

    // FIXED: Removed population of non-existent fields
    const incident = await SafetyIncident.findById(req.params.id)
      .populate({
        path: 'investigation.conductedBy',
        select: 'name email'
      })
          // Each corrective action is an action hung on the incident
          .populate('correctiveActions.action');

    if (!incident) {
      throw APIError.safetyIncidentNotFound(req.params.id, 'incident details retrieval');
    }

    const incidentObj = forViewer(incident.toJSON(), req.user);
    incidentObj.requiresEscalation = requiresEscalation(incident);

    responsePatterns.success(res, { incident: incidentObj });
  })
);

// POST /api/safety/incidents - Create new incident (PUBLIC - No Auth Required)
// Reporting an incident: signed in by default. A plant can allow reports without signing in
// (Plant Settings), so people report near-misses without fear of blame; those are text only
// and limited to 5 an hour per address, so nobody can fill the disk.
const anonymousReportLimiter = require('express-rate-limit')({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'error', code: 'RATE_LIMIT_EXCEEDED', message: 'Too many reports from this address. Try again in an hour, or sign in.' }
});

/**
 * POST /api/safety/near-miss   { words, area? }
 * A near miss in two taps: what could have happened, and where. It is an incident of the
 * plant's first kind that counts as a near miss, reported by the person now, and goes on to
 * be looked at like any other.
 */
// (reporting is open to anyone signed in, as the full report is)
router.post('/near-miss', [writeOperationsLimiter, auth()], catchAsync(async (req, res) => {
  const words = typeof req.body?.words === 'string' ? req.body.words.trim() : '';
  if (words.length < 10) throw APIError.validation('Say what could have happened, in a few words');
  if (words.length > 2000) throw APIError.validation('Keep it under 2,000 characters');
  const kind = (await require('../services/listService').entries('incident_types')).find(entry => entry.means === 'near_miss');
  if (!kind) throw APIError.validation('Your plant has no kind of incident that counts as a near miss');
  const where = await placeFrom({ area: req.body.area || null, areaDescription: '' });
  const now = new Date();
  const incident = await generateAndSaveIncident({
    reporterName: req.user.name, reporterRelationship: 'other',
    dateOccurred: now, timeOccurred: moment.tz(now, getFacilityTimezone()).format('HH:mm'),
    area: where.area, areaDescription: where.areaDescription || 'Not said', location: where.areaDescription || 'Not said',
    description: words, immediateActions: 'Reported as a near miss', incidentTypes: [kind.key], witnesses: []
  });
  responsePatterns.created(res, { incident }, 'Near miss reported: thank you');
}));

router.post('/incidents',
  writeOperationsLimiter,
  optionalAuth,
  catchAsync(async (req, res, next) => {
    if (req.user) return upload.array('photos', 5)(req, res, next);
    if (!(await isOptionOn('anonymousSafetyReports'))) {
      return next(APIError.unauthorized('Sign in to report a safety incident'));
    }
    // No photos without signing in: any file in the form is refused, nothing is stored
    return anonymousReportLimiter(req, res, (limited) => {
      if (limited) return next(limited);
      return upload.none()(req, res, error => next(error ? APIError.badRequest('Photos need a sign-in. Send the report without them, or sign in.') : undefined));
    });
  }),
  (req, res, next) => {
    if (req.files && req.files.length > 5) {
      return next(APIError.fileUploadFailed(
        'Too many photos uploaded', 
        req.files?.length || 0, 
        ['jpg', 'jpeg', 'png', 'gif', 'webp']
      ));
    }
    next();
  },
  catchAsync(async (req, res) => {


    try {
      // Parse incident data
      let incidentData;
      try {
        incidentData = JSON.parse(req.body.incidentData);
        incidentData.dateOccurred = occurredAt(incidentData.dateOccurred, incidentData.timeOccurred);
      } catch (e) {
        throw APIError.safetyReportingError(
          'incidentData',
          'Invalid incident data format - could not parse JSON',
          ['Check that incident data is properly formatted', 'Ensure all fields are correctly structured', 'Contact support if problem persists']
        );
      }

      // Where, picked from the tree, and the kinds by what they count as
      incidentData = await placeFrom(reportOnly(incidentData));
      const means = await typesMeaning(incidentData.incidentTypes);
      const validationErrors = validateIncidentData({ ...incidentData, incidentTypes: means });
      if (validationErrors.length > 0) {
        await cleanupUploadedFiles(req.files, 'safety-incident-validation');
        
        // Convert to safety reporting error with user-friendly guidance
        const allErrors = validationErrors.join('; ');
        
        throw APIError.safetyReportingError(
          'form_validation',
          allErrors,
          [
            'Please review and complete all required fields',
            'Ensure contact information is accurate for follow-up',
            'Provide detailed description of what happened',
            'Include date and time when incident occurred'
          ]
        );
      }

      // Process photos if uploaded
      if (req.files && req.files.length > 0) {
        incidentData.photos = processFilesMetadata(req.files);
      }

      // Filter empty witnesses as required by server
      const cleanFormData = {
        ...incidentData,
        // (a report sent with no witness list at all is fine too)
        witnesses: (Array.isArray(incidentData.witnesses) ? incidentData.witnesses : []).filter(w => String(w?.name || '').trim() !== '')
      };

      // Clean empty enum values to prevent Mongoose validation errors
      const cleanedIncidentData = cleanEmptyEnumValues(cleanFormData, means);

      // Generate incident number and save with atomic retry logic
      const incident = await generateAndSaveIncident(cleanedIncidentData);

      logger.info('Safety incident created successfully (no auth)', {
        incidentId: incident._id,
        incidentNumber: incident.incidentNumber,
        reporterName: incidentData.reporterName,
        incidentTypes: incident.incidentTypes,
        photoCount: req.files?.length || 0
      });

      responsePatterns.success(res, { incident }, 'Safety incident reported successfully - thank you for helping keep our workplace safe');

    } catch (error) {

      await cleanupUploadedFiles(req.files, 'safety-incident-creation');
      
      // Use public safety error response for better UX
      if (error.code === 'SAFETY_REPORTING_ERROR' || error.code === 'FILE_UPLOAD_FAILED') {
        return responsePatterns.publicSafetyError(res, error, {
          facilityName: process.env.FACILITY_NAME || 'Manufacturing Facility',
          emergencyNumber: process.env.EMERGENCY_NUMBER || '911'
        });
      }
      
      throw error;
    }
  })
);

// PUT /api/safety/incidents/:id - Update incident
router.put('/incidents/:id',
  auth(['MANAGE_SAFETY_INCIDENTS']), 
  writeOperationsLimiter,
  upload.array('photos', 5),
  (req, res, next) => {
    if (req.files && req.files.length > 5) {
      return next(APIError.fileUploadFailed(
        'Too many photos for incident update',
        req.files?.length || 0,
        ['jpg', 'jpeg', 'png', 'gif', 'webp']
      ));
    }
    next();
  },
  catchAsync(async (req, res) => {
    const incident = await SafetyIncident.findById(req.params.id);
    if (!incident) throw APIError.safetyIncidentNotFound(req.params.id, 'incident update');
    if (incident.status === SAFETY_INCIDENT_STATUS.CLOSED) {
      throw APIError.incidentStatusConflict(SAFETY_INCIDENT_STATUS.CLOSED, 'update incident', [SAFETY_INCIDENT_STATUS.REPORTED, SAFETY_INCIDENT_STATUS.UNDER_INVESTIGATION, SAFETY_INCIDENT_STATUS.ACTION_REQUIRED]);
    }

    try {
      // Parse incident data
      let incidentData;
      try {
        incidentData = JSON.parse(req.body.incidentData);
        incidentData.dateOccurred = occurredAt(incidentData.dateOccurred, incidentData.timeOccurred);
      } catch (e) {
        throw APIError.safetyReportingError(
          'incidentData',
          'Invalid incident data format during update',
          ['Verify incident data is properly formatted', 'Check for valid JSON structure', 'Contact support if issue persists']
        );
      }

      // Where, picked from the tree, and the kinds by what they count as (one the incident had stays)
      incidentData = await placeFrom(reportOnly(incidentData));
      const means = await typesMeaning(incidentData.incidentTypes, incident.incidentTypes || []);
      const validationErrors = validateIncidentData({ ...incidentData, incidentTypes: means });
      if (validationErrors.length > 0) {
        await cleanupUploadedFiles(req.files, 'safety-incident-update-validation');
        
        const allErrors = validationErrors.join('; ');
        throw APIError.safetyReportingError(
          'form_validation',
          `Incident update validation failed: ${allErrors}`,
          [
            'Review and correct all highlighted fields',
            'Ensure all required information is complete',
            'Contact safety officer if assistance needed'
          ]
        );
      }

      // Handle photo removal
      if (req.body.removePhotos) {
        const photosToRemove = Array.isArray(req.body.removePhotos) 
          ? req.body.removePhotos 
          : [req.body.removePhotos];

        const cloudinaryIds = [];
        photosToRemove.forEach(photoId => {
          const photo = incident.photos.find(p => 
            p._id.toString() === photoId || p.cloudinaryId === photoId
          );
          if (photo && photo.cloudinaryId) {
            cloudinaryIds.push(photo.cloudinaryId);
          }
        });

        if (cloudinaryIds.length > 0) {
          await deleteCloudinaryFiles(cloudinaryIds, 'safety-incident-update');
        }

        incident.photos = incident.photos.filter(photo => 
          !photosToRemove.includes(photo._id.toString()) && 
          !photosToRemove.includes(photo.cloudinaryId)
        );
      }

      // Handle new photo uploads
      if (req.files && req.files.length > 0) {
        const newPhotos = processFilesMetadata(req.files);
        incident.photos = [...(incident.photos || []), ...newPhotos];
      }

      // Clean and update incident data
      const cleanedData = cleanEmptyEnumValues(incidentData, means);
      Object.assign(incident, cleanedData);
      
      incident.lastUpdatedBy = req.user.id;
      incident.lastUpdatedAt = new Date();

      await incident.save();

      logger.info('Safety incident updated', {
        incidentId: incident._id,
        updatedBy: req.user.id,
        changes: Object.keys(cleanedData)
      });

      responsePatterns.success(res, { incident }, 'Incident updated successfully');

    } catch (error) {
      await cleanupUploadedFiles(req.files, 'safety-incident-update');
      throw error;
    }
  })
);

// POST /api/safety/incidents/:id/investigation - Add investigation
router.post('/incidents/:id/investigation',
  auth(['MANAGE_SAFETY_INCIDENTS']), 
  writeOperationsLimiter,
  ...SafetyValidationChains.addIncidentInvestigation,
  catchAsync(async (req, res) => {
    const incident = await SafetyIncident.findById(req.params.id);
    if (!incident) throw APIError.safetyIncidentNotFound(req.params.id, 'investigation assignment');
    if (incident.status === SAFETY_INCIDENT_STATUS.CLOSED) {
      throw APIError.incidentStatusConflict(SAFETY_INCIDENT_STATUS.CLOSED, 'add investigation', [SAFETY_INCIDENT_STATUS.REPORTED, SAFETY_INCIDENT_STATUS.UNDER_INVESTIGATION]);
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw APIError.validationWithGuidance(
        'Investigation details validation failed',
        errors.array(),
        [
          'Provide detailed root cause analysis',
          'Include all contributing factors',
          'Document investigation findings thoroughly',
          'Contact safety officer for investigation guidance'
        ]
      );
    }

    const { rootCause, contributingFactors, findings } = req.body;

    incident.investigation = {
      rootCause,
      contributingFactors: contributingFactors || [],
      findings,
      conductedBy: req.user.id,
      dateCompleted: new Date()
    };

    incident.status = SAFETY_INCIDENT_STATUS.UNDER_INVESTIGATION;
    await incident.save();

    logger.info('Investigation added to safety incident', {
      incidentId: incident._id,
      conductedBy: req.user.id,
      rootCause
    });

    responsePatterns.success(res, { incident }, 'Investigation details added successfully');
  })
);

// POST /api/safety/incidents/:id/corrective-actions - Add corrective action
router.post('/incidents/:id/corrective-actions',
  auth(['MANAGE_SAFETY_INCIDENTS']), 
  writeOperationsLimiter,
  ...SafetyValidationChains.addCorrectiveAction,
  catchAsync(async (req, res) => {

    const incident = await SafetyIncident.findById(req.params.id);
    if (!incident) throw APIError.safetyIncidentNotFound(req.params.id, 'corrective action assignment');
    if (incident.status === SAFETY_INCIDENT_STATUS.CLOSED) {
      throw APIError.incidentStatusConflict(SAFETY_INCIDENT_STATUS.CLOSED, 'add corrective actions', [SAFETY_INCIDENT_STATUS.REPORTED, SAFETY_INCIDENT_STATUS.UNDER_INVESTIGATION, SAFETY_INCIDENT_STATUS.ACTION_REQUIRED]);
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw APIError.validationWithGuidance(
        'Corrective action details validation failed',
        errors.array(),
        [
          'Provide specific action description',
          'Assign to qualified personnel',
          'Set realistic target completion date',
          'Include action type and priority level'
        ]
      );
    }

    const { action, type, assignedTo, targetDate, notes } = req.body;

    // What is to be done, whose it is and by when is an action hung on the incident: it is
    // in that person's list, overdue once its day has passed, and checked after it is done
    const made = await actionService.create({
      what: action, owner: assignedTo, due: { date: String(targetDate).slice(0, 10) }, note: notes, check: true,
      about: { kind: 'safety', item: incident._id, name: incident.incidentNumber }
    }, req.user);
    incident.correctiveActions.push({ action: made._id, type });

    if (incident.status === SAFETY_INCIDENT_STATUS.REPORTED || incident.status === SAFETY_INCIDENT_STATUS.UNDER_INVESTIGATION) {
      incident.status = SAFETY_INCIDENT_STATUS.ACTION_REQUIRED;
    }

    await incident.save();
    await incident.populate('correctiveActions.action');

    logger.info('Corrective action added to safety incident', {
      incidentId: incident._id,
      assignedTo,
      createdBy: req.user.id
    });

    responsePatterns.success(res, { incident, action: made }, 'Corrective action added successfully');
  })
);

// PUT /api/safety/incidents/:incidentId/corrective-actions/:actionId - Update corrective action
router.put('/incidents/:incidentId/corrective-actions/:actionId',
  auth(['MANAGE_SAFETY_INCIDENTS']), 
  writeOperationsLimiter,
  ...SafetyValidationChains.updateCorrectiveAction,
  catchAsync(async (req, res) => {

    const { incidentId, actionId } = req.params;
    const { status, effectiveness, notes } = req.body;

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw APIError.validationWithGuidance('Corrective action update validation failed', errors.array(), ['Pick open, done or verified']);
    }

    const incident = await SafetyIncident.findById(incidentId);
    if (!incident) throw APIError.safetyIncidentNotFound(incidentId, 'corrective action update');
    if (!incident.correctiveActions.some(entry => String(entry.action) === actionId)) {
      throw APIError.resourceNotFoundWithContext('Corrective Action', actionId, `incident ${incident.incidentNumber}`);
    }

    // The steps are the action's own (services/actionService.js): done, checked, or open again
    if (notes) await actionService.note(actionId, { text: notes }, req.user);
    const steps = {
      open: () => actionService.reopen(actionId, req.user),
      done: () => actionService.done(actionId, {}, req.user),
      verified: () => actionService.check(actionId, { effectiveness }, req.user)
    };
    const action = await steps[status]();
    await incident.populate('correctiveActions.action');

    logger.info('Corrective action updated', { incidentId, actionId, newStatus: status, updatedBy: req.user.id });

    responsePatterns.success(res, { incident, action }, 'Corrective action updated successfully');
  })
);

// PUT /api/safety/incidents/:id/close - Close incident
router.put('/incidents/:id/close',
  auth(['MANAGE_SAFETY_INCIDENTS']), 
  writeOperationsLimiter,
  catchAsync(async (req, res) => {
    const incident = await SafetyIncident.findById(req.params.id);
    if (!incident) throw APIError.safetyIncidentNotFound(req.params.id, 'incident closure');
    if (incident.status === SAFETY_INCIDENT_STATUS.CLOSED) {
      throw APIError.incidentStatusConflict(SAFETY_INCIDENT_STATUS.CLOSED, 'close incident', []);
    }

    // Every corrective action is done and checked (or was dropped) before the incident closes
    const actions = await actionService.hungOn('safety', incident._id);
    const unfinished = actions.filter(action => action.state !== 'dropped' && !(action.state === 'done' && action.check?.at));
    if (unfinished.length) {
      throw APIError.complianceViolation(
        'All corrective actions must be verified before incident closure',
        `${unfinished.length} corrective actions are not yet verified`,
        'high'
      );
    }

    incident.status = SAFETY_INCIDENT_STATUS.CLOSED;
    incident.closedBy = req.user.id;
    incident.closedDate = new Date();
    await incident.save();

    logger.info('Safety incident closed', {
      incidentId: incident._id,
      closedBy: req.user.id
    });

    responsePatterns.success(res, { incident }, 'Incident closed successfully');
  })
);

// DELETE /api/safety/incidents/:id - Delete incident
router.delete('/incidents/:id',
  auth(['MANAGE_SAFETY_INCIDENTS']),
  writeOperationsLimiter,
  catchAsync(async (req, res) => {
    const incident = await SafetyIncident.findById(req.params.id);
    if (!incident) throw APIError.safetyIncidentNotFound(req.params.id, 'incident deletion');

    // Delete associated photos from Cloudinary
    if (incident.photos && incident.photos.length > 0) {
      const publicIds = incident.photos.map(photo => photo.cloudinaryId || photo.filename);
      await deleteCloudinaryFiles(publicIds, 'safety-incident-deletion');
    }

    // The audit log is read by people who may not see these names, so it keeps the incident
    // without them; the incident itself stays in the database, marked deleted
    const beforeSnapshot = forViewer(incident.toObject(), null);
    await incident.softDelete(req.user.id);

    auditLog(req, {
      action: 'DELETE',
      category: 'system',
      entityType: 'SafetyIncident',
      entityId: incident._id,
      entityName: incident.incidentNumber || incident._id,
      before: beforeSnapshot,
      after: null
    });

    logger.info('Safety incident soft-deleted', {
      incidentId: req.params.id,
      incidentNumber: incident.incidentNumber,
      deletedBy: req.user.id,
      deletedPhotoCount: incident.photos?.length || 0
    });

    responsePatterns.success(res, {}, 'Incident deleted successfully');
  })
);

// GET /api/safety/analytics - Get analytics
router.get('/analytics',
  auth(['VIEW_SAFETY_INCIDENTS']), 
  readOperationsLimiter,
  catchAsync(async (req, res) => {

    // The period asked for (none: all time). A bare date as the end means through that day.
    const { startDate, endDate } = req.query;
    const start = startDate ? new Date(startDate) : null;
    let end = endDate ? new Date(endDate) : new Date();
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) end = new Date(end.getTime() + 24 * 60 * 60 * 1000 - 1);
    if ((start && Number.isNaN(start.getTime())) || Number.isNaN(end.getTime())) {
      throw APIError.badRequest('startDate and endDate must be dates');
    }
    const dateRange = { ...(start && { $gte: start }), $lte: end };
    const inPeriod = { dateOccurred: dateRange };

    const pipeline = [
      { $match: inPeriod },
      {
        $facet: {
          totalStats: [
            {
              $group: {
                _id: null,
                totalIncidents: { $sum: 1 },
                openIncidents: {
                  $sum: { $cond: [{ $ne: ['$status', 'closed'] }, 1, 0] }
                },
                avgResolutionTime: {
                  $avg: {
                    $cond: [
                      { $eq: ['$status', 'closed'] },
                      { $subtract: ['$closedDate', '$createdAt'] },
                      null
                    ]
                  }
                }
              }
            }
          ],
          byType: [
            { $unwind: '$incidentTypes' },
            {
              $group: {
                _id: '$incidentTypes',
                count: { $sum: 1 }
              }
            }
          ],
          byStatus: [
            {
              $group: {
                _id: '$status',
                count: { $sum: 1 }
              }
            }
          ]
        }
      }
    ];

    const [analytics] = await SafetyIncident.aggregate(pipeline);
    // Open for more than 30 days, whatever period is on screen
    const overdue = await SafetyIncident.countDocuments({
      status: { $ne: 'closed' },
      createdAt: { $lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
    });
    analytics.requiresEscalation = [{ count: overdue }];

    const trends = await getIncidentTrends(inPeriod);

    responsePatterns.success(res, {
      analytics: {
        ...analytics,
        trends
      },
      dateRange: {
        startDate: start,
        endDate: end
      }
    });
  })
);

router.use((err, req, res, next) => {
  next(err);
});

module.exports = router;