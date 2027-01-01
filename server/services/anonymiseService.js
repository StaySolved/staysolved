// services/anonymiseService.js
// Erasing a person. A plant keeps who reported and fixed what, so the
// person's records stay and point at the same user, but everything that identifies or
// describes them goes: name, email, sign-in secrets,
// Merlin's profile of them and their Merlin conversations, and their activity tracking.

const crypto = require('crypto');
const User = require('../models/User');
const MerlinUserProfile = require('../models/MerlinUserProfile');
const MerlinConversation = require('../models/MerlinConversation');
const UserActivitySession = require('../models/UserActivitySession');
const UserActivitySummary = require('../models/UserActivitySummary');

/** The name an erased person is shown by from then on */
const placeholderName = id => `Former user ${String(id).slice(-6)}`;

/**
 * Erases one person. Their user record stays (deactivated), so issues, notes and audit
 * entries still point at it, now under the placeholder name.
 * @param {string} userId
 * @param {string} byUserId - who did it
 * @returns {Promise<{ name: string, removed: Object }>} the new name and how many records went
 */
async function anonymiseUser(userId, byUserId) {
  const user = await User.findById(userId).setOptions({ includeDeleted: true });
  if (!user) return null;

  const name = placeholderName(user._id);
  user.name = name;
  user.email = `removed-${user._id}@removed.invalid`;
  // Nobody can sign in as them again: a random password nobody knows
  user.password = crypto.randomBytes(32).toString('hex');
  user.refreshToken = [];
  user.passwordHistory = [];
  user.twoFactorEnabled = false;
  user.twoFactorSecret = undefined;
  user.twoFactorBackupCodes = [];
  user.verificationToken = undefined;
  user.resetPasswordToken = undefined;
  user.anonymisedAt = new Date();
  await user.save({ validateBeforeSave: false });
  if (!user.deletedAt) await user.softDelete(byUserId);

  // HR: the employee record and the leave history (services/employeeRecordService.js)
  await require('./employeeRecordService').erase(user._id);

  const [profiles, conversations, sessions, summaries] = await Promise.all([
    MerlinUserProfile.deleteMany({ userId: user._id }),
    MerlinConversation.deleteMany({ userId: user._id }),
    UserActivitySession.deleteMany({ userId: user._id }),
    UserActivitySummary.deleteMany({ userId: user._id })
  ]);
  return {
    name,
    removed: {
      merlinProfiles: profiles.deletedCount,
      merlinConversations: conversations.deletedCount,
      activitySessions: sessions.deletedCount,
      activitySummaries: summaries.deletedCount
    }
  };
}

module.exports = { anonymiseUser, placeholderName };
