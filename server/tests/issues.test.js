// tests/issues.test.js
// An issue from report to resolved, recurrences and validation.

const mongoose = require('mongoose');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions, starter } = require('./helpers/testApp');
const { createLine, createTooling, reportIssue, createResolutionOptions } = require('./helpers/fixtures');

let app;
let agent;
let line;
let options;

beforeAll(async () => {
  app = await startTestApp();
  agent = await createAdminAgent(app);
  line = await createLine(agent, 'Line Issues');
  options = await createResolutionOptions(agent);
});

afterAll(stopTestApp);

const issueId = res => (res.body.data.issue || res.body.data)._id;

describe('issue lifecycle', () => {
  test('report, start work and resolve with a root cause', async () => {
    const created = await reportIssue(agent, line._id, { description: 'Conveyor jam' });
    expect(created.status).toBe(201);
    const id = issueId(created);

    const start = await agent.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'in_progress' });
    expect(start.status).toBe(200);

    const resolve = await agent.put(`/api/lines/${line._id}/issues/${id}`).send({
      status: 'resolved',
      resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Swapped the belt' }
    });
    expect(resolve.status).toBe(200);

    const list = await agent.get(`/api/lines/${line._id}/issues`);
    const issue = list.body.data.issues.find(i => i._id === id);
    expect(issue.status).toBe('resolved');
    expect(issue.resolution.rootCause).toBe(options.rootCause);
    // The history names the cause as the technician picked it, not its key
    const note = issue.workNotes.find(n => n.eventType === 'resolved');
    expect(note.text).toBe('Issue resolved: Worn part');
    // Automatic notes carry their message and values, for any language
    expect(note).toMatchObject({ messageKey: 'resolved', params: { cause: 'Worn part', causeKey: 'worn_part' } });
    const started = issue.workNotes.find(n => n.eventType === 'status_change');
    expect(started).toMatchObject({ messageKey: 'statusChangedFrom', params: { from: 'open', to: 'in_progress' } });
  });

  test('resolving without a root cause is refused', async () => {
    const created = await reportIssue(agent, line._id, { description: 'Sensor fault' });
    const res = await agent.put(`/api/lines/${line._id}/issues/${issueId(created)}`).send({
      status: 'resolved',
      resolution: { actionsTaken: [options.actionTaken] }
    });
    expect(res.status).toBe(400);
  });

  test('reporting an active problem again logs a recurrence instead of a new issue', async () => {
    const first = await reportIssue(agent, line._id, { description: 'Low air pressure' });
    expect(first.status).toBe(201);

    const again = await reportIssue(agent, line._id, { description: 'Low air pressure', additionalComments: 'Dropped again at start-up' });
    expect(again.status).toBe(200);

    const list = await agent.get(`/api/lines/${line._id}/issues`);
    const matches = list.body.data.issues.filter(i => i.description === 'Low air pressure');
    expect(matches).toHaveLength(1);
    expect(matches[0].recurrences).toHaveLength(1);
  });

  // A problem's name may be one character, and reporting sends that name: a report's
  // description had to be five, so a problem called "Jam" could be made and never reported
  test('a problem with a short name can be reported', async () => {
    expect((await agent.post('/api/problems').send({ problemName: 'Jam' })).status).toBe(201);
    const res = await reportIssue(agent, line._id, { description: 'Jam' });
    expect(res.status).toBe(201);
    expect((res.body.data.issue || res.body.data).description).toBe('Jam');
  });

  test('an issue needs a description', async () => {
    const res = await reportIssue(agent, line._id, { description: '' });
    expect(res.status).toBe(400);
  });

  test('a station that is not on the machine is refused', async () => {
    const res = await reportIssue(agent, line._id, {
      description: 'Wrong station',
      stationId: new mongoose.Types.ObjectId().toString()
    });
    expect(res.status).toBe(400);
  });

  test('two people saving one issue at once: the second is told, not silently undone', async () => {
    const Issue = require('../models/Issue');
    const id = issueId(await reportIssue(agent, line._id, { description: 'Seal leak' }));
    const first = await Issue.findById(id);
    const second = await Issue.findById(id);
    first.additionalComments = 'Changed by the first person';
    await first.save();
    second.additionalComments = 'Changed by the second person';
    await expect(second.save()).rejects.toMatchObject({ name: 'VersionError' });
    expect((await Issue.findById(id).lean()).additionalComments).toBe('Changed by the first person');
  });

  // The same through the API: what the second person is told
  test('two resolves in the same instant: one is saved, the other is told why, and one fix is kept', async () => {
    const Issue = require('../models/Issue');
    await agent.post('/api/resolution/root-causes').send({ key: 'bent_bracket', label: 'Bent bracket' });
    const id = issueId(await reportIssue(agent, line._id, { description: 'Chain off' }));
    const base = `/api/lines/${line._id}/issues/${id}`;
    await agent.put(base).send({ status: 'in_progress' });
    const other = await createAgentWithPermissions(app, starter('technician'), { email: 'second@issues.test', roleKey: 'second_technician' });
    const fix = cause => ({ status: 'resolved', resolution: { rootCause: cause, actionsTaken: [options.actionTaken], additionalComments: `Fixed: ${cause}` } });

    const answers = await Promise.all([agent.put(base).send(fix(options.rootCause)), other.put(base).send(fix('bent_bracket'))]);
    expect(answers.map(a => a.status).sort()).toEqual([200, 409]);
    const saved = answers.find(a => a.status === 200);
    const refused = answers.find(a => a.status === 409);
    expect(refused.body.code).toBe('CONFLICT');
    expect(['STALE_VERSION', 'ALREADY_RESOLVED']).toContain(refused.body.details.reason);
    expect(refused.body.message).toMatch(/Close it and open it again/);

    const issue = await Issue.findById(id).lean();
    expect(issue.status).toBe('resolved');
    expect(issue.resolution.rootCause).toBe(saved.body.data.resolution.rootCause);
    expect(issue.resolution.additionalComments).toBe(`Fixed: ${issue.resolution.rootCause}`);
    expect(issue.resolvedBy).toHaveLength(1);
    expect(issue.workNotes.filter(n => n.eventType === 'resolved')).toHaveLength(1);
  });

  // Two technicians had the Resolve dialog open; the second saved some seconds after the first
  // and the fix, its cause and its time became the second person's
  test('a second resolve is refused, and the first fix, its people and its time stay', async () => {
    await agent.post('/api/resolution/root-causes').send({ key: 'loose_guide', label: 'Loose guide' });
    const base = `/api/lines/${line._id}/issues/${issueId(await reportIssue(agent, line._id, { description: 'Belt slip' }))}`;
    const fix = cause => ({ status: 'resolved', resolution: { rootCause: cause, actionsTaken: [options.actionTaken], additionalComments: `Fixed: ${cause}` } });
    expect((await agent.put(base).send(fix(options.rootCause))).status).toBe(200);
    const Issue = require('../models/Issue');
    const saved = await Issue.findById(base.split('/').pop()).lean();

    const other = await createAgentWithPermissions(app, starter('technician'));
    const again = await other.put(base).send(fix('loose_guide'));
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'CONFLICT', details: { reason: 'ALREADY_RESOLVED' } });
    // The same through the route that carries photos
    const withPhotos = await other.put(`${base}/resolve-with-attachments`)
      .field('status', 'resolved').field('resolution[rootCause]', 'loose_guide').field('resolution[actionsTaken][0]', options.actionTaken);
    expect(withPhotos.status).toBe(409);
    expect(withPhotos.body.details.reason).toBe('ALREADY_RESOLVED');

    const after = await Issue.findById(saved._id).lean();
    expect(after.resolution.rootCause).toBe(options.rootCause);
    expect(after.resolution.additionalComments).toBe(`Fixed: ${options.rootCause}`);
    expect(after.resolvedAt).toEqual(saved.resolvedAt);
    expect(after.resolvedBy.map(String)).toEqual(saved.resolvedBy.map(String));
    expect(after.workNotes.filter(n => n.eventType === 'resolved')).toHaveLength(1);
  });

  test('two resolves in the same instant: one is saved, the other is told', async () => {
    const base = `/api/lines/${line._id}/issues/${issueId(await reportIssue(agent, line._id, { description: 'Film tear' }))}`;
    const fix = { status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] } };
    const answers = await Promise.all([agent.put(base).send(fix), agent.put(base).send(fix)]);
    expect(answers.map(a => a.status).sort()).toEqual([200, 409]);
  });

  // The status route put a resolved issue back to open with its fix, its time and its
  // people still on it. A fixed problem that comes back is reported again.
  test('a resolved issue stays resolved: no status change puts it back', async () => {
    const id = issueId(await reportIssue(agent, line._id, { description: 'Guard open' }));
    const base = `/api/lines/${line._id}/issues/${id}`;
    await agent.put(base).send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] } });
    for (const status of ['open', 'in_progress']) {
      const res = await agent.put(base).send({ status });
      expect(res.status).toBe(409);
      expect(res.body.details.reason).toBe('RESOLVED_STAYS');
    }
    const Issue = require('../models/Issue');
    expect((await Issue.findById(id).lean()).status).toBe('resolved');
    // Reported again, it is a new issue: that is what makes it a repeat in the charts
    const back = await reportIssue(agent, line._id, { description: 'Guard open' });
    expect(back.status).toBe(201);
    expect(issueId(back)).not.toBe(id);
  });

  // No screen could change a fix once it was saved (what if
  // someone resolved it and the resolution was not the correct fix?). A correction keeps the fix
  // it replaces, says who and why, and leaves the time it was fixed alone.
  describe('correcting a recorded fix', () => {
    let base;
    let saved;
    const Issue = require('../models/Issue');
    const fixWith = (cause, extra = {}) => ({ resolution: { rootCause: cause, actionsTaken: [options.actionTaken], additionalComments: 'The guide was loose, not worn' }, reason: 'Picked the wrong cause', ...extra });

    beforeAll(async () => {
      await agent.post('/api/resolution/root-causes').send({ key: 'bent_bracket', label: 'Bent bracket' });
      const id = issueId(await reportIssue(agent, line._id, { description: 'Carton skew' }));
      base = `/api/lines/${line._id}/issues/${id}`;
      await agent.put(base).send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken], additionalComments: 'Swapped the guide' } });
      saved = await Issue.findById(id).lean();
    });

    test('the fix changes, the first version and the reason are kept, the time and the people stay', async () => {
      // How many fixes the charts count for the cause before this one is corrected to it.
      // (An earlier test lets two people resolve one issue in the same instant, one of them
      // with this cause: whichever wins, this test is about one more. It expected exactly 1
      // and failed whenever the other person won.)
      const counted = async () => {
        const analytics = await agent.get('/api/analytics/issues').query({ lineId: String(line._id) });
        return Object.fromEntries(analytics.body.data.byRootCause.map(c => [c.key, c.count])).bent_bracket || 0;
      };
      const before = await counted();
      const res = await agent.put(`${base}/resolution`).send(fixWith('bent_bracket'));
      expect(res.status).toBe(200);
      expect(res.body.data.resolution.rootCause).toBe('bent_bracket');
      expect(res.body.data.resolution.corrections).toHaveLength(1);
      expect(res.body.data.resolution.corrections[0]).toMatchObject({
        rootCause: options.rootCause, additionalComments: 'Swapped the guide', reason: 'Picked the wrong cause', correctedBy: { name: expect.any(String) }
      });
      const after = await Issue.findById(saved._id).lean();
      expect(after.status).toBe('resolved');
      expect(after.resolvedAt).toEqual(saved.resolvedAt);
      expect(after.resolvedBy.map(String)).toEqual(saved.resolvedBy.map(String));
      const note = after.workNotes.find(n => n.eventType === 'fix_corrected');
      expect(note).toMatchObject({ messageKey: 'fixCorrectedCause', params: { fromCause: 'Worn part', toCause: 'Bent bracket', reason: 'Picked the wrong cause' } });
      // The charts count the corrected cause from then on
      expect(await counted()).toBe(before + 1);
    });

    test('it needs a reason, a root cause and an action', async () => {
      expect((await agent.put(`${base}/resolution`).send(fixWith('bent_bracket', { reason: '' }))).status).toBe(400);
      expect((await agent.put(`${base}/resolution`).send({ resolution: { rootCause: '', actionsTaken: [options.actionTaken] }, reason: 'x' })).status).toBe(400);
      expect((await agent.put(`${base}/resolution`).send({ resolution: { rootCause: 'bent_bracket', actionsTaken: [] }, reason: 'x' })).status).toBe(400);
      expect((await agent.put(`${base}/resolution`).send(fixWith('no_such_cause'))).status).toBe(400);
    });

    test('only the people who fixed it, or someone who can manage lines', async () => {
      const bystander = await createAgentWithPermissions(app, ['VIEW_LINES'], { email: 'bystander@test.local', roleKey: 'test_bystander' });
      expect((await bystander.put(`${base}/resolution`).send(fixWith(options.rootCause))).status).toBe(403);
      const lead = await createAgentWithPermissions(app, starter('supervisor'), { email: 'lead@test.local', roleKey: 'test_lead' });
      expect((await lead.put(`${base}/resolution`).send(fixWith(options.rootCause, { reason: 'It was worn after all' }))).status).toBe(200);
      // Someone who fixed an issue corrects their own
      const fixer = await createAgentWithPermissions(app, starter('technician'), { email: 'fixer@test.local', roleKey: 'test_fixer' });
      const own = `/api/lines/${line._id}/issues/${issueId(await reportIssue(agent, line._id, { description: 'Glue nozzle blocked' }))}`;
      await fixer.put(own).send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] } });
      expect((await fixer.put(`${own}/resolution`).send(fixWith('bent_bracket'))).status).toBe(200);
      expect((await Issue.findById(saved._id).lean()).resolution.corrections).toHaveLength(2);
    });

    test('an issue that is not resolved has no fix to correct', async () => {
      const open = `/api/lines/${line._id}/issues/${issueId(await reportIssue(agent, line._id, { description: 'Tape roll empty' }))}`;
      const res = await agent.put(`${open}/resolution`).send(fixWith('bent_bracket'));
      expect(res.status).toBe(409);
      expect(res.body.details.reason).toBe('NOT_RESOLVED');
    });
  });

  // A note after the fix: it is kept on the
  // issue, by whoever sees the lines, and changes nothing of the fix
  test('a work note can be added to a resolved issue, and the fix stays as it was', async () => {
    const id = issueId(await reportIssue(agent, line._id, { description: 'Seal drift' }));
    expect((await agent.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'resolved', resolution: { rootCause: options.rootCause, actionsTaken: [options.actionTaken] } })).status).toBe(200);
    const Issue = require('../models/Issue');
    const before = await Issue.findById(id).lean();
    const operator = await createAgentWithPermissions(app, starter('operator'), { email: 'late-note@test.local', roleKey: 'late_note' });
    const res = await operator.post(`/api/lines/${line._id}/issues/${id}/work-notes`).send({ text: 'It came loose again at the end of the shift' });
    expect(res.status).toBeLessThan(300);
    const after = await Issue.findById(id).lean();
    expect(after.workNotes.map(n => n.text)).toContain('It came loose again at the end of the shift');
    expect([after.status, after.resolution.rootCause, String(after.resolvedAt)]).toEqual(['resolved', before.resolution.rootCause, String(before.resolvedAt)]);
  });

  test('without xss-clean: hostile HTML is refused, ordinary text is kept as typed', async () => {
    const id = issueId(await reportIssue(agent, line._id, { description: 'Belt slip' }));
    const notes = `/api/lines/${line._id}/issues/${id}/work-notes`;
    expect((await agent.post(notes).send({ text: '<script>alert(1)</script>' })).status).toBe(400);
    expect((await agent.post(notes).send({ text: '<img src=x onerror=alert(1)>' })).status).toBe(400);
    const ok = await agent.post(notes).send({ text: 'Tension < 5 N, guide & roller fine' });
    expect(ok.status).toBeLessThan(300);
    const Issue = require('../models/Issue');
    const saved = (await Issue.findById(id).lean()).workNotes.map(n => n.text);
    expect(saved).toContain('Tension < 5 N, guide & roller fine');
  });

  test('no duplicates by design: a repeat report adds to the open issue, with or without details', async () => {
    const first = await reportIssue(agent, line._id, { description: 'Wrapper misfeed' });
    expect(first.status).toBe(201);
    const again = await reportIssue(agent, line._id, { description: 'Wrapper misfeed' });
    expect(again.status).toBeLessThan(300);
    const Issue = require('../models/Issue');
    const open = await Issue.find({ line: line._id, description: 'Wrapper misfeed' }).lean();
    expect(open).toHaveLength(1);
    expect(open[0].recurrences).toHaveLength(1);
  });

  // The checks were a hand-written list.includes('MANAGE_LINES'), which an administrator
  // (who holds SUPER_ADMIN instead) failed: Defer and Reopen were offered and then refused
  test('an administrator defers, resumes and reopens an issue someone else reported, without having written a note on it', async () => {
    const operator = await createAgentWithPermissions(app, starter('operator'), { email: 'operator@test.local', roleKey: 'issues_operator' });
    const reason = await agent.post('/api/long-term-reasons').send({ key: 'waiting_parts', label: 'Waiting for parts' });
    expect(reason.status).toBe(201);
    const deferral = {
      reason: (reason.body.data.reason || reason.body.data)._id,
      plannedAction: 'Order the gearbox and fit it at the weekend',
      targetDate: '2099-01-01'
    };
    const url = async (id, action) => `/api/lines/${line._id}/issues/${id}/${action}`;
    const statusOf = async id => (await agent.get(`/api/lines/${line._id}/issues`)).body.data.issues.find(i => i._id === id).status;

    const id = issueId(await reportIssue(operator, line._id, { description: 'Gearbox noise' }));
    await agent.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'in_progress' });

    expect((await agent.post(await url(id, 'defer')).send(deferral)).status).toBe(200);
    expect(await statusOf(id)).toBe('long_term_action');
    expect((await agent.post(await url(id, 'resume')).send({})).status).toBe(200);
    expect(await statusOf(id)).toBe('in_progress');

    expect((await agent.post(await url(id, 'defer')).send(deferral)).status).toBe(200);
    expect((await agent.post(await url(id, 'reopen-deferred')).send({})).status).toBe(200);
    expect(await statusOf(id)).toBe('open');

    // Someone who neither wrote a note on it nor manages lines still can't defer it
    await agent.put(`/api/lines/${line._id}/issues/${id}`).send({ status: 'in_progress' });
    const outsider = await createAgentWithPermissions(app, starter('technician'), { email: 'outsider@test.local', roleKey: 'issues_outsider' });
    expect((await outsider.post(await url(id, 'defer')).send(deferral)).status).toBe(403);
  });

  // The line window folds each answer into the issue it shows. Only the list and the report
  // named what the issue carried; after a defer, resume, reopen or edit it showed a database
  // id instead. (It carried the tooling ticked on the report then; it carries its station
  // and what it belongs to now.)
  test('every answer that carries the issue names its station and what it belongs to, not just ids', async () => {
    const tooling = await createTooling(agent, 'Vanilla die', [line._id]);
    const stationType = await require('../models/AssetType').findOne({ role: 'station' }).lean();
    const station = (await agent.post('/api/asset-tree').send({ name: 'Trim press', key: 'trim_press', assetType: String(stationType._id), parent: String(line._id) })).body.data;
    const reason = await agent.post('/api/long-term-reasons').send({ key: 'needs_project', label: 'Needs a project' });
    const deferral = {
      reason: (reason.body.data.reason || reason.body.data)._id, plannedAction: 'Rebuild the die', targetDate: '2099-01-01',
      belongsToKind: 'tooling', belongsToId: String(tooling._id)
    };
    const url = (id, action) => `/api/lines/${line._id}/issues/${id}${action}`;
    const names = (res) => {
      const issue = res.body.data.issue || res.body.data;
      return [issue.station?.name, issue.belongsTo?.name || ''];
    };

    const created = await reportIssue(agent, line._id, { description: 'Flash on the part', stationId: String((station.asset || station)._id) });
    expect(names(created)).toEqual(['Trim press', '']);
    const id = issueId(created);

    expect(names(await agent.put(url(id, '')).send({ status: 'in_progress' }))).toEqual(['Trim press', '']);
    expect(names(await agent.post(url(id, '/work-notes')).send({ text: 'Checked the vents' }))).toEqual(['Trim press', '']);
    // Set aside, with what it belongs to said
    expect(names(await agent.post(url(id, '/defer')).send(deferral))).toEqual(['Trim press', 'Vanilla die']);
    expect(names(await agent.post(url(id, '/resume')).send({}))).toEqual(['Trim press', 'Vanilla die']);
    expect(names(await agent.post(url(id, '/defer')).send(deferral))).toEqual(['Trim press', 'Vanilla die']);
    expect(names(await agent.post(url(id, '/reopen-deferred')).send({}))).toEqual(['Trim press', 'Vanilla die']);
    const edited = await agent.put(url(id, '/edit')).field('description', 'Flash on the part').field('additionalComments', 'Worse on cavity 2').field('editReason', 'More detail');
    expect(names(edited)).toEqual(['Trim press', 'Vanilla die']);
  });

  test('two reports that slipped through are merged without a root cause', async () => {
    const Issue = require('../models/Issue');
    const original = issueId(await reportIssue(agent, line._id, { description: 'Label skew' }));
    // A second one made directly, as before the rule (or reported at another station)
    const copy = await Issue.create({ description: 'Label skew', line: line._id, createdBy: (await Issue.findById(original)).createdBy, additionalComments: 'Second report', status: 'open' });
    const res = await agent.post(`/api/lines/${line._id}/issues/${copy._id}/duplicate-of/${original}`);
    expect(res.status).toBe(200);
    const left = (await agent.get(`/api/lines/${line._id}/issues`)).body.data.issues.filter(i => i.description === 'Label skew');
    expect(left).toHaveLength(1);
    expect(left[0].recurrences.map(r => r.notes)).toEqual(['Second report']);
  });
});

