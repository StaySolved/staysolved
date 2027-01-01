// server/models/PLCGateway.js
// Represents a Gateway PC that connects to one or more PLCs via OPC UA

const mongoose = require('mongoose');
const TimezoneService = require('../utils/timezoneService');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { PLC_STALE_THRESHOLD_MS } = require('../constants/time');

const PLCGatewaySchema = new mongoose.Schema({
  // Basic identification
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 100
  },

  description: {
    type: String,
    trim: true,
    maxlength: 500
  },

  // OPC UA Connection settings
  endpoint: {
    type: String,
    required: true,
    trim: true,
    maxlength: 255
    // Format: opc.tcp://IP:PORT (e.g., opc.tcp://192.168.1.50:4840)
  },

  // Security configuration
  security: {
    mode: {
      type: String,
      enum: ['None', 'Sign', 'SignAndEncrypt'],
      default: 'Sign'
    },
    policy: {
      type: String,
      enum: ['None', 'Basic256Sha256', 'Aes128_Sha256_RsaOaep', 'Aes256_Sha256_RsaPss'],
      default: 'Basic256Sha256'
    },
    // Note: Certificate paths are stored on the Gateway PC, not in DB for security
    // Authentication token for Gateway-to-Server communication
    authToken: {
      type: String,
      select: false // Never returned in queries by default
    }
  },

  // Connection status tracking
  status: {
    isConnected: {
      type: Boolean,
      default: false
    },
    lastConnected: {
      type: Date
    },
    lastDisconnected: {
      type: Date
    },
    lastHeartbeat: {
      type: Date
    },
    lastError: {
      type: String,
      maxlength: 500
    },
    lastErrorAt: {
      type: Date
    },
    connectionAttempts: {
      type: Number,
      default: 0
    },
    uptimeSeconds: {
      type: Number,
      default: 0
    }
  },

  // Polling/subscription configuration
  monitoring: {
    pollingInterval: {
      type: Number,
      default: 500,
      min: 100,
      max: 10000 // milliseconds
    },
    useSubscriptions: {
      type: Boolean,
      default: true // OPC UA subscriptions preferred over polling
    },
    publishingInterval: {
      type: Number,
      default: 250,
      min: 50,
      max: 5000 // OPC UA publishing interval in ms
    },
    samplingInterval: {
      type: Number,
      default: 100,
      min: 0,
      max: 5000 // OPC UA sampling interval in ms (0 = fastest)
    },
    queueSize: {
      type: Number,
      default: 10,
      min: 1,
      max: 100 // Number of values to queue before reporting
    }
  },

  // Local buffer configuration (for Gateway resilience)
  buffer: {
    enabled: {
      type: Boolean,
      default: true
    },
    maxSizeMB: {
      type: Number,
      default: 100,
      min: 10,
      max: 1000
    },
    retentionDays: {
      type: Number,
      default: 7,
      min: 1,
      max: 30
    }
  },

  // Metadata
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
  },

  // Tags for organization
  tags: [{
    type: String,
    trim: true,
    maxlength: 50
  }],

  // Location/site information
  location: {
    site: {
      type: String,
      trim: true,
      maxlength: 100
    },
    area: {
      type: String,
      trim: true,
      maxlength: 100
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500
    }
  }
});

// Apply soft delete plugin (adds deletedAt field + query filters)
// A gateway can also be switched off ("Active" in its window): it stays in the list, its
// program is refused, and it can be switched on again.
PLCGatewaySchema.plugin(softDeletePlugin, { switchOff: true });

// ==================== INDEXES ====================
PLCGatewaySchema.index({ name: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
PLCGatewaySchema.index({ endpoint: 1 });
PLCGatewaySchema.index({ 'status.isConnected': 1 });
PLCGatewaySchema.index({ 'status.lastHeartbeat': 1 });
PLCGatewaySchema.index({ tags: 1 });

// ==================== VIRTUALS ====================

// Calculate if gateway is considered "stale" (no heartbeat in 2 minutes)
PLCGatewaySchema.virtual('isStale').get(function() {
  if (!this.status?.lastHeartbeat) return true;
  const staleThreshold = PLC_STALE_THRESHOLD_MS;
  return (Date.now() - new Date(this.status.lastHeartbeat).getTime()) > staleThreshold;
});

// Get connection health status
PLCGatewaySchema.virtual('healthStatus').get(function() {
  if (this.deletedAt) return 'disabled';
  if (!this.status?.isConnected) return 'disconnected';
  if (this.isStale) return 'stale';
  if (this.status?.lastError) return 'warning';
  return 'healthy';
});

// ==================== METHODS ====================

// Update connection status
PLCGatewaySchema.methods.updateConnectionStatus = async function(isConnected, error = null) {
  const now = TimezoneService.nowUTC();

  this.status.isConnected = isConnected;

  if (isConnected) {
    this.status.lastConnected = now;
    this.status.lastError = null;
    this.status.lastErrorAt = null;
  } else {
    this.status.lastDisconnected = now;
    if (error) {
      this.status.lastError = error.substring(0, 500);
      this.status.lastErrorAt = now;
    }
  }

  this.status.connectionAttempts = isConnected ? 0 : (this.status.connectionAttempts || 0) + 1;
  this.updatedAt = now;

  await this.save();
  return this;
};

// Record heartbeat from gateway
PLCGatewaySchema.methods.recordHeartbeat = async function(uptimeSeconds = null) {
  const now = TimezoneService.nowUTC();

  this.status.lastHeartbeat = now;
  this.status.isConnected = true;

  if (uptimeSeconds !== null) {
    this.status.uptimeSeconds = uptimeSeconds;
  }

  this.updatedAt = now;

  await this.save();
  return this;
};

// Generate new auth token for gateway
PLCGatewaySchema.methods.generateAuthToken = async function() {
  const crypto = require('crypto');
  const token = crypto.randomBytes(32).toString('hex');

  // Only a hash is kept: a copy of the database can't be used to pose as the gateway
  //. The token is shown once, when it is made.
  this.security.authToken = `sha256:${crypto.createHash('sha256').update(token).digest('hex')}`;
  this.updatedAt = TimezoneService.nowUTC();

  await this.save();
  return token;
};

// ==================== STATICS ====================

// Find all active and connected gateways
PLCGatewaySchema.statics.findConnected = function() {
  return this.find({
    deletedAt: null,
    switchedOffAt: null,
    'status.isConnected': true
  }).select('-security.authToken');
};

// Find gateways that need attention (disconnected or stale)
PLCGatewaySchema.statics.findUnhealthy = function() {
  const staleThreshold = new Date(Date.now() - PLC_STALE_THRESHOLD_MS);

  // One that was switched off is meant to be silent
  return this.find({
    deletedAt: null,
    switchedOffAt: null,
    $or: [
      { 'status.isConnected': false },
      { 'status.lastHeartbeat': { $lt: staleThreshold } },
      { 'status.lastHeartbeat': { $exists: false } }
    ]
  }).select('-security.authToken');
};

// Get gateway statistics summary
PLCGatewaySchema.statics.getStatsSummary = async function() {
  const staleThreshold = new Date(Date.now() - PLC_STALE_THRESHOLD_MS);

  // The gateways in use: one that was switched off is not counted as disconnected
  const stats = await this.aggregate([
    { $match: { deletedAt: null, switchedOffAt: null } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        connected: {
          $sum: { $cond: [{ $eq: ['$status.isConnected', true] }, 1, 0] }
        },
        stale: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status.isConnected', true] },
                  { $lt: ['$status.lastHeartbeat', staleThreshold] }
                ]
              },
              1,
              0
            ]
          }
        },
        withErrors: {
          $sum: { $cond: [{ $ne: ['$status.lastError', null] }, 1, 0] }
        }
      }
    }
  ]);

  return stats[0] || { total: 0, connected: 0, stale: 0, withErrors: 0 };
};

// ==================== MIDDLEWARE ====================

// Update timestamp on save
PLCGatewaySchema.pre('save', function() {
  if (!this.isNew) {
    this.updatedAt = TimezoneService.nowUTC();
  }
});

// ==================== JSON CONFIG ====================
PLCGatewaySchema.set('toJSON', { virtuals: true });
PLCGatewaySchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('PLCGateway', PLCGatewaySchema);
