// services/accessReviewService.js
// An access review (security and records): one row for each thing that can read or change the
// plant's records, to be kept or taken away and signed for. People (a wall display's account
// and someone on record with no sign-in among them), the tokens that act as a person (the
// connector, the numbers out, a wall display's link) and the registered tablets. The review
// started by hand and the one the scheduler starts are both made here.

const AccessReview = require('../models/AccessReview');
const User = require('../models/User');
const ConnectorToken = require('../models/ConnectorToken');
const Tablet = require('../models/Tablet');
const { APIError } = require('../utils/APIError');

/** The rows of a review: what each thing could do when the review began */
async function rows(reviewPeriod, dueDate) {
  const people = await User.find({ deletedAt: null })
    .populate({ path: 'dynamicRole', select: 'name key permissions' })
    .populate('additionalRoles', 'name key permissions')
    .select('name email dynamicRole additionalRoles twoFactorEnabled lastLoginAt createdAt noSignIn isDisplayAccount')
    .lean();
  const tokens = await ConnectorToken.find({ revokedAt: null }).populate('user', 'name').lean();
  const tablets = await Tablet.find({ revokedAt: null }).populate('place', 'name').lean();
  const base = { reviewPeriod, dueDate };
  return [
    ...people.map(person => ({
      ...base,
      subject: { kind: 'person', item: person._id },
      reviewedUser: person._id,
      reviewedUserName: person.name,
      accessSnapshot: {
        primaryRole: { name: person.dynamicRole?.name || 'No Role', key: person.dynamicRole?.key || 'none' },
        additionalRoles: (person.additionalRoles || []).map(role => ({ name: role.name, key: role.key })),
        permissionCount: new Set([person.dynamicRole, ...(person.additionalRoles || [])].flatMap(role => (role?.permissions || []).map(String))).size,
        twoFactorEnabled: !!person.twoFactorEnabled,
        lastLoginAt: person.lastLoginAt || null,
        accountCreated: person.createdAt,
        noSignIn: person.noSignIn === true,
        displayAccount: person.isDisplayAccount === true
      }
    })),
    ...tokens.map(token => ({
      ...base,
      subject: { kind: 'token', item: token._id },
      reviewedUserName: token.label || token.kind,
      accessSnapshot: { tokenKind: token.kind, actsAs: token.user?.name || '', lastUsedAt: token.lastUsedAt || null, accountCreated: token.createdAt }
    })),
    ...tablets.map(tablet => ({
      ...base,
      subject: { kind: 'tablet', item: tablet._id },
      reviewedUserName: tablet.name,
      accessSnapshot: { place: tablet.place?.name || '', lastSeenAt: tablet.lastSeenAt || null, accountCreated: tablet.createdAt }
    }))
  ];
}

/** Start a review for a period: a row for each thing. Refused when that period has one. */
async function start(reviewPeriod, dueDate) {
  const existing = await AccessReview.countDocuments({ reviewPeriod, deletedAt: null });
  if (existing > 0) throw APIError.conflict(`Access review period "${reviewPeriod}" already exists with ${existing} reviews`);
  const made = await rows(reviewPeriod, dueDate);
  await AccessReview.insertMany(made);
  return { reviewPeriod, created: made.length, dueDate, people: made.filter(row => row.subject.kind === 'person').length };
}

/**
 * Take away what a signed "revoke" took away: a person's roles, a token, a tablet.
 * @returns {object|null} what was done, for the review's record and the audit log
 */
async function revoke(review) {
  const kind = review.subject?.kind || 'person';
  if (kind === 'token') {
    const token = await ConnectorToken.findOneAndUpdate({ _id: review.subject.item, revokedAt: null }, { $set: { revokedAt: new Date() } }, { returnDocument: 'after' });
    return token ? { entityType: 'ConnectorToken', entityId: token._id, entityName: token.label || token.kind, rolesRemoved: [], permissionCountRemoved: 0 } : null;
  }
  if (kind === 'tablet') {
    const tablet = await Tablet.findOneAndUpdate({ _id: review.subject.item, revokedAt: null }, { $set: { revokedAt: new Date() } }, { returnDocument: 'after' });
    return tablet ? { entityType: 'Tablet', entityId: tablet._id, entityName: tablet.name, rolesRemoved: [], permissionCountRemoved: 0 } : null;
  }
  const person = await User.findById(review.reviewedUser).populate('dynamicRole', 'name key').populate('additionalRoles', 'name key');
  if (!person || person.deletedAt) return null;
  const rolesRemoved = [person.dynamicRole, ...(person.additionalRoles || [])].filter(Boolean).map(role => ({ name: role.name, key: role.key }));
  person.dynamicRole = null;
  person.additionalRoles = [];
  await person.save();
  require('../middleware/auth').clearPermissionCache(person._id.toString());
  return { entityType: 'User', entityId: person._id, entityName: person.name, rolesRemoved, permissionCountRemoved: review.accessSnapshot?.permissionCount || 0 };
}

module.exports = { rows, start, revoke };
