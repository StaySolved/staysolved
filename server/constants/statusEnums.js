/**
 * Centralized status and type enums shared across models and routes.
 *
 * Usage in Mongoose schemas:  enum: ISSUE_STATUS.values
 * Usage in route logic:       if (status === ISSUE_STATUS.OPEN) { ... }
 *
 * Domain-specific enums (e.g. SafetyIncident body parts, injury types)
 * remain inline in their respective models — only cross-cutting enums
 * are centralized here.
 */

const makeEnum = (obj) => {
  Object.defineProperty(obj, 'values', {
    get: () => Object.values(obj).filter(v => typeof v === 'string'),
    enumerable: false,
  });
  return Object.freeze(obj);
};

// ── Issue ──

const ISSUE_STATUS = makeEnum({
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  RESOLVED: 'resolved',
  LONG_TERM_ACTION: 'long_term_action',
});

// ── Kaizen ──

const KAIZEN_STATUS = makeEnum({
  PENDING: 'pending',
  APPROVED: 'approved',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
});

const VOTE_TYPE = makeEnum({
  LIKE: 'like',
  LOVE: 'love',
  DISLIKE: 'dislike',
});

// ── Safety Incident ──

const SAFETY_INCIDENT_STATUS = makeEnum({
  REPORTED: 'reported',
  UNDER_INVESTIGATION: 'under_investigation',
  ACTION_REQUIRED: 'action_required',
  MONITORED: 'monitored',
  CLOSED: 'closed',
});

const SAFETY_INCIDENT_TYPE = makeEnum({
  INJURY: 'injury',
  PROPERTY_DAMAGE: 'property_damage',
  ENVIRONMENTAL: 'environmental',
  NEAR_MISS: 'near_miss',
  SECURITY: 'security',
  FIRE: 'fire',
  HAZARD: 'hazard',
});

// ── Changeover / SMED ──

const CHANGEOVER_STATUS = makeEnum({
  SCHEDULED: 'scheduled',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  // Started and given up, with a reason: nothing changed on the line
  ABANDONED: 'abandoned',
});

// What an entry of the plant's calendar is (models/CalendarEntry.js)
const CALENDAR_KIND = makeEnum({
  HOLIDAY: 'holiday',
  SHUTDOWN: 'shutdown',
});

// What a problem can belong to (services/belongsToService.js). Nothing stored: its line.
const BELONGS_TO = makeEnum({
  LINE: 'line',
  STATION: 'station',
  TOOLING: 'tooling',
  PRODUCT: 'product',
  // Another thing in the plant's tree
  ASSET: 'asset',
  // A choice of the plant's that is not a thing (models/BelongsToChoice.js)
  OTHER: 'other',
});

// What a kind of changeover means to the code (models/ChangeoverKind.js): between two runs,
// or inside one
const CHANGEOVER_KIND = makeEnum({
  BETWEEN: 'between',
  INSIDE: 'inside',
});

// ── Asset ──

// What the code relies on a node of the plant's tree to be. A type has one role; the type's
// name, and the kinds of line a plant has (a press, a filler, a kettle), are the plant's own.
const ASSET_ROLE = makeEnum({
  PLANT: 'plant',
  AREA: 'area',
  LINE: 'line',
  STATION: 'station',
  TOOLING: 'tooling',
  OTHER: 'other'
});

// What a line is making (models/Run.js): planned, on now, held while a trial run is on, done
const RUN_STATE = makeEnum({
  NEXT: 'next',
  OPEN: 'open',
  HELD: 'held',
  ENDED: 'ended',
});

// The two kinds of stage a product or a tooling can be at (models/Stage.js)
const STAGE_KIND = makeEnum({
  INTRODUCING: 'introducing',
  RELEASED: 'released',
});

const ASSET_CRITICALITY = makeEnum({
  CRITICAL: 'critical',
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
});

// ── Access Review ──

const ACCESS_REVIEW_STATUS = makeEnum({
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
});

const ACCESS_REVIEW_DECISION = makeEnum({
  APPROVED: 'approved',
  REVOKE: 'revoke',
  REDUCE: 'reduce',
  PENDING: 'pending',
});

// ── Training ──

const TRAINING_ASSIGNMENT_STATUS = makeEnum({
  ASSIGNED: 'assigned',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  FAILED: 'failed',
  EXPIRED: 'expired',
  WAIVED: 'waived',
  PENDING_REVIEW: 'pending_review',
});

const TRAINING_ATTEMPT_STATUS = makeEnum({
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  ABANDONED: 'abandoned',
  TIMED_OUT: 'timed_out',
  PENDING_REVIEW: 'pending_review',
});

const TRAINING_REVIEW_STATUS = makeEnum({
  NOT_APPLICABLE: 'not_applicable',
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
});

// ── Purchase Request ──

// ── Document / Asset Document ──

const DOCUMENT_PROCESSING_STATUS = makeEnum({
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
});

const DOCUMENT_REVIEW_STATUS = makeEnum({
  CURRENT: 'current',
  DUE_SOON: 'due_soon',
  OVERDUE: 'overdue',
});

const DOCUMENT_SCOPE = makeEnum({
  ASSET: 'asset',
  KNOWLEDGE: 'knowledge',
});

const DOCUMENT_CONTENT_TYPE = makeEnum({
  FILE: 'file',
  AUTHORED: 'authored',
});

const DOCUMENT_CATEGORY = makeEnum({
  MANUAL: 'manual',
  SPECIFICATION: 'specification',
  TROUBLESHOOTING: 'troubleshooting',
  MAINTENANCE: 'maintenance',
  SAFETY: 'safety',
  TRAINING: 'training',
  OTHER: 'other',
  SOP: 'sop',
  PFMEA: 'pfmea',
  LAYOUT: 'layout',
  POLICY: 'policy',
  WORK_INSTRUCTION: 'work_instruction',
  REFERENCE: 'reference',
});

const PAGE_CLASSIFICATION_TYPE = makeEnum({
  TEXT: 'text',
  DIAGRAM: 'diagram',
  TABLE: 'table',
  MIXED: 'mixed',
  BLANK: 'blank',
});

// ── User Activity ──

const ACTIVITY_SESSION_STATUS = makeEnum({
  ACTIVE: 'active',
  IDLE: 'idle',
  ENDED: 'ended',
});

const DEVICE_TYPE = makeEnum({
  DESKTOP: 'desktop',
  MOBILE: 'mobile',
  TABLET: 'tablet',
  UNKNOWN: 'unknown',
});

// ── Merlin (AI Chat) ──

const MERLIN_CONVERSATION_STATUS = makeEnum({
  ACTIVE: 'active',
  ARCHIVED: 'archived',
});

// ── 6S Audit ──

// ── Shared Priority (used by multiple modules) ──

const PRIORITY = makeEnum({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
});

// ── Prototype Status (Tooling, Part) ──

const PROTOTYPE_STATUS = makeEnum({
  NONE: 'none',
  PROTOTYPE: 'prototype',
  PRE_PRODUCTION: 'pre_production',
  PRODUCTION: 'production',
});

// ── Audit Log ──

const AUDIT_ACTION = makeEnum({
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  RESTORE: 'RESTORE',
  VIEW: 'VIEW',
  LOGIN: 'LOGIN',
  LOGOUT: 'LOGOUT',
  LOGIN_FAILED: 'LOGIN_FAILED',
  PASSWORD_CHANGE: 'PASSWORD_CHANGE',
  PASSWORD_RESET: 'PASSWORD_RESET',
  PASSWORD_EXPIRED: 'PASSWORD_EXPIRED',
  ROLE_CHANGE: 'ROLE_CHANGE',
  PERMISSION_CHANGE: 'PERMISSION_CHANGE',
  ACCOUNT_LOCK: 'ACCOUNT_LOCK',
  ACCOUNT_UNLOCK: 'ACCOUNT_UNLOCK',
  SESSION_TIMEOUT: 'SESSION_TIMEOUT',
  TWO_FACTOR_ENABLE: 'TWO_FACTOR_ENABLE',
  TWO_FACTOR_DISABLE: 'TWO_FACTOR_DISABLE',
  TWO_FACTOR_RESET: 'TWO_FACTOR_RESET',
  ELECTRONIC_SIGNATURE: 'ELECTRONIC_SIGNATURE',
  SIGNATURE_VERIFIED: 'SIGNATURE_VERIFIED',
  SIGNATURE_FAILED: 'SIGNATURE_FAILED',
  USER_TERMINATION: 'USER_TERMINATION',
  EXPORT_GENERATED: 'EXPORT_GENERATED',
  SUPER_ADMIN_ACTION: 'SUPER_ADMIN_ACTION',
  // Written by training waivers, Merlin's safety answers and security incident escalations
  WAIVE: 'WAIVE',
  AI_SAFETY_QUERY: 'AI_SAFETY_QUERY',
  SLA_ESCALATION: 'SLA_ESCALATION',
});

const AUDIT_CATEGORY = makeEnum({
  AUTH: 'auth',
  USER: 'user',
  ROLE: 'role',
  PERMISSION: 'permission',
  PARAMETER: 'parameter',
  COMPLIANCE: 'compliance',
  SYSTEM: 'system',
  ASSET: 'asset',
  QUALITY: 'quality',
  SMED: 'smed',
  ANALYTICS: 'analytics',
  // Written by training, issue merges and help request reasons: without these three the
  // entries were refused by the log and lost
  TRAINING: 'training',
  ISSUE: 'issue',
  LINES: 'lines',
});

// ── Security Event ──

const SECURITY_EVENT_TYPE = makeEnum({
  FAILED_LOGIN: 'FAILED_LOGIN',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  PERMISSION_ESCALATION_ATTEMPT: 'PERMISSION_ESCALATION_ATTEMPT',
  CLASSIFICATION_VIOLATION: 'CLASSIFICATION_VIOLATION',
  BRUTE_FORCE_DETECTED: 'BRUTE_FORCE_DETECTED',
  UNUSUAL_ACCESS_PATTERN: 'UNUSUAL_ACCESS_PATTERN',
  SUPER_ADMIN_ACTION: 'SUPER_ADMIN_ACTION',
  FAILED_ELECTRONIC_SIGNATURE: 'FAILED_ELECTRONIC_SIGNATURE',
  ACCOUNT_LOCKOUT: 'ACCOUNT_LOCKOUT',
  SESSION_ANOMALY: 'SESSION_ANOMALY',
  PROTOTYPE_DATA_ACCESS: 'PROTOTYPE_DATA_ACCESS',
  CONFIGURATION_CHANGE: 'CONFIGURATION_CHANGE',
  DATA_EXPORT: 'DATA_EXPORT',
  ACCESS_DENIED: 'ACCESS_DENIED',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  SUSPICIOUS_REQUEST: 'SUSPICIOUS_REQUEST',
  TWO_FACTOR_ENABLED: 'TWO_FACTOR_ENABLED',
  TWO_FACTOR_DISABLED: 'TWO_FACTOR_DISABLED',
  TWO_FACTOR_ADMIN_RESET: 'TWO_FACTOR_ADMIN_RESET',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PASSWORD_ADMIN_RESET: 'PASSWORD_ADMIN_RESET',
  ACCOUNT_UNLOCKED: 'ACCOUNT_UNLOCKED',
  ROLE_ASSIGNED: 'ROLE_ASSIGNED',
  ROLE_REMOVED: 'ROLE_REMOVED',
  ROLE_CREATED: 'ROLE_CREATED',
  ROLE_UPDATED: 'ROLE_UPDATED',
  ROLE_DELETED: 'ROLE_DELETED',
  USER_CREATED: 'USER_CREATED',
  USER_DEACTIVATED: 'USER_DEACTIVATED',
  USER_TERMINATED: 'USER_TERMINATED',
  // Access review automation
  ACCESS_REVIEW_INITIATED: 'ACCESS_REVIEW_INITIATED',
  ACCESS_REVOCATION: 'ACCESS_REVOCATION',
  // Correlation engine pattern detections
  CORRELATION_BRUTE_FORCE: 'CORRELATION_BRUTE_FORCE',
  CORRELATION_CREDENTIAL_STUFFING: 'CORRELATION_CREDENTIAL_STUFFING',
  CORRELATION_PRIVILEGE_PROBE: 'CORRELATION_PRIVILEGE_PROBE',
  CORRELATION_ACCOUNT_ENUMERATION: 'CORRELATION_ACCOUNT_ENUMERATION',
  CORRELATION_SESSION_HIJACKING: 'CORRELATION_SESSION_HIJACKING',
});

const SECURITY_EVENT_SEVERITY = makeEnum({
  INFO: 'info',
  WARNING: 'warning',
  CRITICAL: 'critical',
});

// ── Security Incident ──

const SECURITY_INCIDENT_STATUS = makeEnum({
  OPEN: 'open',
  ACKNOWLEDGED: 'acknowledged',
  INVESTIGATING: 'investigating',
  RESOLVED: 'resolved',
  CLOSED: 'closed',
});

const SECURITY_INCIDENT_PRIORITY = makeEnum({
  CRITICAL: 'critical',
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
});

// ── PM Schedule History ──

const PM_HISTORY_ACTION = makeEnum({
  CREATED: 'created',
  UPDATED: 'updated',
  COMPLETED: 'completed',
  RESCHEDULED: 'rescheduled',
  SKIPPED: 'skipped',
});

// ── Reporter Relationship (Safety) ──

const REPORTER_RELATIONSHIP = makeEnum({
  VICTIM: 'victim',
  WITNESS: 'witness',
  SUPERVISOR: 'supervisor',
  COWORKER: 'coworker',
  CONTRACTOR: 'contractor',
  VISITOR: 'visitor',
  OTHER: 'other',
});

const AFFECTED_INDIVIDUAL_TYPE = makeEnum({
  EMPLOYEE: 'employee',
  CONTRACTOR: 'contractor',
  VISITOR: 'visitor',
  VENDOR: 'vendor',
  OTHER: 'other',
});

module.exports = {
  makeEnum,

  // Issue
  ISSUE_STATUS,

  // Kaizen
  KAIZEN_STATUS,
  VOTE_TYPE,

  // Safety
  SAFETY_INCIDENT_STATUS,
  SAFETY_INCIDENT_TYPE,
  REPORTER_RELATIONSHIP,
  AFFECTED_INDIVIDUAL_TYPE,

  // Changeover / SMED
  CHANGEOVER_STATUS,

  // Asset
  ASSET_ROLE,
  RUN_STATE,
  STAGE_KIND,
  CHANGEOVER_KIND,
  BELONGS_TO,
  CALENDAR_KIND,
  ASSET_CRITICALITY,

  // Access Review
  ACCESS_REVIEW_STATUS,
  ACCESS_REVIEW_DECISION,

  // Training
  TRAINING_ASSIGNMENT_STATUS,
  TRAINING_ATTEMPT_STATUS,
  TRAINING_REVIEW_STATUS,

  // Purchase Request

  // Document
  DOCUMENT_PROCESSING_STATUS,
  DOCUMENT_REVIEW_STATUS,
  DOCUMENT_SCOPE,
  DOCUMENT_CONTENT_TYPE,
  DOCUMENT_CATEGORY,
  PAGE_CLASSIFICATION_TYPE,

  // Activity
  ACTIVITY_SESSION_STATUS,
  DEVICE_TYPE,

  // Merlin
  MERLIN_CONVERSATION_STATUS,

  // 6S

  // Shared
  PRIORITY,
  PROTOTYPE_STATUS,

  // Audit
  AUDIT_ACTION,
  AUDIT_CATEGORY,

  // Parameter

  // Security
  SECURITY_EVENT_TYPE,
  SECURITY_EVENT_SEVERITY,
  SECURITY_INCIDENT_STATUS,
  SECURITY_INCIDENT_PRIORITY,

  // PM
  PM_HISTORY_ACTION,
};
