// services/setupService.js
// First run on a brand-new install: the permission list and the first administrator.
//
// A fresh database has no users, so nobody can sign in to create one. While the
// users collection is empty, anyone who can reach the app may create the first
// administrator (POST /api/setup/first-admin). As soon as one user exists, that
// route refuses every request.

const mongoose = require('mongoose');
const Permission = require('../models/Permission');
const Role = require('../models/Role');
const User = require('../models/User');
const { SYSTEM_PERMISSIONS } = require('../config/permissions');
const { APIError } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const APP_VERSION = require('../package.json').version;

const ADMIN_ROLE = {
  key: 'administrator',
  name: 'Administrator',
  description: 'Full access to every part of the app, including users, roles and plant settings'
};

/**
 * Write the permissions the modules declare (modules/<key>.js) to the database: at the
 * first set-up, each time the server starts, and from scripts/syncPermissions.js.
 *
 * A permission that reaches a plant already running is given to no role: only an
 * administrator holds it until someone gives it out. It is marked with this version, the
 * server's log names it, and the role page lists it while no role holds it.
 *
 * Returns a Map of key -> _id; its `added` lists the keys that were new to a running plant.
 */
async function syncPermissions({ session } = {}) {
  const wasRunning = (await Permission.countDocuments({}).session(session || null)) > 0;
  const added = [];
  for (const [key, p] of Object.entries(SYSTEM_PERMISSIONS)) {
    const result = await Permission.updateOne(
      { key },
      {
        $set: { name: p.name, description: p.description, category: p.category, module: p.module, isSystem: true, deletedAt: null },
        $setOnInsert: { addedInVersion: wasRunning ? APP_VERSION : null }
      },
      { upsert: true, session }
    );
    if (wasRunning && result.upsertedCount) added.push(key);
  }
  if (added.length) {
    logger.info(`New in version ${APP_VERSION}: ${added.length} permission(s) that no role holds yet. Give them out under Setup > Access Control.`, { permissions: added });
  }
  const permissions = await Permission.find({}).session(session || null).lean();
  const ids = new Map(permissions.map(p => [p.key, p._id]));
  ids.added = added;
  return ids;
}

// The first administrator is made by whoever reaches a new install first, so a server that
// is on the internet from its first second needs a guard. By default a
// one-time setup code is printed in the server's log and asked for on the form. SETUP_CODE
// sets your own code; SETUP_CODE=off skips it (a plant PC on a closed network).
const crypto = require('crypto');
const generatedCode = crypto.randomBytes(4).toString('hex').toUpperCase();
/** The code the first-admin form must give, or null when none is needed */
function setupCode() {
  const configured = (process.env.SETUP_CODE || '').trim();
  if (configured.toLowerCase() === 'off') return null;
  return configured || generatedCode;
}
/** True when the given code is right (or none is needed) */
function setupCodeMatches(given) {
  const code = setupCode();
  if (!code) return true;
  const a = Buffer.from(String(given || '').trim().toUpperCase());
  const b = Buffer.from(code.toUpperCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** True while the install has no users at all. */
async function needsFirstAdmin() {
  return !(await User.exists({}));
}

/**
 * Create the first administrator: the permission list, an Administrator role with
 * SUPER_ADMIN, the user, the five starting roles and the built-in Help Center articles. Refuses once any user exists.
 */
async function createFirstAdmin({ name, email, password }) {
  const session = await mongoose.startSession();
  try {
    let user;
    await session.withTransaction(async () => {
      if (await User.exists({}).session(session)) {
        throw APIError.forbidden('This install already has users. Sign in, or ask an administrator for an account.');
      }
      const permissionIds = await syncPermissions({ session });
      // Two requests at once both write this role, so one transaction fails and only one admin is made
      const role = await Role.findOneAndUpdate(
        { key: ADMIN_ROLE.key },
        { $set: { ...ADMIN_ROLE, permissions: [permissionIds.get('SUPER_ADMIN')] } },
        { upsert: true, returnDocument: 'after', session }
      );
      [user] = await User.create([{
        name,
        email,
        password,
        dynamicRole: role._id,
        isVerified: true,
        passwordChangedAt: new Date()
      }], { session });
      // A role of each kind the app knows (operator, technician...), so the first people
      // added have a role that fits; the plant changes them as it likes
      await require('./roleService').addStarterRoles({ session });
      // The Help Center starts with the articles that come with the app
      await require('./helpArticleService').syncBuiltInArticles({ session });
    });
    return user;
  } finally {
    await session.endSession();
  }
}

module.exports = { setupCode, setupCodeMatches, syncPermissions, needsFirstAdmin, createFirstAdmin, ADMIN_ROLE };
