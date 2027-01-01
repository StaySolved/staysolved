// server/models/SafetyIncident.js - Pure Data Schema

const mongoose = require('mongoose');
const { Schema } = mongoose;
const TimezoneService = require('../utils/timezoneService');
const softDelete = require('./plugins/softDeletePlugin');
const { SAFETY_INCIDENT_STATUS, REPORTER_RELATIONSHIP, AFFECTED_INDIVIDUAL_TYPE } = require('../constants/statusEnums');

// Sub-schemas for type-specific details
const injuryDetailsSchema = new Schema({
  bodyParts: [{
    type: String,
    enum: [
      'face', 'nose', 'eye', 'chin', 'mouth', 'skull', 'scalp', 'ear', 'neck', 'chest', 
      'shoulder', 'lung', 'arm', 'elbow', 'wrist', 'hand', 'finger', 'abdomen', 'back', 
      'side', 'rib', 'groin', 'hip_buttocks', 'leg', 'thigh', 'knee', 'ankle', 'feet', 
      'toe', 'internal', 'other'
    ]
  }],
  injuryTypes: [{
    type: String,
    enum: [
      'abrasion', 'allergic_reaction', 'amputation', 'avulsion', 'broken_chipped_teeth',
      'break_fracture', 'blister', 'bruise_contusion', 'chemical_burn', 'cartilage_ligament_damage',
      'flash_burn', 'hearing_impairment', 'respiratory_condition', 'heat_burn', 'electrical_burn',
      'concussion', 'dermatitis', 'dislocation', 'electric_shock', 'foreign_body', 'heart_attack',
      'heat_stress', 'infection', 'inhalation', 'insect_bite', 'laceration', 'puncture',
      'cumulative_trauma', 'rupture_hernia', 'sprain_strain', 'vision_impairment', 'other'
    ]
  }],
  treatmentProvided: {
    type: String,
    trim: true,
    maxlength: 500
  },
  medicalTreatment: {
    type: Boolean,
    default: false
  },
  medicalTreatmentRefused: {
    type: Boolean,
    default: false
  },
  injurySide: {
    type: String,
    enum: ['right', 'left', 'both'],
    default: 'both'
  },

});

const fireDetailsSchema = new Schema({
  extinguisherUsed: {
    type: Boolean,
    default: false
  },
  extinguisherLocation: {
    type: String,
    trim: true,
    maxlength: 200
  },
  materialBurning: {
    type: String,
    trim: true,
    maxlength: 200
  },
  fireSize: {
    type: String,
    enum: ['small', 'medium', 'large'],
    default: 'small'
  },
  fireControlled: {
    type: Boolean,
    default: true
  },
  evacuationRequired: {
    type: Boolean,
    default: false
  }
});

const damageDetailsSchema = new Schema({
  equipmentInvolved: {
    type: String,
    trim: true,
    maxlength: 500
  },
  damageExtent: {
    type: String,
    enum: ['minor', 'moderate', 'severe']
  },
  productionImpact: {
    type: String,
    trim: true,
    maxlength: 1000
  }
});

const environmentalDetailsSchema = new Schema({
  materialInvolved: {
    type: String,
    trim: true,
    maxlength: 200
  },
  quantityEstimate: {
    type: String,
    trim: true,
    maxlength: 100
  },
  containmentActions: {
    type: String,
    trim: true,
    maxlength: 1000
  },
  spillContained: {
    type: Boolean,
    default: true
  },
  evacuationRequired: {
    type: Boolean,
    default: false
  }
});

const securityDetailsSchema = new Schema({
  incidentType: {
    type: String,
    enum: ['unauthorized_access', 'theft', 'vandalism', 'workplace_violence', 'other']
  },
  evacuationRequired: {
    type: Boolean,
    default: false
  }
});

const hazardDetailsSchema = new Schema({
  hazardType: {
    type: String,
    enum: [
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
    ]
  }
});

const incidentCausesSchema = new Schema({
  causes: [{
    type: String,
    enum: [
      // Injury causes
      'caught_between', 'caught_in', 'caught_on', 'struck_by', 'struck_against',
      'slip_trip_fall_elevation', 'slip_trip_fall_level', 'overexertion_lifting',
      'overexertion_pushing', 'repeated_motion',
      
      // Fire causes
      'electrical_malfunction', 'hot_work', 'equipment_overheating',
      'chemical_reaction', 'improper_storage', 'smoking_materials',
      
      // Environmental causes
      'equipment_failure', 'overfilling', 'pipe_rupture', 'improper_handling',
      'storage_failure', 'transport_accident', 'valve_failure',
      
      // Security causes
      'access_control_failure', 'policy_violation', 'unauthorized_entry',
      'workplace_violence', 'theft_attempt',
      
      // Hazard causes
      'unsafe_condition', 'defective_safeguard', 'malfunctioning_safety_device',
      'bypassed_safety_system', 'inadequate_lighting', 'blocked_emergency_route',
      'housekeeping_hazard', 'temperature_hazard', 'chemical_storage_issue',
      'ventilation_failure', 'electrical_hazard', 'ergonomic_hazard',
      
      // Property damage causes
      'equipment_malfunction', 'collision', 'improper_use', 'maintenance_failure',
      'weather_damage', 'wear_and_tear'
    ]
  }],
  exposures: [{
    type: String,
    enum: [
      'airborne_dust', 'acids_chemicals', 'vapors_mists', 'electricity', 'cold', 'heat',
      'noise', 'welding_flash', 'other'
    ]
  }]
});

const investigationSchema = new Schema({
  conductedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  dateCompleted: {
    type: Date
  },
  rootCause: {
    type: String,
    enum: [
      'unsafe_condition',
      'equipment_failure',
      'procedure_violation',
      'inadequate_procedure',
      'inadequate_training',
      'human_error',
      'ppe_issue',
      'environmental_factor',
      'other'
    ]
  },
  contributingFactors: [{
    type: String,
    enum: [
      'fatigue',
      'time_pressure',
      'inadequate_lighting',
      'weather_conditions',
      'equipment_maintenance',
      'training_gaps',
      'communication_failure',
      'workplace_organization',
      'other'
    ]
  }],
  findings: {
    type: String,
    trim: true,
    maxlength: 1000
  }
});

// A corrective action is an action hung on the incident (models/Action.js: what is to be
// done, whose it is, by when, done and checked). The incident keeps only which kind it is.
const correctiveActionSchema = new Schema({
  action: { type: Schema.Types.ObjectId, ref: 'Action', required: true },
  // The key of one of the plant's kinds (the list "corrective_action_kinds", config/lists.js)
  type: { type: String, trim: true }
});

const photoAttachmentSchema = new Schema({
  filename: String,
  originalName: String,
  url: String,
  cloudinaryId: String,
  mimeType: String,
  size: Number,
  uploadedAt: { type: Date, default: Date.now },
  description: String
});

const witnessSchema = new Schema({
  name: {
    type: String,
    trim: true,
    maxlength: 100
  },
  witnessedDirectly: {
    type: Boolean,
    default: true
  }
});

const safetyIncidentSchema = new Schema({
  incidentNumber: {
    type: String,
    unique: true,
    sparse: true
  },
  
  // Reporter Information
  reporterName: {
    type: String,
    trim: true,
    maxlength: 100
  },
  reporterRelationship: {
    type: String,
    enum: REPORTER_RELATIONSHIP.values,
    default: REPORTER_RELATIONSHIP.OTHER
  },
  
  // Incident Details
  dateOccurred: {
    type: Date
  },
  timeOccurred: {
    type: String
  },
  
  // Individual Information
  individualName: {
    type: String,
    trim: true,
    maxlength: 100
  },
  affectedIndividualType: {
    type: String,
    enum: AFFECTED_INDIVIDUAL_TYPE.values,
    default: AFFECTED_INDIVIDUAL_TYPE.EMPLOYEE
  },
  department: {
    type: String,
    trim: true,
    maxlength: 100
  },
  jobTitle: {
    type: String,
    trim: true,
    maxlength: 100
  },
  supervisor: {
    type: String,
    trim: true,
    maxlength: 100
  },
  injuredPersonSameAsReporter: {
    type: Boolean,
    default: false
  },

  // Location Information
  areaDescription: {
    type: String,
    trim: true,
    maxlength: 200
  },
  // Where it happened, picked from the plant's tree (an area or a line); areaDescription then
  // carries its name, for what reads it in words
  area: { type: Schema.Types.ObjectId, ref: 'Asset', default: null },
  location: {
    type: String,
    trim: true,
    maxlength: 200
  },
  
  // Incident Information
  // Keys of the plant's kinds of incident (config/lists.js: incident_types); each counts as
  // one of SAFETY_INCIDENT_TYPE
  incidentTypes: [{
    type: String,
    trim: true,
    maxlength: 60
  }],
  description: {
    type: String,
    trim: true,
    maxlength: 2000
  },
  immediateActions: {
    type: String,
    trim: true,
    maxlength: 500
  },
  
  // Type-specific Details
  injuryDetails: injuryDetailsSchema,
  fireDetails: fireDetailsSchema,
  damageDetails: damageDetailsSchema,
  environmentalDetails: environmentalDetailsSchema,
  securityDetails: securityDetailsSchema,
  hazardDetails: hazardDetailsSchema,
  
  // Analysis
  incidentCauses: incidentCausesSchema,
  witnesses: [witnessSchema],
  photos: [photoAttachmentSchema],
  
  // Status and Workflow
  status: {
    type: String,
    enum: SAFETY_INCIDENT_STATUS.values,
    default: SAFETY_INCIDENT_STATUS.REPORTED
  },
  
  // Investigation and Actions
  investigation: investigationSchema,
  correctiveActions: [correctiveActionSchema],
  
  // Follow-up
  lessonLearned: {
    type: String,
    trim: true,
    maxlength: 1000
  },
  
  // Metadata
  reviewedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  reviewDate: Date,
  closedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  closedDate: Date,
  lastUpdatedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  lastUpdatedAt: Date
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes for performance
// Note: incidentNumber index is already created by unique: true
safetyIncidentSchema.index({ dateOccurred: -1 });
safetyIncidentSchema.index({ incidentTypes: 1 });
safetyIncidentSchema.index({ status: 1 });
safetyIncidentSchema.index({ areaDescription: 1 });
safetyIncidentSchema.index({ location: 1 });
safetyIncidentSchema.index({ reporterName: 1 }); 
safetyIncidentSchema.index({ createdAt: -1 });

// Virtual property for days open
safetyIncidentSchema.virtual('daysOpen').get(function() {
  const endDate = this.closedDate || TimezoneService.nowUTC();
  // Use TimezoneService to calculate days between dates properly
  return Math.abs(TimezoneService.daysBetween(this.createdAt, endDate));
});

safetyIncidentSchema.plugin(softDelete);

module.exports = mongoose.model('SafetyIncident', safetyIncidentSchema);