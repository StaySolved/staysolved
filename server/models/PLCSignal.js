// server/models/PLCSignal.js
// Represents a single signal/variable from a PLC, with line assignment support

const mongoose = require('mongoose');
const TimezoneService = require('../utils/timezoneService');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { CLASSIFICATION_LEVELS } = require('../config/classificationConfig');

// The data types a signal can have, by their IEC 61131-3 names
const SUPPORTED_DATA_TYPES = [
  // Boolean
  'BOOL',
  // Signed integers
  'SINT',   // 8-bit signed (-128 to 127)
  'INT',    // 16-bit signed (-32768 to 32767)
  'DINT',   // 32-bit signed
  'LINT',   // 64-bit signed
  // Unsigned integers
  'USINT',  // 8-bit unsigned (0 to 255)
  'UINT',   // 16-bit unsigned (0 to 65535)
  'UDINT',  // 32-bit unsigned
  'ULINT',  // 64-bit unsigned
  // Byte/Word types
  'BYTE',   // 8-bit (same as USINT but for bit manipulation)
  'WORD',   // 16-bit (same as UINT but for bit manipulation)
  'DWORD',  // 32-bit
  'LWORD',  // 64-bit
  // Floating point
  'REAL',   // 32-bit float
  'LREAL',  // 64-bit double
  // String
  'STRING',
  // Time/Date types
  'TIME',           // Duration in milliseconds
  'DATE',           // Date only
  'TIME_OF_DAY',    // Time of day
  'DATE_AND_TIME'   // Full timestamp
];

const PLCSignalSchema = new mongoose.Schema({
  // Gateway relationship
  gateway: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PLCGateway',
    required: true,
    index: true
  },

  // ==================== OPC UA IDENTIFICATION ====================
  // OPC UA Node ID - the unique identifier in the PLC's address space
  nodeId: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
    // Format examples:
    // - ns=4;s=GVL.SafetyDoor
    // - ns=4;i=1234
    // - ns=4;s=Programs.MainProgram.Counter1
  },

  // Human-readable browse path from OPC UA browse
  browsePath: {
    type: String,
    trim: true,
    maxlength: 500
  },

  // Browse name as returned by OPC UA
  browseName: {
    type: String,
    trim: true,
    maxlength: 255
  },

  // ==================== USER-DEFINED SETTINGS ====================
  // Display name (user-friendly)
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 100
  },

  // Detailed description
  description: {
    type: String,
    trim: true,
    maxlength: 500
  },

  // Data type from PLC
  dataType: {
    type: String,
    enum: SUPPORTED_DATA_TYPES,
    default: 'BOOL',
    required: true
  },

  // Unit of measure (for display)
  unit: {
    type: String,
    trim: true,
    maxlength: 20
    // Examples: 'mm', 'psi', '°C', '%', 'rpm'
  },

  // ==================== LINE ASSIGNMENT ====================
  // Many-to-many: a signal can be assigned to multiple lines
  lines: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Line'
  }],

  // ==================== CURRENT VALUE ====================
  currentValue: {
    // The actual value (Mixed type to handle all data types)
    value: {
      type: mongoose.Schema.Types.Mixed
    },
    // OPC UA quality status
    quality: {
      type: String,
      enum: ['Good', 'Bad', 'Uncertain', 'Unknown'],
      default: 'Unknown'
    },
    // Server timestamp (when we received it)
    timestamp: {
      type: Date
    },
    // Source timestamp (from PLC, if available)
    sourceTimestamp: {
      type: Date
    },
    // Status code from OPC UA
    statusCode: {
      type: Number
    }
  },

  // ==================== CHANGE TRACKING ====================
  lastChange: {
    previousValue: {
      type: mongoose.Schema.Types.Mixed
    },
    newValue: {
      type: mongoose.Schema.Types.Mixed
    },
    timestamp: {
      type: Date
    },
    sourceTimestamp: {
      type: Date
    }
  },

  // Statistics
  statistics: {
    totalChanges: {
      type: Number,
      default: 0
    },
    lastOnTime: {
      type: Date
      // For BOOL: when it last went TRUE
    },
    lastOffTime: {
      type: Date
      // For BOOL: when it last went FALSE
    },
    onDurationMs: {
      type: Number,
      default: 0
      // For BOOL: total time in TRUE state (for duty cycle calc)
    },
    minValue: {
      type: Number
      // For numeric types: minimum value seen
    },
    maxValue: {
      type: Number
      // For numeric types: maximum value seen
    }
  },

  // ==================== MONITORING CONFIGURATION ====================
  monitoring: {
    isEnabled: {
      type: Boolean,
      default: true
    },
    // Record changes to SignalHistory collection
    recordHistory: {
      type: Boolean,
      default: true
    },
    // Days to retain history (overrides collection default)
    historyRetentionDays: {
      type: Number,
      default: 30,
      min: 1,
      max: 365
    },
    // Deadband for analog values (ignore changes smaller than this)
    deadband: {
      type: Number,
      default: 0,
      min: 0
    },
    // Sampling configuration (overrides gateway defaults)
    samplingInterval: {
      type: Number,
      min: 0,
      max: 60000
      // null = use gateway default
    }
  },

  // ==================== ALERTING (Future feature) ====================
  alerts: {
    enabled: {
      type: Boolean,
      default: false
    },
    // For BOOL: alert when TRUE or FALSE
    triggerOnValue: {
      type: mongoose.Schema.Types.Mixed
    },
    // For numeric: alert when outside range
    lowLimit: {
      type: Number
    },
    highLimit: {
      type: Number
    },
    // A call opens on the signal's line once it has been outside its limits this many
    // seconds (none: never), for this problem of the plant's where one is named
    // (services/plcCallService.js). Once per time it goes out.
    callAfterSeconds: { type: Number, min: 0, default: null },
    problem: { type: mongoose.Schema.Types.ObjectId, ref: 'Problem', default: null },
    // Since when it is outside its limits, and whether this time already opened a call
    outSince: { type: Date, default: null },
    called: { type: Boolean, default: false },
    call: { type: mongoose.Schema.Types.ObjectId, ref: 'Issue', default: null }
  },

  // ==================== DISPLAY SETTINGS ====================
  display: {
    // Color coding for different states
    colorTrue: {
      type: String,
      default: '#00d084' // Green
    },
    colorFalse: {
      type: String,
      default: '#dc3545' // Red
    },
    // Format for numeric display
    decimalPlaces: {
      type: Number,
      default: 2,
      min: 0,
      max: 10
    },
    // Custom labels for BOOL states
    labelTrue: {
      type: String,
      trim: true,
      maxlength: 50,
      default: 'ON'
    },
    labelFalse: {
      type: String,
      trim: true,
      maxlength: 50,
      default: 'OFF'
    },
    // Sort order for display
    sortOrder: {
      type: Number,
      default: 0
    }
  },

  // ==================== GROUPING ====================
  // Optional grouping for organization
  group: {
    type: String,
    trim: true,
    maxlength: 100
    // Examples: 'Safety Interlocks', 'Temperature Sensors', 'Counters'
  },

  // Tags for filtering
  tags: [{
    type: String,
    trim: true,
    maxlength: 50
  }],

  // ==================== INFORMATION CLASSIFICATION ====================
  classification: {
    type: String,
    enum: CLASSIFICATION_LEVELS,
    default: 'confidential', // machine data is confidential unless the plant says otherwise
    index: true
  },
  classifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  classifiedAt: {
    type: Date,
    default: null
  },

  // ==================== METADATA ====================
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },

  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },

  createdAt: {
    type: Date,
    default: Date.now
  },

  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Apply soft delete plugin (adds deletedAt field + query filters)
PLCSignalSchema.plugin(softDeletePlugin);

// ==================== INDEXES ====================
// Compound unique index: each nodeId must be unique per gateway
PLCSignalSchema.index({ gateway: 1, nodeId: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
PLCSignalSchema.index({ lines: 1 });
PLCSignalSchema.index({ name: 1 });
PLCSignalSchema.index({ group: 1 });
PLCSignalSchema.index({ tags: 1 });
PLCSignalSchema.index({ 'monitoring.isEnabled': 1 });
PLCSignalSchema.index({ 'currentValue.timestamp': -1 });
PLCSignalSchema.index({ 'lastChange.timestamp': -1 });
PLCSignalSchema.index({ dataType: 1 });

// ==================== VIRTUALS ====================

// Check if signal is currently "on" (for BOOL type)
PLCSignalSchema.virtual('isOn').get(function() {
  if (this.dataType !== 'BOOL') return null;
  return this.currentValue?.value === true;
});

// Get display-friendly value
PLCSignalSchema.virtual('displayValue').get(function() {
  const value = this.currentValue?.value;
  if (value === undefined || value === null) return 'N/A';

  switch (this.dataType) {
    case 'BOOL':
      return value ? (this.display?.labelTrue || 'ON') : (this.display?.labelFalse || 'OFF');
    case 'REAL':
    case 'LREAL': {
      const decimals = this.display?.decimalPlaces ?? 2;
      return Number(value).toFixed(decimals) + (this.unit ? ` ${this.unit}` : '');
    }
    case 'STRING':
      return String(value);
    case 'TIME': {
      // Convert ms to human readable
      const seconds = Math.floor(value / 1000);
      const minutes = Math.floor(seconds / 60);
      const hours = Math.floor(minutes / 60);
      if (hours > 0) return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
      if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
      return `${seconds}s`;
    }
    case 'DATE':
    case 'DATE_AND_TIME':
    case 'TIME_OF_DAY':
      return value; // Already formatted string from Gateway
    default:
      // Integers
      return String(value) + (this.unit ? ` ${this.unit}` : '');
  }
});

// Calculate age of current value
PLCSignalSchema.virtual('valueAge').get(function() {
  if (!this.currentValue?.timestamp) return null;
  return Date.now() - new Date(this.currentValue.timestamp).getTime();
});

// Check if value is stale (older than 1 minute)
PLCSignalSchema.virtual('isStale').get(function() {
  const age = this.valueAge;
  if (age === null) return true;
  return age > 60000; // 1 minute
});

// ==================== METHODS ====================

// Update current value and track changes
PLCSignalSchema.methods.updateValue = async function(newValue, quality = 'Good', sourceTimestamp = null) {
  const now = TimezoneService.nowUTC();
  const oldValue = this.currentValue?.value;
  const hasChanged = !this.valuesEqual(oldValue, newValue);

  // Update current value
  this.currentValue = {
    value: newValue,
    quality,
    timestamp: now,
    sourceTimestamp: sourceTimestamp || now
  };

  // Track change if value actually changed
  if (hasChanged) {
    this.lastChange = {
      previousValue: oldValue,
      newValue: newValue,
      timestamp: now,
      sourceTimestamp: sourceTimestamp || now
    };

    this.statistics.totalChanges = (this.statistics.totalChanges || 0) + 1;

    // Track BOOL-specific statistics
    if (this.dataType === 'BOOL') {
      if (newValue === true) {
        this.statistics.lastOnTime = now;
      } else {
        this.statistics.lastOffTime = now;
      }
    }

    // Track numeric min/max
    if (typeof newValue === 'number') {
      if (this.statistics.minValue === undefined || newValue < this.statistics.minValue) {
        this.statistics.minValue = newValue;
      }
      if (this.statistics.maxValue === undefined || newValue > this.statistics.maxValue) {
        this.statistics.maxValue = newValue;
      }
    }
  }

  this.updatedAt = now;
  await this.save();

  return { hasChanged, oldValue, newValue };
};

// Compare values with deadband consideration
PLCSignalSchema.methods.valuesEqual = function(val1, val2) {
  if (val1 === val2) return true;
  if (val1 === undefined || val2 === undefined) return false;
  if (val1 === null || val2 === null) return false;

  // For numeric types, apply deadband
  if (typeof val1 === 'number' && typeof val2 === 'number') {
    const deadband = this.monitoring?.deadband || 0;
    return Math.abs(val1 - val2) <= deadband;
  }

  return false;
};

// Reset statistics
PLCSignalSchema.methods.resetStatistics = async function() {
  this.statistics = {
    totalChanges: 0,
    lastOnTime: null,
    lastOffTime: null,
    onDurationMs: 0,
    minValue: undefined,
    maxValue: undefined
  };
  this.updatedAt = TimezoneService.nowUTC();
  await this.save();
  return this;
};

// ==================== STATICS ====================

// Find all signals for a specific line
PLCSignalSchema.statics.findByLine = function(lineId, options = {}) {
  const query = {
    lines: lineId,
    deletedAt: null
  };

  if (options.enabledOnly !== false) {
    query['monitoring.isEnabled'] = true;
  }

  return this.find(query)
    .populate('gateway', 'name status')
    .sort({ 'display.sortOrder': 1, name: 1 });
};

// Find all signals for a specific gateway
PLCSignalSchema.statics.findByGateway = function(gatewayId, options = {}) {
  const query = {
    gateway: gatewayId,
    deletedAt: null
  };

  if (options.enabledOnly !== false) {
    query['monitoring.isEnabled'] = true;
  }

  return this.find(query)
    .sort({ 'display.sortOrder': 1, name: 1 });
};

// Get signal counts per gateway
PLCSignalSchema.statics.getCountsByGateway = async function() {
  return this.aggregate([
    { $match: { deletedAt: null } },
    {
      $group: {
        _id: '$gateway',
        total: { $sum: 1 },
        enabled: {
          $sum: { $cond: ['$monitoring.isEnabled', 1, 0] }
        },
        withHistory: {
          $sum: { $cond: ['$monitoring.recordHistory', 1, 0] }
        }
      }
    }
  ]);
};

// Get signal counts per line
PLCSignalSchema.statics.getCountsByLine = async function() {
  return this.aggregate([
    { $match: { deletedAt: null, 'monitoring.isEnabled': true } },
    { $unwind: '$lines' },
    {
      $group: {
        _id: '$lines',
        signalCount: { $sum: 1 }
      }
    }
  ]);
};

// Get all unique groups
PLCSignalSchema.statics.getGroups = async function() {
  const groups = await this.distinct('group', {
    deletedAt: null,
    group: { $nin: [null, ''] }
  });
  return groups.sort();
};

// Bulk update values (for batch updates from gateway)
PLCSignalSchema.statics.bulkUpdateValues = async function(updates) {
  // updates = [{ signalId, value, quality, sourceTimestamp }, ...]
  const bulkOps = updates.map(update => ({
    updateOne: {
      filter: { _id: update.signalId },
      update: {
        $set: {
          'currentValue.value': update.value,
          'currentValue.quality': update.quality || 'Good',
          'currentValue.timestamp': TimezoneService.nowUTC(),
          'currentValue.sourceTimestamp': update.sourceTimestamp || TimezoneService.nowUTC(),
          updatedAt: TimezoneService.nowUTC()
        }
      }
    }
  }));

  if (bulkOps.length > 0) {
    return this.bulkWrite(bulkOps);
  }
  return { modifiedCount: 0 };
};

// ==================== MIDDLEWARE ====================

// Update timestamp on save
PLCSignalSchema.pre('save', function() {
  if (!this.isNew) {
    this.updatedAt = TimezoneService.nowUTC();
  }
});

// ==================== JSON CONFIG ====================
PLCSignalSchema.set('toJSON', { virtuals: true });
PLCSignalSchema.set('toObject', { virtuals: true });

// Export data types for use elsewhere
module.exports = mongoose.model('PLCSignal', PLCSignalSchema);
module.exports.SUPPORTED_DATA_TYPES = SUPPORTED_DATA_TYPES;
