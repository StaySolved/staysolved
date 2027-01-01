// safetyValidations.js - CORRECTED VERSION

import * as yup from 'yup';
import { INCIDENT_TYPES } from '../components/app/config/safetyConstants';
import i18n from '../i18n';

// Shared validation patterns
const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Reporter schema - unchanged
const reporterSchema = yup.object({
  reporterName: yup.string()
    .trim()
    .required(() => i18n.t('safety:validations.reporterNameIsRequired'))
    .max(100, () => i18n.t('safety:validations.nameCannotExceed100Characters')),
  
  reporterRelationship: yup.string()
    .oneOf(['victim', 'witness', 'supervisor', 'coworker', 'contractor', 'visitor', 'other'])
    .default('other')
});

// Basic info schema - unchanged
const basicInfoSchema = yup.object({
  dateOccurred: yup.date()
    .required(() => i18n.t('safety:validations.incidentDateIsRequired'))
    .max(new Date(), () => i18n.t('safety:validations.dateNotFuture'))
    .min(
      new Date(Date.now() - 365 * 24 * 60 * 60 * 1000),
      () => i18n.t('safety:validations.dateWithinYear')
    ),
  
  timeOccurred: yup.string()
    .required(() => i18n.t('safety:validations.timeIsRequired'))
    .matches(timeRegex, () => i18n.t('safety:validations.timeMustBeInHh')),
  
  areaDescription: yup.string()
    .trim()
    .required(() => i18n.t('safety:validations.areaDescriptionIsRequired'))
    .max(200, () => i18n.t('safety:validations.areaDescriptionCannotExceed200')),
  
  location: yup.string()
    .trim()
    .required(() => i18n.t('safety:validations.locationIsRequired'))
    .max(200, () => i18n.t('safety:validations.locationCannotExceed200Characters')),
  
  description: yup.string()
    .trim()
    .required(() => i18n.t('safety:validations.incidentDescriptionIsRequired'))
    .min(10, () => i18n.t('safety:validations.descriptionMustBeAtLeast'))
    .max(2000, () => i18n.t('safety:validations.descriptionCannotExceed2000Characters')),
  
  immediateActions: yup.string()
    .trim()
    .required(() => i18n.t('safety:validations.immediateActionsTakenIsRequired'))
    .max(500, () => i18n.t('safety:validations.immediateActionsCannotExceed500')),
  
  incidentTypes: yup.array()
    // (what each counts as, one of the seven the app knows: the form checks by meaning)
    .min(1, () => i18n.t('safety:validations.atLeastOneIncidentType'))
    .of(yup.string().oneOf(Object.keys(INCIDENT_TYPES)))
});

// Employee schema
const employeeSchema = yup.object({
  individualName: yup.string().trim().max(100),
  department: yup.string().trim().max(100),
  jobTitle: yup.string().trim().max(100),
  supervisor: yup.string().trim().max(100),
  injuredPersonSameAsReporter: yup.boolean()
}).when('$incidentTypes', (incidentTypes, schema) => {
  if (incidentTypes?.includes('injury')) {
    return schema.shape({
      individualName: yup.string().trim().required(i18n.t('safety:validations.individualNameIsRequiredFor')),
      department: yup.string().trim().required(i18n.t('safety:validations.departmentIsRequiredForInjury')),
      jobTitle: yup.string().trim().required(i18n.t('safety:validations.jobTitleIsRequiredFor')),
      supervisor: yup.string().trim().required(i18n.t('safety:validations.supervisorIsRequiredForInjury'))
    });
  }
  return schema;
});

// CORRECTED: Type-specific schemas using lazy evaluation
const injuryDetailsSchema = yup.lazy((value) => {
  // If the value is undefined or null, no validation needed
  if (value === undefined || value === null) {
    return yup.mixed().notRequired();
  }
  
  return yup.object({
    bodyParts: yup.array().of(yup.string()),
    injuryTypes: yup.array().of(yup.string()),
    treatmentProvided: yup.string().trim().max(500),
    medicalTreatment: yup.boolean(),
    medicalTreatmentRefused: yup.boolean(),
    injurySide: yup.mixed().oneOf(['right', 'left', 'both', undefined, null])
  }).when('$incidentTypes', (incidentTypes, schema) => {
    if (incidentTypes?.includes('injury')) {
      return schema.shape({
        bodyParts: yup.array().min(1, i18n.t('safety:validations.atLeastOneBodyPart')),
        injuryTypes: yup.array().min(1, i18n.t('safety:validations.atLeastOneInjuryType'))
      });
    }
    return schema;
  });
});

const fireDetailsSchema = yup.lazy((value) => {
  if (value === undefined || value === null) {
    return yup.mixed().notRequired();
  }
  
  return yup.object({
    extinguisherUsed: yup.boolean(),
    extinguisherLocation: yup.string().trim().max(200),
    materialBurning: yup.string().trim().max(200),
    fireSize: yup.string().oneOf(['small', 'medium', 'large']).default('small'),
    fireControlled: yup.boolean().default(true),
    evacuationRequired: yup.boolean().default(false)
  });
});

const damageDetailsSchema = yup.lazy((value) => {
  if (value === undefined || value === null) {
    return yup.mixed().notRequired();
  }
  
  return yup.object({
    equipmentInvolved: yup.string().trim().max(500),
    damageExtent: yup.mixed().oneOf(['minor', 'moderate', 'severe', undefined, null]),
    productionImpact: yup.string().trim().max(1000)
  }).when('$incidentTypes', (incidentTypes, schema) => {
    if (incidentTypes?.includes('property_damage')) {
      return schema.shape({
        equipmentInvolved: yup.string().trim().required(i18n.t('safety:validations.equipmentInvolvedIsRequiredFor'))
      });
    }
    return schema;
  });
});

const environmentalDetailsSchema = yup.lazy((value) => {
  if (value === undefined || value === null) {
    return yup.mixed().notRequired();
  }
  
  return yup.object({
    materialInvolved: yup.string().trim().max(200),
    quantityEstimate: yup.string().trim().max(100),
    containmentActions: yup.string().trim().max(1000),
    spillContained: yup.boolean().default(true),
    evacuationRequired: yup.boolean().default(false)
  }).when('$incidentTypes', (incidentTypes, schema) => {
    if (incidentTypes?.includes('environmental')) {
      return schema.shape({
        materialInvolved: yup.string().trim().required(i18n.t('safety:validations.materialInvolvedIsRequiredFor'))
      });
    }
    return schema;
  });
});

const securityDetailsSchema = yup.lazy((value) => {
  if (value === undefined || value === null) {
    return yup.mixed().notRequired();
  }
  
  return yup.object({
    incidentType: yup.mixed(), // Just mixed, validation added conditionally
    evacuationRequired: yup.boolean().default(false)
  }).when('$incidentTypes', (incidentTypes, schema) => {
    if (incidentTypes?.includes('security')) {
      return schema.shape({
        incidentType: yup.string()
          .oneOf(['unauthorized_access', 'theft', 'vandalism', 'workplace_violence', 'other'])
          .required(i18n.t('safety:validations.securityIncidentTypeIsRequired'))
      });
    }
    return schema;
  });
});

const hazardDetailsSchema = yup.lazy((value) => {
  if (value === undefined || value === null) {
    return yup.mixed().notRequired();
  }
  
  return yup.object({
    hazardType: yup.mixed() // Just mixed, validation added conditionally
  }).when('$incidentTypes', (incidentTypes, schema) => {
    if (incidentTypes?.includes('hazard')) {
      return schema.shape({
        hazardType: yup.string()
          .oneOf([
            // Equipment/Machinery
            'unguarded_machinery', 'pinch_points', 'hot_surfaces', 'rotating_equipment', 'sharp_edges', 'defective_equipment',
            // Automation/Safety Systems  
            'failed_safety_device', 'malfunctioning_estop', 'robot_safety_barrier',
            // Environmental
            'poor_lighting', 'temperature_extreme', 'ventilation_inadequate', 'noise_excessive', 'air_quality', 'humidity_extreme',
            // Facility/Housekeeping
            'slip_hazard', 'blocked_exit', 'blocked_aisle', 'unstable_stacking', 'spill_leak', 'debris',
            // Electrical
            'exposed_wiring', 'damaged_electrical',
            // Chemical/Material
            'improper_storage', 'unlabeled_chemical', 'missing_sds'
          ])
          .required(i18n.t('safety:validations.hazardTypeIsRequiredFor'))
      });
    }
    return schema;
  });
});

// Incident causes schema - CORRECTED
const incidentCausesSchema = yup.object({
  causes: yup.array().of(yup.string()),
  exposures: yup.array().of(yup.string())
}).when('$incidentTypes', (incidentTypes, schema) => {
  // Handle both array and nested array cases
  const types = Array.isArray(incidentTypes?.[0]) ? incidentTypes[0] : incidentTypes;
  
  
  // Check if it's ONLY a near miss
  if (types?.length === 1 && types[0] === 'near_miss') {
    return schema;
  }
  
  // For all other incident types, require at least one cause
  if (types?.length > 0) {
    return schema.shape({
      causes: yup.array().of(yup.string()).min(1, i18n.t('safety:validations.atLeastOneIncidentCause'))
    });
  }
  
  return schema;
});

// Witness schema - unchanged
const witnessSchema = yup.object({
  name: yup.string().trim().max(100),
  witnessedDirectly: yup.boolean().default(true)
});

// Complete incident schema
export const incidentSchema = yup.object({
  // Required sections
  ...reporterSchema.fields,
  ...basicInfoSchema.fields,
  
  // Conditional sections
  ...employeeSchema.fields,
  
  // Type-specific details
  injuryDetails: injuryDetailsSchema,
  fireDetails: fireDetailsSchema,
  damageDetails: damageDetailsSchema,
  environmentalDetails: environmentalDetailsSchema,
  securityDetails: securityDetailsSchema,
  hazardDetails: hazardDetailsSchema,
  
  // Analysis
  incidentCauses: incidentCausesSchema,
  
  // Optional
  witnesses: yup.array().of(witnessSchema).default([])
});

// Validation function - unchanged
export const validateIncidentData = async (data) => {
  try {
    const validatedData = await incidentSchema.validate(data, { 
      abortEarly: false,
      context: { incidentTypes: data.incidentTypes }
    });
    return { valid: true, data: validatedData, errors: {} };
  } catch (err) {
    if (err.inner) {
      const errors = {};
      err.inner.forEach(error => {
        errors[error.path] = error.message;
      });
      return { valid: false, errors, data: null };
    }
    return { valid: false, errors: { _error: err.message }, data: null };
  }
};

// Field-level validation for real-time feedback
export const validateField = async (fieldPath, value, context = {}) => {
  try {
    const fieldSchema = yup.reach(incidentSchema, fieldPath);
    await fieldSchema.validate(value, { context });
    return { valid: true, error: null };
  } catch (err) {
    return { valid: false, error: err.message };
  }
};