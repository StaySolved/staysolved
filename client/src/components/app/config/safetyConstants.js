// config/safetyConstants.js
import { AlertTriangle, Droplets, Flame, HeartPulse, Lock, ShieldAlert, Wrench } from 'lucide-react';
import i18n from '../../../i18n';

export const INCIDENT_TYPES = {
  injury: { 
    id: 'injury',
    get label() { return i18n.t('safety:safetyConstants.injury'); }, 
    icon: HeartPulse, 
    get description() { return i18n.t('safety:safetyConstants.anyPhysicalHarmToA'); },
    requiredFields: ['individualName', 'department', 'jobTitle', 'supervisor'],
    detailsKey: 'injuryDetails'
  },
  near_miss: { 
    id: 'near_miss',
    get label() { return i18n.t('safety:safetyConstants.nearMiss'); }, 
    icon: AlertTriangle, 
    get description() { return i18n.t('safety:safetyConstants.incidentThatCouldHaveCaused'); },
    requiredFields: [],
    detailsKey: null
  },
  property_damage: { 
    id: 'property_damage',
    get label() { return i18n.t('safety:safetyConstants.propertyDamage'); }, 
    icon: Wrench, 
    get description() { return i18n.t('safety:safetyConstants.damageToEquipmentFacilitiesOr'); },
    requiredFields: ['damageDetails.equipmentAffected'],
    detailsKey: 'damageDetails'
  },
  environmental: { 
    id: 'environmental',
    get label() { return i18n.t('safety:safetyConstants.environmentalSpill'); }, 
    icon: Droplets, 
    get description() { return i18n.t('safety:safetyConstants.environmentalImpactOrMaterialSpill'); },
    requiredFields: ['environmentalDetails.materialInvolved'],
    detailsKey: 'environmentalDetails'
  },
  fire: { 
    id: 'fire',
    get label() { return i18n.t('safety:safetyConstants.fire'); }, 
    icon: Flame, 
    get description() { return i18n.t('safety:safetyConstants.fireOrCombustionIncident'); },
    requiredFields: [],
    detailsKey: 'fireDetails'
  },
  security: { 
    id: 'security',
    get label() { return i18n.t('safety:safetyConstants.securityIncident'); }, 
    icon: Lock, 
    get description() { return i18n.t('safety:safetyConstants.securityBreachTheftOrUnauthorized'); },
    requiredFields: ['securityDetails.incidentType'],
    detailsKey: 'securityDetails'
  },
  hazard: { 
    id: 'hazard',
    get label() { return i18n.t('safety:safetyConstants.safetyHazard'); }, 
    icon: ShieldAlert, 
    get description() { return i18n.t('safety:safetyConstants.unsafeConditionsThatCouldCause'); },
    requiredFields: ['hazardDetails.hazardType'],
    detailsKey: 'hazardDetails'
  }
};

export const PERSON_TYPES = {
  employee: { get label() { return i18n.t('safety:safetyConstants.employee'); }, requiresEmploymentInfo: true },
  contractor: { get label() { return i18n.t('safety:safetyConstants.contractor'); }, requiresEmploymentInfo: false },
  visitor: { get label() { return i18n.t('safety:safetyConstants.visitor'); }, requiresEmploymentInfo: false },
  vendor: { get label() { return i18n.t('safety:safetyConstants.vendor'); }, requiresEmploymentInfo: false },
  other: { get label() { return i18n.t('safety:safetyConstants.other'); }, requiresEmploymentInfo: false }
};

export const REPORTER_RELATIONSHIPS = [
  { value: 'victim', get label() { return i18n.t('safety:safetyConstants.iAmTheInjuredAffected'); } },
  { value: 'witness', get label() { return i18n.t('safety:safetyConstants.iWitnessedTheIncident'); } },
  { value: 'supervisor', get label() { return i18n.t('safety:safetyConstants.iAmASupervisorReporting'); } },
  { value: 'coworker', get label() { return i18n.t('safety:safetyConstants.iAmACoworkerOf'); } },
  { value: 'contractor', get label() { return i18n.t('safety:safetyConstants.iAmAContractor'); } },
  { value: 'visitor', get label() { return i18n.t('safety:safetyConstants.iAmAVisitor'); } },
  { value: 'other', get label() { return i18n.t('safety:safetyConstants.other'); } }
];

export const BODY_PARTS = {
  'Head & Neck': ['face', 'nose', 'eye', 'chin', 'mouth', 'skull', 'scalp', 'ear', 'neck'],
  'Torso': ['chest', 'shoulder', 'lung', 'abdomen', 'back', 'side', 'rib', 'groin', 'hip_buttocks'],
  'Arms & Hands': ['arm', 'elbow', 'wrist', 'hand', 'finger'],
  'Legs & Feet': ['leg', 'thigh', 'knee', 'ankle', 'feet', 'toe'],
  'Other': ['internal', 'other']
};

export const INJURY_TYPES = {
  'Cuts & Wounds': ['abrasion', 'avulsion', 'laceration', 'puncture'],
  'Burns': ['chemical_burn', 'flash_burn', 'heat_burn', 'electrical_burn'],
  'Fractures & Breaks': ['break_fracture', 'broken_chipped_teeth', 'dislocation'],
  'Soft Tissue': ['bruise_contusion', 'sprain_strain', 'cartilage_ligament_damage', 'rupture_hernia'],
  'Other Injuries': [
    'allergic_reaction', 'amputation', 'blister', 'concussion', 'dermatitis',
    'electric_shock', 'foreign_body', 'heart_attack', 'heat_stress', 'infection',
    'inhalation', 'insect_bite', 'cumulative_trauma', 'hearing_impairment',
    'respiratory_condition', 'vision_impairment', 'other'
  ]
};

export const INCIDENT_CAUSES = {
  injury: [
    { value: 'caught_between', get label() { return i18n.t('safety:safetyConstants.caughtBetweenObjects'); } },
    { value: 'caught_in', get label() { return i18n.t('safety:safetyConstants.caughtInEquipment'); } },
    { value: 'caught_on', get label() { return i18n.t('safety:safetyConstants.caughtOnObject'); } },
    { value: 'struck_by', get label() { return i18n.t('safety:safetyConstants.struckByObject'); } },
    { value: 'struck_against', get label() { return i18n.t('safety:safetyConstants.struckAgainstObject'); } },
    { value: 'slip_trip_fall_elevation', get label() { return i18n.t('safety:safetyConstants.fallFromHeight'); } },
    { value: 'slip_trip_fall_level', get label() { return i18n.t('safety:safetyConstants.slipTripFallSameLevel'); } },
    { value: 'overexertion_lifting', get label() { return i18n.t('safety:safetyConstants.overexertionLiftingCarrying'); } },
    { value: 'overexertion_pushing', get label() { return i18n.t('safety:safetyConstants.overexertionPushingPulling'); } },
    { value: 'repeated_motion', get label() { return i18n.t('safety:safetyConstants.repetitiveMotion'); } }
  ],
  fire: [
    { value: 'electrical_malfunction', get label() { return i18n.t('safety:safetyConstants.electricalMalfunction'); } },
    { value: 'hot_work', get label() { return i18n.t('safety:safetyConstants.hotWorkWeldingCutting'); } },
    { value: 'equipment_overheating', get label() { return i18n.t('safety:safetyConstants.equipmentOverheating'); } },
    { value: 'chemical_reaction', get label() { return i18n.t('safety:safetyConstants.chemicalReaction'); } },
    { value: 'improper_storage', get label() { return i18n.t('safety:safetyConstants.improperStorageOfFlammables'); } },
    { value: 'smoking_materials', get label() { return i18n.t('safety:safetyConstants.smokingMaterials'); } }
  ],
  environmental: [
    { value: 'equipment_failure', get label() { return i18n.t('safety:safetyConstants.equipmentFailure'); } },
    { value: 'overfilling', get label() { return i18n.t('safety:safetyConstants.containerOverfilling'); } },
    { value: 'pipe_rupture', get label() { return i18n.t('safety:safetyConstants.pipeRuptureLeak'); } },
    { value: 'improper_handling', get label() { return i18n.t('safety:safetyConstants.improperHandling'); } },
    { value: 'storage_failure', get label() { return i18n.t('safety:safetyConstants.storageSystemFailure'); } },
    { value: 'transport_accident', get label() { return i18n.t('safety:safetyConstants.transportAccident'); } },
    { value: 'valve_failure', get label() { return i18n.t('safety:safetyConstants.valveFailure'); } }
  ],
  security: [
    { value: 'access_control_failure', get label() { return i18n.t('safety:safetyConstants.accessControlFailure'); } },
    { value: 'policy_violation', get label() { return i18n.t('safety:safetyConstants.securityPolicyViolation'); } },
    { value: 'unauthorized_entry', get label() { return i18n.t('safety:safetyConstants.unauthorizedEntry'); } },
    { value: 'workplace_violence', get label() { return i18n.t('safety:safetyConstants.workplaceViolence'); } },
    { value: 'theft_attempt', get label() { return i18n.t('safety:safetyConstants.theftAttemptedTheft'); } }
  ],
  hazard: [
    { value: 'unsafe_condition', get label() { return i18n.t('safety:safetyConstants.unsafePhysicalCondition'); } },
    { value: 'defective_safeguard', get label() { return i18n.t('safety:safetyConstants.defectiveMissingSafetyGuard'); } },
    { value: 'malfunctioning_safety_device', get label() { return i18n.t('safety:safetyConstants.malfunctioningSafetyDevice'); } },
    { value: 'bypassed_safety_system', get label() { return i18n.t('safety:safetyConstants.bypassedSafetySystem'); } },
    { value: 'inadequate_lighting', get label() { return i18n.t('safety:safetyConstants.inadequateLighting'); } },
    { value: 'blocked_emergency_route', get label() { return i18n.t('safety:safetyConstants.blockedEmergencyRoute'); } },
    { value: 'housekeeping_hazard', get label() { return i18n.t('safety:safetyConstants.poorHousekeepingSlipHazard'); } },
    { value: 'temperature_hazard', get label() { return i18n.t('safety:safetyConstants.excessiveHeatTemperatureHazard'); } },
    { value: 'chemical_storage_issue', get label() { return i18n.t('safety:safetyConstants.chemicalStorageIssue'); } },
    { value: 'ventilation_failure', get label() { return i18n.t('safety:safetyConstants.ventilationSystemFailure'); } },
    { value: 'electrical_hazard', get label() { return i18n.t('safety:safetyConstants.electricalHazard'); } },
    { value: 'ergonomic_hazard', get label() { return i18n.t('safety:safetyConstants.ergonomicHazard'); } }
  ],
  property_damage: [
    { value: 'equipment_malfunction', get label() { return i18n.t('safety:safetyConstants.equipmentMalfunction'); } },
    { value: 'collision', get label() { return i18n.t('safety:safetyConstants.collisionImpact'); } },
    { value: 'improper_use', get label() { return i18n.t('safety:safetyConstants.improperUseOfEquipment'); } },
    { value: 'maintenance_failure', get label() { return i18n.t('safety:safetyConstants.maintenanceFailure'); } },
    { value: 'weather_damage', get label() { return i18n.t('safety:safetyConstants.weatherRelatedDamage'); } },
    { value: 'wear_and_tear', get label() { return i18n.t('safety:safetyConstants.excessiveWearAndTear'); } }
  ]
};

export const HAZARD_TYPES = {
  'Equipment/Machinery': [
    { value: 'unguarded_machinery', get label() { return i18n.t('safety:safetyConstants.unguardedMachinery'); } },
    { value: 'pinch_points', get label() { return i18n.t('safety:safetyConstants.exposedPinchPoints'); } },
    { value: 'hot_surfaces', get label() { return i18n.t('safety:safetyConstants.unprotectedHotSurfaces'); } },
    { value: 'rotating_equipment', get label() { return i18n.t('safety:safetyConstants.exposedRotatingEquipment'); } },
    { value: 'sharp_edges', get label() { return i18n.t('safety:safetyConstants.sharpEdgesProtrusions'); } },
    { value: 'defective_equipment', get label() { return i18n.t('safety:safetyConstants.defectiveEquipment'); } }
  ],
  'Automation/Safety Systems': [
    { value: 'failed_safety_device', get label() { return i18n.t('safety:safetyConstants.failedSafetyDevice'); } },
    { value: 'malfunctioning_estop', get label() { return i18n.t('safety:safetyConstants.malfunctioningEmergencyStop'); } },
    { value: 'robot_safety_barrier', get label() { return i18n.t('safety:safetyConstants.damagedRobotSafetyBarrier'); } }
  ],
  'Environmental': [
    { value: 'poor_lighting', get label() { return i18n.t('safety:safetyConstants.inadequateLighting'); } },
    { value: 'temperature_extreme', get label() { return i18n.t('safety:safetyConstants.extremeTemperatureConditions'); } },
    { value: 'ventilation_inadequate', get label() { return i18n.t('safety:safetyConstants.inadequateVentilation'); } },
    { value: 'noise_excessive', get label() { return i18n.t('safety:safetyConstants.excessiveNoiseLevels'); } },
    { value: 'air_quality', get label() { return i18n.t('safety:safetyConstants.poorAirQuality'); } },
    { value: 'humidity_extreme', get label() { return i18n.t('safety:safetyConstants.extremeHumidityLevels'); } }
  ],
  'Facility/Housekeeping': [
    { value: 'slip_hazard', get label() { return i18n.t('safety:safetyConstants.slipTripHazard'); } },
    { value: 'blocked_exit', get label() { return i18n.t('safety:safetyConstants.blockedEmergencyExit'); } },
    { value: 'blocked_aisle', get label() { return i18n.t('safety:safetyConstants.blockedWalkwayAisle'); } },
    { value: 'unstable_stacking', get label() { return i18n.t('safety:safetyConstants.unstableMaterialStacking'); } },
    { value: 'spill_leak', get label() { return i18n.t('safety:safetyConstants.chemicalOilSpill'); } },
    { value: 'debris', get label() { return i18n.t('safety:safetyConstants.debrisClutter'); } }
  ],
  'Electrical': [
    { value: 'exposed_wiring', get label() { return i18n.t('safety:safetyConstants.exposedElectricalWiring'); } },
    { value: 'damaged_electrical', get label() { return i18n.t('safety:safetyConstants.damagedElectricalEquipment'); } }
  ],
  'Chemical/Material': [
    { value: 'improper_storage', get label() { return i18n.t('safety:safetyConstants.improperChemicalStorage'); } },
    { value: 'unlabeled_chemical', get label() { return i18n.t('safety:safetyConstants.unlabeledChemicals'); } },
    { value: 'missing_sds', get label() { return i18n.t('safety:safetyConstants.missingSafetyDataSheets'); } }
  ]
};



export const EXPOSURE_TYPES = [
  { value: 'airborne_dust', get label() { return i18n.t('safety:safetyConstants.airborneDustParticles'); } },
  { value: 'acids_chemicals', get label() { return i18n.t('safety:safetyConstants.acidsCausticsChemicals'); } },
  { value: 'vapors_mists', get label() { return i18n.t('safety:safetyConstants.vaporsMistsAerosols'); } },
  { value: 'electricity', get label() { return i18n.t('safety:safetyConstants.electricity'); } },
  { value: 'cold', get label() { return i18n.t('safety:safetyConstants.coldExposure'); } },
  { value: 'heat', get label() { return i18n.t('safety:safetyConstants.heatExposure'); } },
  { value: 'noise', get label() { return i18n.t('safety:safetyConstants.excessiveNoise'); } },
  { value: 'welding_flash', get label() { return i18n.t('safety:safetyConstants.weldingFlash'); } },
  { value: 'other', get label() { return i18n.t('safety:safetyConstants.otherExposure'); } }
];

export const DAMAGE_EXTENT_OPTIONS = [
  { value: 'minor', get label() { return i18n.t('safety:safetyConstants.minorDamage'); } },
  { value: 'moderate', get label() { return i18n.t('safety:safetyConstants.moderateDamage'); } },
  { value: 'severe', get label() { return i18n.t('safety:safetyConstants.severeDamage'); } }
];

export const STATUS_OPTIONS = {
  reported: { get label() { return i18n.t('safety:safetyConstants.reported'); }, color: 'blue' },
  under_investigation: { get label() { return i18n.t('safety:safetyConstants.underInvestigation'); }, color: 'purple' },
  action_required: { get label() { return i18n.t('safety:safetyConstants.actionRequired'); }, color: 'amber' },
  monitored: { get label() { return i18n.t('safety:safetyConstants.monitored'); }, color: 'cyan' },
  closed: { get label() { return i18n.t('safety:safetyConstants.closed'); }, color: 'green' }
};
