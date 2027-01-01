// tests/helpers/simulatorStates.js
// What every demo plant's history must show of the states laid over it (a wait for
// parts, a temporary fix, a corrected fix): the checks are the same for each pack.

const mongoose = require('mongoose');

const DAY = 24 * 60 * 60 * 1000;
const model = name => mongoose.model(name);
const notesOf = (issue, eventType) => issue.workNotes.filter(n => n.eventType === eventType);

/**
 * @param {Object} pack - The plant pack that was built
 * @param {Date} now - The time it was built as of
 */
async function expectStates(pack, now) {
  const stories = pack.stories;
  const lineNames = new Map(pack.lines.map(l => [l.key, l.name]));
  const lines = new Map((await model('Line').find().lean()).map(m => [String(m._id), m.name]));
  const all = await model('Issue').find().lean();
  const onLine = (issue, story) => lineNames.get(story.line) === lines.get(String(issue.line))
    && (!story.problem || story.problem === issue.description);

  // Temporary fixes: the ones still in place are what the app's own list returns
  const temporary = all.filter(i => i.resolution?.temporary?.isTemporary);
  expect(temporary).toHaveLength(stories.temporaryFixes.length);
  const inPlace = await model('Issue').temporaryFixesInPlace().lean();
  expect(inPlace).toHaveLength(stories.temporaryFixes.filter(s => !s.madePermanentAfterDays).length);
  for (const issue of temporary) {
    const story = stories.temporaryFixes.find(s => s.needs === issue.resolution.temporary.needs);
    expect(onLine(issue, story)).toBe(true);
    expect(issue).toMatchObject({ status: 'resolved', resolution: { rootCause: story.cause, additionalComments: story.comment, temporary: { needs: story.needs } } });
    expect(now - issue.resolvedAt).toBeGreaterThanOrEqual(story.daysAgo * DAY);
    const madePermanent = notesOf(issue, 'made_permanent');
    if (story.madePermanentAfterDays) {
      expect(issue.resolution.temporary.madePermanentAt - issue.resolvedAt).toBeGreaterThanOrEqual(story.madePermanentAfterDays * DAY - 2 * 60 * 60 * 1000);
      expect(String(issue.resolution.temporary.madePermanentBy)).toBe(String(issue.resolvedBy[0]));
      expect(madePermanent).toHaveLength(1);
      expect(issue.workNotes[issue.workNotes.length - 1].eventType).toBe('made_permanent');
    } else {
      expect(issue.resolution.temporary.madePermanentAt).toBeFalsy();
      expect(madePermanent).toHaveLength(0);
    }
  }

  // A corrected fix: the first version under it, and the note of the day still names it
  const corrected = all.filter(i => i.resolution?.corrections?.length);
  expect(corrected).toHaveLength(stories.correctedFixes.length);
  for (const issue of corrected) {
    const story = stories.correctedFixes.find(s => s.reason === issue.resolution.corrections[0].reason);
    expect(onLine(issue, story)).toBe(true);
    expect(issue.resolution.rootCause).toBe(story.cause);
    expect(issue.resolution.corrections).toHaveLength(1);
    expect(issue.resolution.corrections[0]).toMatchObject({ rootCause: story.wasCause, actionsTaken: story.wasActions, reason: story.reason });
    expect(issue.resolution.corrections[0].correctedAt.getTime()).toBeGreaterThan(issue.resolvedAt.getTime());
    expect(notesOf(issue, 'resolved')[0].params.causeKey).toBe(story.wasCause);
    expect(notesOf(issue, 'fix_corrected')[0].params).toMatchObject({ fromKey: story.wasCause, toKey: story.cause, reason: story.reason });
  }

  // Waits for parts: inside the fix, each with its two notes in order
  const waited = all.filter(i => i.partsWait?.waits?.length);
  const finished = waited.filter(i => i.status === 'resolved');
  expect(finished.length).toBeGreaterThanOrEqual(stories.partsWaits.length);
  for (const issue of finished) {
    expect(issue.partsWait.isWaiting).toBe(false);
    expect(issue.partsWait.waits).toHaveLength(1);
    const [wait] = issue.partsWait.waits;
    expect(wait.startedAt.getTime()).toBeGreaterThanOrEqual(issue.inProgressAt.getTime());
    expect(wait.endedAt.getTime()).toBeGreaterThan(wait.startedAt.getTime());
    expect(wait.endedAt.getTime()).toBeLessThan(issue.resolvedAt.getTime());
    const times = issue.workNotes.map(n => n.createdAt.getTime());
    const [started, arrived] = [notesOf(issue, 'waiting_parts'), notesOf(issue, 'parts_arrived')];
    expect([started.length, arrived.length]).toEqual([1, 1]);
    expect(started[0].createdAt.getTime()).toBe(wait.startedAt.getTime());
    expect(times.indexOf(arrived[0].createdAt.getTime())).toBeGreaterThan(times.indexOf(started[0].createdAt.getTime()));
  }
  for (const rule of stories.partsWaits.filter(r => r.problem)) {
    const withRule = finished.filter(i => i.description === rule.problem && i.partsWait.waits[0].note === rule.part);
    expect(withRule.length).toBeGreaterThanOrEqual(1);
    withRule.forEach(i => expect(i.resolution.rootCause).toBe(rule.cause));
  }

  // One issue someone is on is waiting right now, which the app's own list returns
  const live = stories.liveIssues.filter(l => l.waitingForParts);
  const waiting = await model('Issue').waitingForParts().lean();
  expect(waiting.map(i => [lines.get(String(i.line)), i.description, i.partsWait.waits[0].note]))
    .toEqual(live.map(l => [lineNames.get(l.line), l.problem, l.waitingForParts]));
  waiting.forEach(i => expect(i.partsWait.waits[0].endedAt).toBeFalsy());

  await expectRuns(pack);
  return { temporary, inPlace, corrected, finished, waiting };
}

/**
 * What each line made: a run between every two changeovers, with the product of the die
 * that was in the line; one open run per line, making what the die in it makes; and every
 * issue stamped with the run that was open on its line when it was reported.
 */
async function expectRuns(pack) {
  // What is being introduced: a trial run of it planned next on its line, and nothing else of it
  const introduced = await model('Product').findOne({ productName: pack.stories.introducing.product }).lean();
  const planned = await model('Run').find({ 'products.product': introduced._id }).lean();
  expect(planned.map(run => [run.state, run.trial])).toEqual([['next', true]]);
  const lines = await model('Line').find().lean();
  // The history's runs (a run planned next, such as the trial run of what is being introduced, has not started)
  const runs = await model('Run').find({ state: { $ne: 'next' } }).sort({ startedAt: 1 }).lean();
  const changeovers = await model('ChangeoverExecution').find({ actualCompletion: { $ne: null } }).lean();
  expect(runs).toHaveLength(changeovers.length + lines.length);

  for (const line of lines) {
    const mine = runs.filter(run => String(run.line) === String(line._id));
    const open = mine.filter(run => run.state === 'open');
    expect(open).toHaveLength(1);
    // The die in the line (the tree says) is the one on its open run, and the run makes one of its products
    const inLine = await model('Tooling').find({ parents: line._id }).lean();
    expect(open[0].toolings.map(t => t.name)).toEqual(inLine.map(t => t.name));
    const made = pack.products.filter(p => p.dies.includes(inLine[0].name)).map(p => p.name);
    expect(made).toContain(open[0].products[0].name);
    // In the plant's other language too, as the product is named there
    const product = await model('Product').findById(open[0].products[0].product).lean();
    expect(open[0].products[0].names).toEqual(product.names);
    // One after the other, never two at once, the last one still open
    mine.slice(0, -1).forEach((run, i) => {
      expect(run.state).toBe('ended');
      expect(run.endedAt.getTime()).toBeLessThanOrEqual(mine[i + 1].startedAt.getTime());
      expect(run.endedAt.getTime()).toBeGreaterThan(run.startedAt.getTime());
    });
  }

  // Each changeover that was done ended one run and started the next of its line, and said
  // beforehand what the line would make: the product of the run it started
  const byRun = new Map(runs.map(run => [String(run._id), run]));
  for (const changeover of changeovers) {
    const [from, to] = [byRun.get(String(changeover.fromRun)), byRun.get(String(changeover.toRun))];
    expect([String(from.line), String(to.line)]).toEqual([String(changeover.lineId), String(changeover.lineId)]);
    expect(from.endedAt.getTime()).toBe(changeover.actualStart.getTime());
    expect(to.startedAt.getTime()).toBe(changeover.actualCompletion.getTime());
    expect(changeover.nextRun.products.map(product => product.name)).toEqual(to.products.map(product => product.name));
    expect(changeover.kind).toMatchObject({ name: 'Changeover', inside: false });
  }

  // Every issue with a stamp was reported inside that run, on that run's line; and an issue
  // reported while a run was open on its line has the stamp
  const byId = new Map(runs.map(run => [String(run._id), run]));
  const issues = await model('Issue').find().select('line createdAt run').lean();
  const covering = issue => runs.find(run => String(run.line) === String(issue.line)
    && run.startedAt <= issue.createdAt && (!run.endedAt || issue.createdAt < run.endedAt));
  let stamped = 0;
  for (const issue of issues) {
    const run = covering(issue);
    expect(String(issue.run || '')).toBe(String(run?._id || ''));
    if (issue.run) {
      stamped += 1;
      expect(String(byId.get(String(issue.run)).line)).toBe(String(issue.line));
    }
  }
  // Nearly all of them: only an issue reported in the middle of a changeover has none
  expect(stamped / issues.length).toBeGreaterThan(0.9);
}

module.exports = { expectStates };
