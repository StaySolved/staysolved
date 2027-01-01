// services/optionLists.js
// The rules the plant's lists share (problems, root causes, actions taken, long-term
// reasons, and the reasons a station gives when it asks for help):
//
// - Deactivating an option stops it being offered when an issue is reported, resolved or
//   deferred.
//   It stays in the plant's list, where it can be activated again, and it keeps its name
//   everywhere it was used: charts, "seen before", an issue's history.
// - Deleting removes it from the list, and is refused for an option any issue uses.
//   Issues store an option's key, not its name; with the option gone, the charts drew the
//   key ("worn_infeed_guide") in its place.
//
// Both buttons once did the same thing (a soft delete), nothing listed the
// result, and "Activate" could never be pressed.

const mongoose = require('mongoose');
const { APIError } = require('../utils/APIError');

/** The filter for a list request: only what is offered (activeOnly), or all that isn't deleted */
const listFilter = activeOnly => (activeOnly === 'true' ? { switchedOffAt: null } : {});

/**
 * Applies the isActive of a request body to an option (the caller saves it).
 * @param {Document} option
 * @param {boolean|undefined} isActive - undefined leaves it as it is
 * @param {string} userId
 */
function setActive(option, isActive, userId) {
  if (isActive === false && option.switchedOffAt == null) {
    option.switchedOffAt = new Date();
    option.switchedOffBy = userId;
  } else if (isActive === true) {
    option.switchedOffAt = null;
    option.switchedOffBy = null;
  }
}

/**
 * Refuses to delete an option that issues use.
 * @param {Object} issueFilter - matches the issues that use it
 * @param {string} what - "root cause", "action", "reason"
 * @throws {APIError} 409 OPTION_IN_USE, with how many issues in details.count
 */
async function refuseDeleteIfUsed(issueFilter, what) {
  const count = await mongoose.model('Issue').countDocuments(issueFilter);
  if (count === 0) return;
  throw new APIError({
    status: 409,
    code: 'OPTION_IN_USE',
    message: `This ${what} is used in ${count} issue${count === 1 ? '' : 's'}, so it can't be deleted: their history needs its name. Deactivate it instead.`,
    details: { reason: 'issues', count }
  });
}

/**
 * The refusal when an option is added again while one has its key (or, for a problem, its
 * name). A deactivated one is to be activated, not added a second time.
 */
const alreadyExists = (existing, what, by = 'key') => APIError.conflict(existing.switchedOffAt
  ? `A ${what} with this ${by} is deactivated. Activate it instead of adding it again.`
  : `${what.charAt(0).toUpperCase()}${what.slice(1)} with this ${by} already exists`);

// Which issues use an option of each list
const usedBy = {
  // By id; an issue from before ids were stored by the name it carries
  problem: problem => ({ $or: [{ problem: problem._id }, { problem: { $exists: false }, description: problem.problemName }] }),
  rootCause: option => ({ 'resolution.rootCause': option.key }),
  actionTaken: option => ({ 'resolution.actionsTaken': option.key }),
  longTermReason: option => ({ $or: [{ 'deferral.reason': option._id }, { 'deferral.history.reason': option._id }] })
};

module.exports = { listFilter, setActive, refuseDeleteIfUsed, alreadyExists, usedBy };
