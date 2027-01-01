// services/installService.js
// "About this install": what this install is using, a stored secret that
// can no longer be read, where the plant's data leaves the building, every token with when
// it was last used, and what is known of the last backup. Read only. It never shows a
// secret, an address or a key: only whether each is set.

const fs = require('fs');
const { firstPin, firstPassword } = require('../utils/firstSecret');
const mongoose = require('mongoose');
const { isDemoMode } = require('../config/demoMode');
const { isTestCopy } = require('../config/testCopy');
const { decrypt } = require('../utils/secretBox');

/** The secrets the app keeps in its database that this install can no longer read */
async function unreadable() {
  const lost = [];
  const MerlinLLMConfig = require('../models/MerlinLLMConfig');
  const ai = await MerlinLLMConfig.findOne({ configKey: 'main' }).lean();
  Object.entries(ai?.providers || {}).forEach(([name, provider]) => {
    if (provider?.apiKey && decrypt(provider.apiKey) === null) lost.push({ what: 'ai_key', name });
  });
  const channels = await require('../models/ChannelSettings').findOne({ key: 'main' }).lean();
  Object.entries(channels?.channels || {}).forEach(([name, fields]) => {
    if (Object.values(fields || {}).some(value => value && decrypt(value) === null)) lost.push({ what: 'channel', name });
  });
  return lost;
}

/** What is known of the last backup: the time of the file BACKUP_MARKER_FILE names, where one is set */
function lastBackup() {
  const marker = process.env.BACKUP_MARKER_FILE;
  if (!marker) return { known: false };
  try {
    return { known: true, at: fs.statSync(marker).mtime };
  } catch (error) {
    return { known: true, at: null };
  }
}

/**
 * @returns {Promise<object>} { version, testCopy, demo, database, storage, ai, email, channels,
 *   leaves: string[], unreadable: [{ what, name }], tokens: [...], backup, administrators }
 */
async function about() {
  const plantSettingsService = require('./plantSettingsService');
  const settings = await plantSettingsService.getSettings();
  const storage = require('../utils/fileStorage').storageKind();
  const { localAIConfig } = require('./llm/localAI');
  const ownAI = Boolean(localAIConfig());
  const aiOn = plantSettingsService.withEffectiveModules(settings).aiAvailable === true;
  const channels = await require('./channelService').status();
  const email = require('./emailService').isEnabled === true;
  const connectorOn = await plantSettingsService.isModuleOn('claude_connector');
  const apiTokensOn = settings.options?.apiTokens === true;
  const connector = require('./connectorService');
  const tokens = [...await connector.listTokens('connector'), ...await connector.listTokens('api'), ...await connector.listTokens('display')].map(token => ({
    _id: token._id, kind: token.kind || 'connector', person: token.user?.name || '', label: token.label || '', hint: token.hint,
    createdAt: token.createdAt, lastUsedAt: token.lastUsedAt, expiresAt: token.expiresAt || null, revokedAt: token.revokedAt || null
  }));
  // Where the plant's data leaves this server, each a plain sentence on the page
  const leaves = [
    aiOn && !ownAI && 'ai_provider',
    storage !== 'disk' && `storage_${storage}`,
    channels.some(channel => channel.set) && 'channels',
    email && 'email',
    connectorOn && 'connector',
    apiTokensOn && 'api_tokens'
  ].filter(Boolean);
  const Role = require('../models/Role');
  const Permission = require('../models/Permission');
  const everything = await Permission.findOne({ key: 'SUPER_ADMIN' }).select('_id').lean();
  const adminRoles = everything ? await Role.find({ permissions: everything._id, deletedAt: null }).select('_id').lean() : [];
  const administrators = await require('../models/User').countDocuments({ deletedAt: null, $or: [{ dynamicRole: { $in: adminRoles.map(role => role._id) } }, { additionalRoles: { $in: adminRoles.map(role => role._id) } }] });

  return {
    version: require('../package.json').version,
    testCopy: isTestCopy(),
    demo: isDemoMode(),
    database: mongoose.connection?.name || '',
    storage,
    ai: { on: aiOn, own: ownAI },
    email,
    channels: channels.map(channel => ({ name: channel.name, set: channel.set, from: channel.from })),
    leaves,
    unreadable: await unreadable(),
    tokens,
    backup: lastBackup(),
    // The shared tablets that are registered, with when each last showed its sign-in page
    tablets: (await require('./tabletService').list()).map(tablet => ({ _id: tablet._id, name: tablet.name, place: tablet.place?.name || '', lastSeenAt: tablet.lastSeenAt, revokedAt: tablet.revokedAt })),
    // How many people can do everything: with one, the page says to add a second
    administrators
  };
}

/**
 * The audit log's entry for something done to a person from the server. Nobody was signed in:
 * it names the person it was done for, and says how it was done.
 */
const fromTheServer = (person, entry) => ({
  entityType: 'User', entityId: person._id, entityName: person.name,
  performedBy: person._id, performedByName: 'restoreAdministrator (run on the server)', performedByRole: 'system', isSuperAdmin: false,
  metadata: { reason: 'The way back in: run from the server' },
  ...entry
});

/**
 * Lets a person who is locked out sign in again: a new password (a PIN for someone who signs
 * in with a badge), their open sessions and any lock ended, their two-factor sign-in off.
 * Changes the person, and leaves saving them to the caller. The entries in the audit log are
 * written first, so a password is never set without its record.
 */
async function giveNewPassword(person) {
  const AuditLog = require('../models/AuditLog');
  const byBadge = Boolean(person.badgeNumber && !person.email);
  const password = byBadge ? firstPin() : firstPassword();
  const hadTwoFactor = person.twoFactorEnabled === true;
  // (a PIN stays as it was given: only an administrator changes one)
  const mustChangePassword = !byBadge;
  // An account whose last day has passed is let in nowhere, whatever its password: it opens
  // again (the day is the plant's, in its own timezone)
  await require('./plantSettingsService').getSettings();
  const endedOn = person.hasEnded() ? person.endsOn : null;
  await AuditLog.create(fromTheServer(person, {
    action: 'PASSWORD_RESET', category: 'auth',
    before: endedOn ? { endsOn: endedOn } : null, after: { mustChangePassword, sessionsEnded: true, ...(endedOn && { endsOn: null }) }
  }));
  if (hadTwoFactor) {
    await AuditLog.create(fromTheServer(person, {
      action: 'TWO_FACTOR_RESET', category: 'auth', before: { twoFactorEnabled: true }, after: { twoFactorEnabled: false }
    }));
  }

  person.password = password;
  // (sign-ins from before the change stop working by themselves: middleware/auth.js)
  person.refreshToken = [];
  person.loginAttempts = 0;
  person.lockUntil = null;
  person.lastLoginAttempt = null;
  person.twoFactorEnabled = false;
  person.twoFactorSecret = undefined;
  person.twoFactorBackupCodes = [];
  person.twoFactorEnabledAt = null;
  if (endedOn) person.endsOn = undefined;
  person.isVerified = true;
  return { signIn: person.email || person.badgeNumber, [byBadge ? 'newPin' : 'newPassword']: password, mustChangePassword, endedOn };
}

/**
 * The way back in, for the day the only administrator has left or is locked out: give a
 * person who is in the app already (by email or badge number) the role that holds every
 * permission, and, where asked, a new password. Run on the server by whoever looks after it
 * (scripts/restoreAdministrator.js). Refuses on the demo.
 * @param {string} who - an email address or a badge number
 * @param {object} [options] - { newPassword: also give them one (giveNewPassword above) }
 * @returns {Promise<object>} { name, role }, and with a new password { signIn, newPassword or
 *   newPin, mustChangePassword, endedOn: the last day their account had, where that had passed }
 */
async function restoreAdministrator(who, { newPassword = false } = {}) {
  if (isDemoMode()) throw new Error('Not on the demo');
  const User = require('../models/User');
  const Role = require('../models/Role');
  const Permission = require('../models/Permission');
  const ident = String(who || '').trim();
  if (!ident) throw new Error('Say who: an email address or a badge number of someone who is in the app');
  const person = await User.findOne({ deletedAt: null, $or: [{ email: ident.toLowerCase() }, { badgeNumber: ident.toLowerCase() }] })
    .select('+refreshToken +twoFactorSecret +twoFactorBackupCodes');
  if (!person) throw new Error(`Nobody in the app has the email or badge number "${ident}"`);
  const everything = await Permission.findOne({ key: 'SUPER_ADMIN' }).select('_id').lean();
  const role = everything && await Role.findOne({ permissions: everything._id, deletedAt: null }).sort({ isSystem: -1, createdAt: 1 });
  if (!role) throw new Error('This install has no role that holds every permission. Start the server once so it makes its roles, then run this again.');
  person.dynamicRole = role._id;
  const given = newPassword ? await giveNewPassword(person) : {};
  await person.save();
  // (after the save, which takes a password just set for the person's own choice)
  if (given.mustChangePassword) await User.updateOne({ _id: person._id }, { $set: { mustChangePassword: true } });
  await require('../models/AuditLog')
    .create(fromTheServer(person, { action: 'ROLE_CHANGE', category: 'user', after: { role: role.name } }))
    .catch(() => {});
  return { name: person.name, role: role.name, ...given };
}

module.exports = { about, unreadable, lastBackup, restoreAdministrator };
