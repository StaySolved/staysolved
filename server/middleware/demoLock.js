// middleware/demoLock.js
// On the demo site (config/demoMode.js) visitors share one plant, so:
// - only the everyday work below can change; the plant's setup (lines, dies, products,
//   problems, root causes, PM areas, recipes and the other lists), users, roles, AI
//   settings, accounts and every other module are view-only, so one visitor can't change
//   the plant for the others or lock them out;
// - the demo's history is view-only: issues, changeovers and the quality hold that were
//   closed before the plant was loaded (npm run seed), so the analytics and Merlin's
//   recorded answers stay true;
// - uploads are refused, so nothing is stored on Cloudinary or disk.
// Everything else stays usable: reporting, working on and resolving issues (new ones and
// the demo's live ones), changeovers, PM completions and quality holds on
// new issues, kaizen votes, reading a document and writing in a problem-solving record.
// The nightly reset cleans up. Mounted at the top of routes/api.js.
// A meeting copy (config/demoMode.js, isMeeting) is locked against uploads only.

const mongoose = require('mongoose');
const multer = require('multer');
const { APIError } = require('../utils/APIError');
const { isDemoMode, isMeeting } = require('../config/demoMode');
const { MARKER } = require('../simulator/demoConfig');
const { demoChangeLimiter } = require('../utils/rateLimitUtils');

// Only these changes are allowed; every other change is refused. A list of what's
// allowed (not of what's refused) keeps new or forgotten routes locked by default.
const ALLOWED_CHANGES = [
  // Signing in and out
  /^\/auth\/(login|verify-2fa|refresh-token|logout)$/,
  // Issues: report, work on, note, defer, monitor, resolve, quality hold
  /^\/lines\/[^/]+\/issues(\/|$)/,
  /^\/quality\/issues\/[^/]+\/disposition$/,
  // Changeovers (not the plant's list of kinds: that is set-up; their checklists are checks, below)
  /^\/changeovers(?!\/kinds(\/|$))(\/|$)/,
  // What a line is making: start a run, end it, note a lot, plan the next
  /^\/runs(\/|$)/,
  // Doing a check (PM among them): start it, answer it, confirm it, finish it, say why one was missed.
  // Writing the plans is set-up.
  /^\/checks\/plans\/[^/]+\/(start|missed)$/,
  /^\/checks\/[a-f0-9]{24}\/(answers|confirm|finish|photos)$/,
  // Reading what one was told, and saying how one is told (the rules are set-up)
  /^\/tell\/mine\/(seen|choice)$/,
  /^\/checks\/[a-f0-9]{24}\/steps\/[a-z0-9_]+\/start$/,
  // Actions: adding one, changing it, and its steps (done, parked, passed up, reopened)
  /^\/actions(\/|$)/,
  // Trying the improvement modules: voting on a kaizen idea, saying one read a document,
  // and writing in a problem-solving record (adding a why). Opening, closing, approving
  // and deleting stay set-up.
  /^\/kaizen\/[a-f0-9]{24}\/vote$/,
  /^\/documents\/documents\/[a-f0-9]{24}\/read$/,
  { method: 'PUT', path: /^\/problem-solving\/[a-f0-9]{24}$/ },
  // Closing the note about what happened to a person's reports, and the lines they are on today
  /^\/users\/me\/(reports-seen|lines-today)$/
];

// Changes to one issue or changeover, by its id
const ISSUE_PATH = /^\/(?:lines\/[^/]+|quality)\/issues\/([^/]+)/;
const CHANGEOVER_PATH = /^\/changeovers\/([^/]+)/;
const RUN_PATH = /^\/runs\/([^/]+)/;

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// reason picks the client's translation (client/src/locales/*/errors.json, DEMO_LOCKED)
const locked = (message, reason) => new APIError({ message, status: 403, code: 'DEMO_LOCKED', details: { reason } });

// Reads the form's text fields and fails on the first file
const textFieldsOnly = multer().none();

// An entry is a path, or a method with a path where only that method is everyday work
const isAllowed = (path, method) => ALLOWED_CHANGES.some(allowed => (
  allowed instanceof RegExp ? allowed.test(path) : allowed.method === method && allowed.path.test(path)
));
// Express takes an address in capitals to the same route, so it has to be allowed in small
// letters too: an entry that leaves a path out ("not /kinds") leaves out "/KINDS" with it
const isLockedPath = (path, method) => !isAllowed(path, method) || !isAllowed(path.toLowerCase(), method);

/**
 * The id a path names, as its route will read it: Express decodes each part of an address
 * after this has looked at it, so "%36" here is a "6" there. None where it can't be decoded:
 * the route refuses that address itself.
 */
const idIn = (path, pattern) => {
  try {
    return decodeURIComponent(path.match(pattern)?.[1] || '');
  } catch {
    return '';
  }
};

/**
 * When the demo plant was last loaded: anything closed before it is the demo's history,
 * which stays as it is. null where no plant was loaded (or off the demo).
 */
async function demoHistoryStart() {
  const run = await mongoose.connection.db.collection(MARKER).findOne({ finishedAt: { $exists: true } }, { sort: { startedAt: -1 } });
  return run?.startedAt || null;
}

/**
 * True when the request changes an issue or changeover the demo closed before it was
 * loaded. Records closed later (by visitors, or the demo's live issues) stay usable.
 */
async function changesDemoHistory(path) {
  const issueId = idIn(path, ISSUE_PATH);
  const changeoverId = idIn(path, CHANGEOVER_PATH);
  const runId = idIn(path, RUN_PATH);
  if (!issueId && !changeoverId && !runId) return false;

  const startedAt = await demoHistoryStart();
  if (!startedAt) return false;
  const run = { startedAt };
  if (issueId) {
    if (!mongoose.isValidObjectId(issueId)) return false;
    return !!await mongoose.model('Issue').exists({ _id: issueId, resolvedAt: { $lt: run.startedAt } });
  }
  // A run that ended before the plant was loaded is the demo's history
  if (runId) {
    if (!mongoose.isValidObjectId(runId)) return false;
    return !!await mongoose.model('Run').exists({ _id: runId, endedAt: { $lt: run.startedAt } });
  }
  return !!await mongoose.model('ChangeoverExecution')
    .exists({ changeoverId, actualCompletion: { $lt: run.startedAt } });
}

/** The checks after the change limit: the demo's history, then uploads */
async function checkChange(req, res, next) {
  try {
    if (await changesDemoHistory(req.path)) return next(locked('The demo plant\'s history is view only', 'history'));
  } catch (error) {
    return next(error);
  }
  return checkUploads(req, res, next);
}

/** Refuses a file in a form, and lets the form's text through */
function checkUploads(req, res, next) {
  // Forms are sent as multipart with or without files. Read the text fields here and
  // refuse any file; the route then sees a form without files.
  if (!req.is('multipart/form-data')) return next();
  return textFieldsOnly(req, res, (error) => {
    if (error?.code === 'LIMIT_UNEXPECTED_FILE') return next(locked('Photo uploads are off on the demo', 'uploads'));
    if (error) return next(error);
    // The body is read: stop the route's own upload handler from waiting for it again
    req.headers['content-type'] = 'application/json';
    return next();
  });
}

const demoLock = (req, res, next) => {
  if (!isDemoMode() || READ_METHODS.has(req.method)) return next();
  // A meeting copy is one person's, thrown away when it stops: only uploads are refused
  if (isMeeting()) return checkUploads(req, res, next);
  if (isLockedPath(req.path, req.method)) return next(locked('View only on the demo', 'viewOnly'));

  // Signing in and out don't count towards the demo's change limit
  if (/^\/auth\//.test(req.path)) return checkChange(req, res, next);
  return demoChangeLimiter(req, res, (error) => (error ? next(error) : checkChange(req, res, next)));
};

/** A door that is shut on the demo whatever the allow-list says (tokens, tablets, display links) */
const notOnDemo = (req, res, next) => (isDemoMode() ? res.status(403).json({ status: 'error', code: 'DEMO_MODE', message: 'This is switched off on the demo' }) : next());

module.exports = { demoLock, demoHistoryStart, notOnDemo };
