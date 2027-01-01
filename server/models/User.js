// models/User.js

const mongoose = require('mongoose');
const { AnswerSchema } = require('./schemas/field');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const secretBox = require('../utils/secretBox');
const softDeletePlugin = require('./plugins/softDeletePlugin');
const { logger } = require('../utils/errorHandler');
const { isShiftKey } = require('../config/timezone.config');
const { LANGUAGE_PATTERN } = require('../constants/languages');

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    maxlength: [50, 'Name cannot be more than 50 characters']
  },
  // A person on record who never signs in: a temp, a contractor, an outside firm.
  // They can be named on a fix and marked absent; they have no email, badge or
  // password, hold no role, and nothing lets them in.
  noSignIn: { type: Boolean, default: false },
  // HR: the plant's group the person is in (a key of the list "hr_groups"), for how leave is earned
  hrGroup: { type: String, trim: true, default: '' },
  // HR: the day the person started, for waits after hire, years of service and a first part year
  hiredOn: { type: Date, default: null },
  // The last day the account can be used, YYYY-MM-DD in the plant (optional): from the day
  // after, sign-in is refused and open sessions stop. The record and its history stay.
  endsOn: {
    type: String,
    match: [/^\d{4}-\d{2}-\d{2}$/, 'An end date is a day, YYYY-MM-DD']
  },
  // People sign in with an email and password, or, when they have no email (many operators),
  // with a badge or employee number and a PIN that only an administrator can reset
  //. One of the two is required, unless the person never signs in.
  badgeNumber: {
    type: String,
    trim: true,
    lowercase: true,
    maxlength: [30, 'Badge number cannot be more than 30 characters'],
    match: [/^[a-z0-9][a-z0-9._-]*$/, 'A badge number can hold letters, numbers, dots and dashes']
  },
  // Two-factor required for this person, whatever their roles say
  requiresTwoFactor: { type: Boolean, default: false },
  email: {
    type: String,
    // Needed unless the person signs in with a badge number. A document loaded with only
    // some fields (select('name email ...')) doesn't carry badgeNumber, so it can't tell:
    // saving one for a badge user used to fail here.
    required: [function emailNeeded() { return !this.noSignIn && !this.badgeNumber && (this.isNew || this.isSelected('badgeNumber')); }, 'An email or a badge number is required'],
    lowercase: true,
    trim: true,
    // Same rule as patterns.email in client/src/utils/validationRules.js (any TLD of 2+ letters)
    match: [/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, 'Please enter a valid email address']
  },
  password: {
    type: String,
    required: [function passwordNeeded() { return !this.noSignIn; }, 'Password is required'],
    // A PIN of 4 to 8 digits for badge sign-in, else at least 8 characters (checked before
    // hashing; the stored hash is always longer)
    validate: {
      validator(value) { return this.badgeNumber && !this.email ? /^\d{4,8}$/.test(value) || value.length >= 50 : value.length >= 8; },
      message: 'A password needs at least 8 characters; a PIN is 4 to 8 digits'
    },
    select: false
  },
  
  dynamicRole: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Role',
  },
  
  additionalRoles: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Role'
  }],

  // The shift this person usually works, by its key (optional). Merlin can tell who covers
  // which shift. The routes that set it offer the plant's shifts (utils/validationRules.js).
  shift: {
    type: String,
    validate: { validator: value => value == null || isShiftKey(value), message: 'Unknown shift' }
  },

  // The crew this person is in (optional, models/Crew.js). A person in a crew works what
  // the crew's pattern says, so their own shift above is left empty.
  crew: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Crew'
  },

  // Who this person reports to, and who stands in for this person while they are away (both
  // optional, services/peopleService.js). A person reports to a person. With nobody set,
  // what is sent to "who they report to" goes to the people in the role above who share
  // their crew or an area.
  reportsTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  standIn: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },

  // What a person can be asked for on the floor, and where they work (all optional,
  // services/peopleService.js): the plant's trades, and areas and lines of its tree. None of
  // them is a permission: the role says what a person may do in the app.
  // The answers to the plant's own fields on the person form (services/formService.js)
  answers: { type: [AnswerSchema], default: [] },
  trades: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Trade' }],
  areas: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Asset' }],
  lines: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Asset' }],
  // How this person is told (services/tellService.js): each is on until they say no
  tell: {
    app: { type: Boolean, default: true },
    email: { type: Boolean, default: true }
  },
  // The lines this person said they are on, for one day of the plant (services/peopleService.js:
  // linesToday). On any other day it says nothing, and their usual lines stand.
  onToday: {
    day: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    lines: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Asset' }]
  },

  // The language this person uses the app in, e.g. "es" (optional). Unset = the
  // plant's default language (PlantSettings.defaultLanguage).
  language: {
    type: String,
    match: [LANGUAGE_PATTERN, 'Unknown language']
  },

  // The sessions that may be renewed: each a hash of its refresh token, never the token
  // itself (keepRefreshToken, findByRefreshToken), so a copy of the database renews nothing
  refreshToken: {
    type: [String],
    select: false,
    default: []
  },
  passwordChangedAt: {
    type: Date,
    default: null
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  verificationToken: {
    type: String,
    select: false
  },
  verificationTokenExpires: {
    type: Date,
    select: false
  },
  resetPasswordToken: {
    type: String,
    select: false
  },
  resetPasswordExpires: {
    type: Date,
    select: false
  },
  
  loginAttempts: {
    type: Number,
    default: 0
  },
  lockUntil: {
    type: Date
  },
  lastLoginAttempt: {
    type: Date
  },
  lastLoginAt: {
    type: Date
  },
  loginCount: {
    type: Number,
    default: 0
  },

  // ========== TWO-FACTOR AUTHENTICATION ==========
  twoFactorEnabled: {
    type: Boolean,
    default: false
  },
  // The authenticator's secret, encrypted (utils/secretBox.js): it is set and read as the
  // secret itself, and stored as only the server's key can read it. One kept before it
  // was encrypted (base32 letters and digits alone) is still read as it is.
  twoFactorSecret: {
    type: String,
    select: false,
    set: value => (value ? secretBox.encrypt(value) : value),
    get: value => (value ? secretBox.decrypt(value) || (/^[A-Z2-7]+=*$/.test(value) ? value : null) : value)
  },
  twoFactorBackupCodes: {
    type: [String],
    select: false,
    default: []
  },
  twoFactorEnabledAt: {
    type: Date,
    default: null
  },

  // ========== PASSWORD LIFECYCLE ==========
  passwordHistory: [{
    hash: { type: String, select: false },
    changedAt: { type: Date }
  }],
  passwordExpiresAt: {
    type: Date,
    default: null
  },
  mustChangePassword: {
    type: Boolean,
    default: false
  },

  // ========== DISPLAY / KIOSK ACCOUNT ==========

  // Display accounts are used for shop floor kiosks, Andon boards, and other
  // always-on displays. They are exempt from idle session timeouts.
  // Set when the person was erased (services/anonymiseService.js): the record stays so
  // their reports and fixes keep pointing at it, under a placeholder name
  anonymisedAt: {
    type: Date
  },

  isDisplayAccount: {
    type: Boolean,
    default: false
  },

  // When this person took or turned down the first-use tour: it is offered once
  tourSeenAt: Date,

  // How far this person has been shown what happened to their own reports (the strip on
  // the board, "My reports"): outcomes after this are new to them
  reportsSeenAt: Date
}, {
  timestamps: true
});

// Plugin
UserSchema.plugin(softDeletePlugin);

// Query helper — chainable: User.findById(id).withPermissions()
UserSchema.query.withPermissions = function() {
  return this
    .populate({ path: 'dynamicRole', populate: { path: 'permissions', match: { deletedAt: null } } })
    .populate({ path: 'additionalRoles', populate: { path: 'permissions', match: { deletedAt: null } } });
};

// Indexes
// Unique among people who have one (badge users have no email, email users no badge)
UserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { deletedAt: null, email: { $type: 'string' } } });
UserSchema.index({ badgeNumber: 1 }, { unique: true, partialFilterExpression: { deletedAt: null, badgeNumber: { $type: 'string' } } });
UserSchema.index({ dynamicRole: 1 });
UserSchema.index({ additionalRoles: 1 });
UserSchema.index({ crew: 1 });
UserSchema.index({ trades: 1 });
UserSchema.index({ reportsTo: 1 });
UserSchema.index({ lockUntil: 1 });

// ========== VIRTUALS ==========

UserSchema.virtual('isLocked').get(function() {
  return !!(this.lockUntil && this.lockUntil > Date.now());
});

UserSchema.virtual('allPermissions').get(function() {
  return UserSchema.statics._extractPermissions(this);
});

UserSchema.virtual('primaryRoleName').get(function() {
  if (this.dynamicRole && typeof this.dynamicRole === 'object') {
    return this.dynamicRole.name || this.dynamicRole.key || 'Unknown Role';
  }
  return 'No Role Assigned';
});

// ========== INSTANCE METHODS ==========

/**
 * Whether this account's last day has passed (never, with no end date)
 * @param {string} today - YYYY-MM-DD in the plant
 */
UserSchema.methods.hasEnded = function(today = require('../config/timezone.config').plantToday()) {
  return Boolean(this.endsOn) && today > this.endsOn;
};

// ---------- Sessions that may be renewed (refresh tokens, kept as hashes) ----------

const refreshHash = token => crypto.createHash('sha256').update(String(token)).digest('hex');
const KEEP_SESSIONS = 5;

/** A new session may be renewed: its hash is kept, with the last few before it */
UserSchema.methods.keepRefreshToken = function(token, keep = KEEP_SESSIONS) {
  const kept = Array.isArray(this.refreshToken) ? this.refreshToken : [];
  this.refreshToken = [...kept, refreshHash(token)].slice(-keep);
};

/** A session ends: it may no longer be renewed */
UserSchema.methods.dropRefreshToken = function(token) {
  const gone = refreshHash(token);
  this.refreshToken = (this.refreshToken || []).filter(kept => kept !== gone);
};

/** The person a refresh token may renew a session for (a query: select, session and so on chain) */
UserSchema.statics.findByRefreshToken = function(token) {
  return this.findOne({ refreshToken: refreshHash(token) });
};
UserSchema.statics.refreshHash = refreshHash;

/**
 * Whether this account may still be let in by something issued earlier (a sign-in cookie
 * on a file or live-update request, a token): false once it is removed, past its last day,
 * a person who never signs in, or when the password changed after `issuedAt`
 * (seconds, as in a token's iat; token times are whole seconds, so one is allowed).
 * A lock after wrong passwords stops what starts afresh: a new sign-in, and a connector or
 * display token, asked with no `issuedAt`. A session under way goes on, or anyone who knows a
 * badge number could put its owner out of the app.
 * The one check for every door other than the API's own (middleware/auth.js, which says why).
 */
UserSchema.methods.mayStillEnter = function(issuedAt = null) {
  if (this.deletedAt || this.noSignIn || this.hasEnded()) return false;
  if (!issuedAt && this.lockUntil && this.lockUntil > new Date()) return false;
  if (issuedAt && this.passwordChangedAt && issuedAt * 1000 + 1000 < new Date(this.passwordChangedAt).getTime()) return false;
  return true;
};

/** Whether a new password comes before anything else: theirs expired, or someone else chose it */
UserSchema.methods.needsNewPassword = function() {
  return this.mustChangePassword === true || Boolean(this.passwordExpiresAt && this.passwordExpiresAt < new Date());
};

UserSchema.methods.getAllRoleNames = function() {
  const roleNames = [];
  
  if (this.dynamicRole && typeof this.dynamicRole === 'object') {
    roleNames.push(this.dynamicRole.name || this.dynamicRole.key);
  }
  
  if (this.additionalRoles && Array.isArray(this.additionalRoles)) {
    this.additionalRoles.forEach(role => {
      if (role && typeof role === 'object') {
        roleNames.push(role.name || role.key);
      }
    });
  }
  
  return roleNames;
};

UserSchema.methods.comparePassword = async function(candidatePassword) {
  try {
    if (!candidatePassword || !this.password) {
      return false;
    }
    
    return await bcrypt.compare(candidatePassword, this.password);
  } catch (error) {
    logger.error('Password comparison failed', { 
      userId: this._id, 
      error: error.message 
    });
    return false;
  }
};

// ========== STATIC METHODS ==========

/**
 * Shared populate spec for loading a user with their full role & permission tree.
 * Use via: User.findById(id).withPermissions()
 */
UserSchema.statics.PERMISSION_POPULATE = [
  {
    path: 'dynamicRole',
    populate: { path: 'permissions', match: { deletedAt: null } }
  },
  {
    path: 'additionalRoles',
    populate: { path: 'permissions', match: { deletedAt: null } }
  }
];

/**
 * Extract permission keys from a populated user document.
 * Single source of truth — used by the allPermissions virtual AND auth middleware.
 *
 * @param {object} user - A user document with populated dynamicRole/additionalRoles
 * @returns {string[]} uppercase permission keys
 */
UserSchema.statics._extractPermissions = function(user) {
  const permissions = new Set();
  try {
    if (user.dynamicRole && typeof user.dynamicRole === 'object' && user.dynamicRole.permissions) {
      user.dynamicRole.permissions.forEach(perm => {
        if (perm && !perm.deletedAt && perm.key) {
          permissions.add(perm.key.toUpperCase());
        }
      });
    }
    if (user.additionalRoles && Array.isArray(user.additionalRoles)) {
      user.additionalRoles.forEach(role => {
        if (role && typeof role === 'object' && role.permissions) {
          role.permissions.forEach(perm => {
            if (perm && !perm.deletedAt && perm.key) {
              permissions.add(perm.key.toUpperCase());
            }
          });
        }
      });
    }
  } catch (error) {
    logger.error('Error extracting user permissions', {
      userId: user._id,
      error: error.message
    });
  }
  return Array.from(permissions);
};

UserSchema.statics.getRoleDistribution = async function() {
  try {
    const distribution = await this.aggregate([
      { $match: { deletedAt: null } },
      {
        $lookup: {
          from: 'roles',
          localField: 'dynamicRole',
          foreignField: '_id',
          as: 'roleInfo'
        }
      },
      { $unwind: '$roleInfo' },
      {
        $group: {
          _id: '$roleInfo.name',
          count: { $sum: 1 },
          roleKey: { $first: '$roleInfo.key' }
        }
      },
      { $sort: { count: -1 } }
    ]);

    return distribution;
  } catch (error) {
    logger.error('Failed to get role distribution', { error: error.message });
    throw new Error(`Role distribution query failed: ${error.message}`);
  }
};

// ========== MIDDLEWARE ==========

UserSchema.pre('save', async function() {
  try {
    if (!this.isModified('password')) {
      return;
    }

    // A badge user's PIN is 4 to 8 digits (the schema checks it); everyone else 8 or more
    if (this.password.length < 8 && !(this.badgeNumber && !this.email)) {
      const error = new Error('Password must be at least 8 characters long');
      error.name = 'ValidationError';
      throw error;
    }

    // Push old password hash to history before hashing the new one
    // (only if this is an existing user with a previously hashed password)
    if (this._id && this.$__getValue('password') !== this.password) {
      try {
        const currentUser = await mongoose.model('User').findById(this._id).select('+password +passwordHistory');
        if (currentUser?.password) {
          if (!Array.isArray(this.passwordHistory)) this.passwordHistory = [];
          this.passwordHistory.push({
            hash: currentUser.password,
            changedAt: new Date()
          });
          // Keep as many as the plant's rule says (config/rules.js: passwordHistoryCount)
          const keep = await require('../services/ruleService').get('passwordHistoryCount');
          if (this.passwordHistory.length > keep) {
            this.passwordHistory = this.passwordHistory.slice(-keep);
          }
        }
      } catch (histErr) {
        logger.warn('Failed to capture password history', { userId: this._id, error: histErr.message });
      }
    }

    const saltRounds = 12;
    this.password = await bcrypt.hash(this.password, saltRounds);
    this.passwordChangedAt = new Date();

    // Set password expiry
    // (how long a password lasts is the plant's rule: passwordExpiryDays)
    this.passwordExpiresAt = new Date(Date.now() + (await require('../services/ruleService').get('passwordExpiryDays')) * 24 * 60 * 60 * 1000);
    this.mustChangePassword = false;
    // A PIN is only ever set by an administrator, so it doesn't expire by itself
    if (this.badgeNumber && !this.email) this.passwordExpiresAt = undefined;

    logger.debug('Password hashed for user', { userId: this._id });
  } catch (error) {
    logger.error('Password hashing failed', {
      userId: this._id,
      error: error.message
    });
    throw error;
  }
});

// ========== SERIALIZATION ==========

UserSchema.set('toJSON', { 
  virtuals: true,
  transform: function(doc, ret) {
    delete ret.password;
    delete ret.refreshToken;
    delete ret.verificationToken;
    delete ret.resetPasswordToken;
    delete ret.twoFactorSecret;
    delete ret.twoFactorBackupCodes;
    delete ret.__v;
    return ret;
  }
});

UserSchema.set('toObject', { virtuals: true });

module.exports = mongoose.models.User || mongoose.model('User', UserSchema);
