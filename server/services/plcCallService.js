// services/plcCallService.js
// A PLC signal outside its limits opens a call: once it has been out
// as long as the signal says (alerts.callAfterSeconds), a call opens on its first line, of the
// plant's problem the signal names, or in words where it names none. Once per time it goes out:
// back inside its limits, the next time opens another. Looked at as values come in and every
// minute (a value that stays out sends nothing new).

const PLCSignal = require('../models/PLCSignal');
const { logger } = require('../utils/errorHandler');

/** Whether a signal's value is outside its limits (a number below or above, a yes/no at its trigger) */
function isOut(signal) {
  const value = signal.currentValue?.value;
  const alerts = signal.alerts || {};
  if (typeof value === 'number') {
    return (typeof alerts.lowLimit === 'number' && value < alerts.lowLimit) || (typeof alerts.highLimit === 'number' && value > alerts.highLimit);
  }
  if (typeof value === 'boolean' && alerts.triggerOnValue !== undefined && alerts.triggerOnValue !== null) return value === alerts.triggerOnValue;
  return false;
}

/** Open the call for a signal that has been out long enough */
async function openCall(signal) {
  const Issue = require('../models/Issue');
  const line = signal.lines[0];
  const value = signal.currentValue?.value;
  const words = `${signal.name} is outside its limits: ${value}${signal.unit ? ` ${signal.unit}` : ''}`;
  const by = signal.updatedBy || signal.createdBy;
  const problem = signal.alerts.problem ? await require('../models/Problem').findById(signal.alerts.problem).select('problemName').lean() : null;
  // The same problem still open on that line: the signal adds to it, as any report of it does
  if (problem) {
    const open = await Issue.findOne({ line, problem: problem._id, status: { $in: ['open', 'in_progress', 'long_term_action'] } });
    if (open) {
      open.addRecurrence({ notes: words }, by);
      await open.save();
      return open;
    }
  }
  const kind = await require('./callKindService').kindFor(null, by);
  const issue = await Issue.create({
    ...require('./callKindService').stamp(kind),
    ...(problem ? { problem: problem._id, description: problem.problemName } : { description: words, unlisted: { words, at: new Date() } }),
    additionalComments: words, createdBy: by, line, ...(await require('./runService').stampFor(line)), status: 'open'
  });
  return issue;
}

/**
 * Look at the signals that can open a call (all, or those whose values just came in): note
 * when one goes out, open its call once it has been out long enough, and forget the time it
 * was out once it is back inside.
 * @param {string[]} [ids]
 * @returns {Promise<number>} how many calls were opened
 */
async function watch(ids = null, now = new Date()) {
  const signals = await PLCSignal.find({
    ...(ids && { _id: { $in: ids } }),
    'alerts.enabled': true, 'alerts.callAfterSeconds': { $ne: null }, 'lines.0': { $exists: true }
  });
  let opened = 0;
  for (const signal of signals) {
    try {
      const alerts = signal.alerts;
      if (!isOut(signal)) {
        if (alerts.outSince || alerts.called) Object.assign(alerts, { outSince: null, called: false });
      } else if (!alerts.outSince) {
        alerts.outSince = now;
      } else if (!alerts.called && now - new Date(alerts.outSince) >= alerts.callAfterSeconds * 1000) {
        const issue = await openCall(signal);
        Object.assign(alerts, { called: true, call: issue._id });
        opened += 1;
      }
      if (signal.isModified()) await signal.save();
    } catch (error) {
      logger.error('A PLC signal could not open its call', { signalId: String(signal._id), error: error.message });
    }
  }
  return opened;
}

module.exports = { isOut, watch };
