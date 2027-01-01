// server/simulator/engine.js
// The demo plant simulator: reads a plant pack (./packs) and builds the
// plant plus about 13 weeks of history ending now: issues with root causes and work
// notes, changeovers, PM completions and a quality hold, with the pack's planted
// stories on top, and a few states laid over the finished history (waits for parts,
// temporary fixes, a corrected fix). Dates are relative to the run time, so the plant
// always looks current.
//
// Records are written with the app's own models. History uses insertMany, which skips
// save hooks, so nothing calls an AI provider or Telegram while loading.
//
// Every pack uses the same role keys, because the engine and the demo's sign-in buttons
// look people up by them: admin, plant_manager, supervisor, technician, quality_tech and
// operator. Its stories (pack.stories) are all optional; see packs/cookie.js for each.

const moment = require('moment-timezone');

const { createRandom } = require('./random');
// Names and the plant's words in other languages
const { namesFor, termsFor } = require('./packs/translations');
const { getFacilityTimezone, getShifts, SHIFT_KEYS, SHIFTS } = require('../config/timezone.config');
const { seedAssetTypes } = require('../seeds/assetTypes');
const { RUN_STATE } = require('../constants/statusEnums');
const treeService = require('../services/treeService');
const { nextChangeoverId } = require('../utils/changeoverId');
const defaultKnowledge = require('../seeds/merlinKnowledge');

const model = name => require(`../models/${name}`);

const MINUTE = 60 * 1000;

// ==================== HELPERS ====================

/** The made-up email domain of a pack's people (cookie.staysolved.com) */
const emailDomain = pack => pack.emailDomain || `${pack.key}.staysolved.com`;
const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const emailFor = (name, domain) => `${name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@${domain}`;
const addMinutes = (date, minutes) => new Date(date.getTime() + minutes * MINUTE);
/** The first person in the pack with this role */
const firstUser = (users, roleKey) => Object.values(users).find(u => u.roleKey === roleKey);

/**
 * The plant calendar: working days and their shifts, in plant time, through the end
 * of the current week. Each working day has its three shifts; a shift that starts
 * earlier in the day than the first shift (the night shift) belongs to the night after
 * that day.
 *
 * The calendar never depends on the time of day: history is generated for the whole
 * week and what falls after now is dropped afterwards, so the past comes out the same
 * whenever the plant is built, and completed weeks repeat from week to week.
 */
function buildCalendar(pack, now) {
  const firstStart = SHIFTS[SHIFT_KEYS[0]].start;
  const weekZero = moment.tz(now, getFacilityTimezone()).startOf('isoWeek').subtract(pack.weeks - 1, 'weeks');
  const shifts = [];
  for (let week = 0; week < pack.weeks; week++) {
    for (const weekday of pack.workingDays) {
      const day = weekZero.clone().add(week, 'weeks').isoWeekday(weekday).startOf('day');
      for (const key of SHIFT_KEYS) {
        const { start, end } = SHIFTS[key];
        const startAt = day.clone().add(start < firstStart ? 24 + start : start, 'hours');
        const hours = end - start;
        shifts.push({ week, weekday, key, start: startAt.toDate(), end: startAt.clone().add(hours, 'hours').toDate() });
      }
    }
  }
  return { weekZero, shifts };
}

/** Plant-time date for week/weekday/hour (story placement) */
const plantTime = (calendar, week, weekday, hour, minute = 0) => calendar.weekZero.clone()
  .add(week, 'weeks').isoWeekday(weekday).startOf('day').add(hour, 'hours').add(minute, 'minutes').toDate();

// ==================== THE PLANT ====================

async function createSetup(pack, { password, log }) {
  const Role = model('Role');
  const User = model('User');

  const { syncPermissions } = require('../services/setupService');
  const permissionIds = await syncPermissions();

  const roles = {};
  for (const r of pack.roles) {
    const missing = r.permissions.filter(k => !permissionIds.has(k));
    if (missing.length) throw new Error(`Pack role "${r.key}" uses unknown permissions: ${missing.join(', ')}`);
    roles[r.key] = await Role.create({
      key: r.key, name: r.name, description: r.description, starter: r.starter || null,
      // Where the role's people land, as the starter role says (the plant manager on the numbers)
      startPage: r.startPage || '',
      permissions: r.permissions.map(k => permissionIds.get(k))
    });
  }

  // A crew for each shift, always on it (crewService). A person on a shift is in its crew,
  // and a person in a crew keeps no shift of their own (models/User.js).
  const crews = {};
  for (const [order, key] of SHIFT_KEYS.entries()) {
    const name = (pack.crews || DEFAULT_CREWS)[order] || `${DEFAULT_CREWS[0]} ${order + 1}`;
    crews[key] = await model('Crew').create({ name, shift: key, order });
  }

  const users = {};
  for (const u of pack.users) {
    const doc = await User.create({
      name: u.name,
      email: u.key === 'admin' ? `admin@${emailDomain(pack)}` : emailFor(u.name, emailDomain(pack)),
      password,
      dynamicRole: roles[u.role]._id,
      ...(u.shift && crews[u.shift] && { crew: crews[u.shift]._id }),
      isVerified: true
    });
    // Plain records for the history: who works which shift in which role
    users[u.key] = { _id: doc._id, name: doc.name, email: doc.email, shift: u.shift, roleKey: u.role };
  }
  await reportingLines(pack, roles, users);
  log(`  ${pack.roles.length} roles, ${pack.users.length} people, ${Object.keys(crews).length} crews`);
  return { roles, users, crews };
}

// The crews a pack names nothing for: one for each shift, in order
const DEFAULT_CREWS = ['A', 'B', 'C', 'D'];

/**
 * Who reports to whom (peopleService): operators and technicians to their shift's
 * supervisor, everyone else below the plant manager to the plant manager, and each
 * supervisor stands in for the next. Each role says the role above, as the starter roles
 * declare it. No draw is made.
 */
async function reportingLines(pack, roles, users) {
  const Role = model('Role');
  const User = model('User');
  // The role above each, as the app's starter roles say (modules/starterRoles.js)
  const { STARTER_ROLES } = require('../modules/starterRoles');
  for (const [key, role] of Object.entries(roles)) {
    const above = STARTER_ROLES[key]?.above;
    if (above && roles[above]) await Role.updateOne({ _id: role._id }, { $set: { reportsTo: roles[above]._id } });
  }
  const all = Object.values(users);
  const manager = all.find(u => u.roleKey === 'plant_manager');
  const supervisors = all.filter(u => u.roleKey === 'supervisor');
  const supervisorOf = shift => supervisors.find(u => u.shift === shift);
  for (const person of all) {
    let to = null;
    if (['operator', 'technician'].includes(person.roleKey)) to = supervisorOf(person.shift) || supervisors[0] || manager;
    else if (!['admin', 'plant_manager'].includes(person.roleKey)) to = manager;
    if (to && String(to._id) !== String(person._id)) await User.updateOne({ _id: person._id }, { $set: { reportsTo: to._id } });
  }
  for (const [at, supervisor] of supervisors.entries()) {
    const next = supervisors[(at + 1) % supervisors.length];
    if (next !== supervisor) await User.updateOne({ _id: supervisor._id }, { $set: { standIn: next._id } });
  }
}

async function createPlant(pack, { users, log }) {
  const admin = users.admin._id;
  const PlantSettings = model('PlantSettings');
  const Asset = model('Asset');
  const AssetType = model('AssetType');
  const Product = model('Product');

  await PlantSettings.updateTerminology(pack.terminology, admin, termsFor(pack.key));
  await PlantSettings.updateModules(pack.modules || {}, admin);
  // The history is built in the server's current timezone and shifts, so save those with it
  await PlantSettings.updatePlant({ plantName: pack.name, timezone: getFacilityTimezone(), shifts: getShifts().map(({ name, ...shift }) => ({ ...shift, ...(name && { name }) })) }, admin);
  // The Help articles that come with the app, in this plant's words
  require('../services/plantSettingsService').clearCache();
  await require('../services/helpArticleService').syncBuiltInArticles();

  await seedAssetTypes(admin);
  const types = new Map((await AssetType.find({}).lean()).map(t => [t.key, t._id]));

  const plantAsset = await Asset.create({
    name: pack.name, key: slug(pack.name), assetType: types.get('plant'), parents: [], createdBy: admin
  });

  const lines = {};
  for (const [i, l] of pack.lines.entries()) {
    // A line is a node of the tree, made the way the app makes one
    const line = await treeService.createLine({
      name: l.name, names: namesFor(l.name), typeId: types.get('production_line'), parentId: plantAsset._id,
      description: l.description, notes: l.description, order: i, userId: admin
    });
    const stations = {};
    for (const [j, s] of l.stations.entries()) {
      stations[s.key] = await Asset.create({
        name: s.name, names: namesFor(s.name), key: `${slug(l.name)}_${s.key}`, assetType: types.get(s.type), parents: [line._id],
        order: j, createdBy: admin
      });
    }
    lines[l.key] = { ...l, line, stations };
  }

  const dies = {};
  for (const l of Object.values(lines)) {
    for (const dieName of l.dies) {
      dies[dieName] = await treeService.createTooling({ name: dieName, names: namesFor(dieName), lineIds: [l.line._id], userId: admin });
    }
  }
  const products = {};
  for (const p of pack.products) {
    const dieDocs = p.dies.map(d => dies[d]);
    products[p.name] = await Product.create({
      productName: p.name,
      names: namesFor(p.name),
      associatedToolings: dieDocs.map(d => d._id),
      associatedLines: dieDocs.flatMap(d => d.associatedLines),
      addedBy: admin
    });
  }
  const words = key => pack.terminology[key].plural.toLowerCase();
  log(`  ${pack.lines.length} ${words('line')}, ${Object.keys(dies).length} ${words('tooling')}, ${pack.products.length} ${words('product')}`);
  return { lines, dies, products };
}

// How a pack writes a unit, and how a setting says it
const UNIT_WORDS = { fahrenheit: '°F', celsius: '°C', minutes: 'min', seconds: 's', ton: 't' };

/**
 * The plant's recipes: its kind of line gets the pack's settings (each a reading with its
 * limits, under one heading) and keeps a sheet per tooling; each line and tooling then gets
 * its standard. All through the one service, as a plant would do it on screen.
 */
async function createRecipes(pack, { users, lines, dies, log }) {
  const admin = users.admin._id;
  const setupSheetService = require('../services/setupSheetService');
  const kind = await model('AssetType').findOne({ key: 'production_line' }).select('_id').lean();

  await setupSheetService.saveKind(kind._id, {
    sheetBy: { tooling: true, product: false },
    settings: pack.recipeParameters.map(p => ({
      key: p.key, name: p.name, names: namesFor(p.name), type: 'reading', unit: UNIT_WORDS[p.unit] || p.unit || '', min: p.min, max: p.max, group: pack.recipeGroup.name
    }))
  }, admin);

  let sheets = 0;
  for (const l of Object.values(lines)) {
    for (const dieName of l.dies) {
      const known = new Set(pack.recipeParameters.map(p => p.key));
      const answers = Object.fromEntries(Object.entries(pack.recipes[dieName] || {}).filter(([key]) => known.has(key)));
      await setupSheetService.setStandard(l.line._id, { tooling: dies[dieName]._id, answers }, admin);
      sheets++;
    }
  }
  log(`  ${sheets} ${pack.terminology.setupSheet.plural.toLowerCase()}`);
  return { sheets };
}

async function createLists(pack, { users, log }) {
  const addedBy = users.admin._id;
  // Root causes, actions taken and the reasons to set an issue aside are lists of the
  // plant's (config/lists.js), each an entry
  const entry = list => ({ label, ...said }, order) => ({ ...said, list, name: label, names: namesFor(label), order, addedBy });
  await model('ListEntry').insertMany([...pack.rootCauses.map(entry('root_causes')), ...pack.actions.map(entry('actions_taken')), ...pack.longTermReasons.map(entry('long_term_reasons'))]);
  await model('Problem').insertMany(pack.problems.map(p => ({ problemName: p.name, names: namesFor(p.name), isQualityRelated: !!p.quality, addedBy })));


  const fromPack = new Map(pack.knowledge.map(k => [k.key, k]));
  const entries = [
    ...pack.knowledge.map((k, order) => ({ ...k, includeFor: [], order })),
    ...defaultKnowledge.filter(k => !fromPack.has(k.key))
  ];
  await model('MerlinKnowledge').insertMany(entries.map(e => ({ ...e, lastEditedBy: addedBy })));
  log(`  ${pack.problems.length} problems, ${pack.rootCauses.length} root causes, ${entries.length} Merlin knowledge entries`);
}

// ==================== HISTORY ====================

/**
 * Die runs per line and the changeovers between them: generated for the whole
 * calendar, then the ones finished by now are kept.
 * @returns {{ changeovers: Object[], dieAt: (lineKey, date) => dieName, currentDie: Object }}
 */
function simulateChangeovers(pack, ctx, calendar, random, now) {
  const { users, lines } = ctx;
  const changeovers = [];
  const runs = {};
  const supervisors = Object.values(users).filter(u => u.roleKey === 'supervisor');
  const techs = Object.values(users).filter(u => u.roleKey === 'technician');

  for (const l of Object.values(lines)) {
    let die = l.dies[0];
    runs[l.key] = [{ die, from: calendar.shifts[0].start }];
    let index = 0;
    for (;;) {
      // Next changeover after 2-4 working days (6-12 shifts), at the start of a day or evening shift
      index += random.int(pack.changeovers.everyDays[0] * 3, pack.changeovers.everyDays[1] * 3);
      // Changeovers happen on day or evening shifts: a night slot moves to the next morning
      if (calendar.shifts[index]?.key === SHIFT_KEYS[2]) index += 1;
      const slot = calendar.shifts[index];
      if (!slot) break;
      const next = l.dies[(l.dies.indexOf(die) + 1) % l.dies.length];
      const rule = pack.changeovers.minutes[`${die} -> ${next}`] ?? pack.changeovers.defaultMinutes;
      // A number, or { before, after, fromWeek } for a change that got faster (a SMED project)
      const median = typeof rule === 'number' ? rule : (slot.week >= rule.fromWeek ? rule.after : rule.before);
      const scheduledStart = addMinutes(slot.start, random.int(0, 30));
      const actualStart = addMinutes(scheduledStart, random.int(0, 12));
      const actualCompletion = addMinutes(actualStart, Math.max(8, random.lognormal(median, 0.15)));
      const tech = random.pick(techs.filter(t => t.shift === slot.key)) || random.pick(techs);
      const scheduledBy = random.pick(supervisors)._id;
      if (actualCompletion <= now) {
        changeovers.push({
          line: l, from: die, to: next, scheduledStart, actualStart, actualCompletion,
          scheduledBy, startedBy: tech._id, completedBy: tech._id
        });
        runs[l.key].push({ die: next, from: actualCompletion });
      }
      die = next;
    }
    die = runs[l.key][runs[l.key].length - 1].die;

    // One upcoming changeover per line tomorrow, so the dashboard has something scheduled
    const nextSlot = moment.tz(now, getFacilityTimezone()).add(1, 'day').startOf('day')
      .add(SHIFTS[SHIFT_KEYS[0]].start + 2 + Object.keys(lines).indexOf(l.key), 'hours').toDate();
    changeovers.push({
      line: l, from: die, to: l.dies[(l.dies.indexOf(die) + 1) % l.dies.length], scheduledStart: nextSlot,
      scheduledBy: random.pick(supervisors)._id, upcoming: true
    });
  }

  const dieAt = (lineKey, date) => {
    const list = runs[lineKey];
    let current = list[0].die;
    for (const run of list) { if (run.from <= date) current = run.die; else break; }
    return current;
  };
  const currentDie = Object.fromEntries(Object.keys(runs).map(k => [k, dieAt(k, now)]));
  // (runs: each line's stretches on one die, [{ die, from }], in order)
  return { changeovers, dieAt, currentDie, stretches: runs };
}

async function saveChangeovers(pack, changeovers, ctx) {
  const ChangeoverExecution = model('ChangeoverExecution');
  const used = new Set();
  const ids = [];
  for (const c of changeovers) {
    const id = await nextChangeoverId(c.scheduledStart, c.line.name, taken => used.has(taken));
    used.add(id);
    ids.push(id);
  }
  // A changeover keeps its dies themselves, each with its name
  const kept = die => ({ tooling: ctx.dies[die]._id, name: die, names: namesFor(die) });
  // Every changeover of a demo plant is of the kind a plant starts with: to the next run
  const starter = (await require('../services/changeoverService').kinds(ctx.users.admin._id)).find(kind => kind.kind === 'between');
  const kind = { item: starter._id, name: starter.name, names: starter.names, inside: false };
  // What the line makes after it: the product of the die it goes to
  const next = (die) => {
    const product = pack.products.find(p => p.dies.includes(die));
    return product
      ? { number: '', products: [{ product: ctx.products[product.name]._id, name: product.name, names: namesFor(product.name), revision: '' }], trial: false }
      : { number: die, products: [], trial: false };
  };
  changeovers.forEach((c, i) => { c.changeoverId = ids[i]; });
  const docs = changeovers.map((c, i) => {
    return {
      changeoverId: ids[i],
      lineId: c.line.line._id,
      fromToolings: [kept(c.from)],
      toToolings: [kept(c.to)],
      kind,
      nextRun: next(c.to),
      status: c.upcoming ? 'scheduled' : 'completed',
      scheduledStart: c.scheduledStart,
      actualStart: c.actualStart,
      actualCompletion: c.actualCompletion,
      scheduledBy: c.scheduledBy,
      startedBy: c.startedBy,
      completedBy: c.completedBy,
      createdAt: addMinutes(c.scheduledStart, -24 * 60)
    };
  });
  const saved = await ChangeoverExecution.insertMany(docs);
  return saved.length;
}

/** People on a shift by role */
const onShift = (users, roleKey, shiftKey) => {
  const all = Object.values(users).filter(u => u.roleKey === roleKey);
  const matching = all.filter(u => u.shift === shiftKey);
  return matching.length ? matching : all;
};

/**
 * One issue with its timeline (respond, fix, notes), as a plain document for insertMany.
 * opts: { line, station, problem, cause, actions, at, shift, fixMedian, respondMedian, extraNotes, recurrences, monitoring, quality }
 */
function makeIssue(ctx, random, now, opts) {
  const { users, rootCauseLabels } = ctx;
  const { line, at, shift } = opts;
  const reporter = random.pick(onShift(users, 'operator', shift));
  const tech = random.pick(onShift(users, 'technician', shift));
  // state forces where a live issue is: 'open' (nobody on it yet) or 'in_progress'
  const NEVER = 365 * 24 * 60;
  let respond = opts.state === 'open' ? NEVER : Math.max(1, random.lognormal(opts.respondMedian, 0.6));
  // A live issue being worked on must have been picked up before now
  if (opts.state === 'in_progress') respond = Math.min(respond, Math.max(1, (now - at) / MINUTE - 2));
  const fix = opts.state === 'in_progress' ? NEVER : Math.max(4, random.lognormal(opts.fixMedian, 0.55));
  const inProgressAt = addMinutes(at, respond);
  const resolvedAt = addMinutes(inProgressAt, fix);

  let status = 'resolved';
  if (inProgressAt > now) status = 'open';
  else if (resolvedAt > now) status = 'in_progress';

  const workNotes = [];
  if (status !== 'open') {
    workNotes.push({ text: 'Status changed to in progress', createdBy: tech._id, createdAt: inProgressAt, isSystemGenerated: true, eventType: 'status_change', messageKey: 'statusChangedTo', params: { to: 'in_progress' } });
    for (const note of opts.extraNotes || []) {
      const noteAt = addMinutes(inProgressAt, Math.min(fix * 0.4, 30));
      if (noteAt < now) workNotes.push({ text: note, createdBy: tech._id, createdAt: noteAt, eventType: 'manual' });
    }
  }
  if (status === 'resolved') {
    workNotes.push({
      text: `Resolved: ${rootCauseLabels.get(opts.cause)}`, createdBy: tech._id, createdAt: resolvedAt, isSystemGenerated: true, eventType: 'resolved',
      messageKey: 'resolved', params: { cause: rootCauseLabels.get(opts.cause), causeKey: opts.cause }
    });
  }

  const doc = {
    description: opts.problem,
    additionalComments: '',
    createdBy: reporter._id,
    createdAt: at,
    status,
    line: line.line._id,
    station: line.stations[opts.station]?._id || null,
    inProgressBy: status !== 'open' ? [tech._id] : [],
    inProgressAt: status !== 'open' ? inProgressAt : undefined,
    resolvedBy: status === 'resolved' ? [tech._id] : [],
    resolvedAt: status === 'resolved' ? resolvedAt : undefined,
    workNotes,
    recurrences: (opts.recurrences || []).filter(r => r.reportedAt < now && (status !== 'resolved' || r.reportedAt < resolvedAt))
  };
  if (status === 'resolved') {
    doc.resolution = { rootCause: opts.cause, actionsTaken: opts.actions, additionalComments: opts.resolutionComment || '' };
  }
  if (opts.monitoring && status === 'resolved') {
    const appliedAt = addMinutes(inProgressAt, Math.max(3, fix * 0.6));
    doc.monitoring = { isMonitoring: false, fixApplied: opts.monitoring.fixApplied, appliedAt, appliedBy: tech._id };
    workNotes.splice(1, 0,
      { text: `Fix applied, monitoring: ${opts.monitoring.fixApplied}`, createdBy: tech._id, createdAt: appliedAt, isSystemGenerated: true, eventType: 'monitoring_started', messageKey: 'monitoringStarted', params: { fix: opts.monitoring.fixApplied } });
    if (opts.monitoring.ineffective) {
      workNotes.splice(2, 0, {
        text: 'Monitoring: problem came back, fix not effective', createdBy: tech._id, createdAt: addMinutes(appliedAt, 3), isSystemGenerated: true, eventType: 'monitoring_ineffective', messageKey: 'cameBack'
      });
    }
  }
  // A quality problem: its hold is a record of its own (models/Hold.js), saved after the issues
  if (opts.quality) {
    doc._id = new (require('mongoose').Types.ObjectId)();
    doc.isQualityRelated = true;
    doc.hold = opts.quality(doc, { tech, at, resolvedAt });
  }
  return doc;
}

/** The shift running at a time (the last one started by then) */
const shiftKeyAt = (calendar, at) => calendar.shifts.filter(s => s.start <= at).pop()?.key || SHIFT_KEYS[0];

/**
 * One quality issue with the quality tech's part, as the app records it: hold info, the
 * hold and its disposition per product, or why no product was held.
 * hold: { line, week, weekday, hour, station, problem, rootCause, actions, respondMinutes,
 *   fixMinutes, notes, cleanPoint, product? (default: what the running die makes), then
 *   either holdTag, holdLocation, holdQuantity, disposition (all of it) or dispositions
 *   ([[status, quantity]], a split), dispositionNotes, dispositionHours? (default 2),
 *   or notOnHold: why nothing was held }
 */
function makeHold(pack, ctx, calendar, random, now, hold) {
  const at = plantTime(calendar, hold.week, hold.weekday, hold.hour, 15);
  const quality = firstUser(ctx.users, 'quality_tech');
  const product = hold.product || pack.products.find(p => p.dies.includes(ctx.dieAt(hold.line, at))).name;
  return makeIssue(ctx, random, now, {
    line: ctx.lines[hold.line], station: hold.station, problem: hold.problem, cause: hold.rootCause,
    actions: hold.actions, at, shift: shiftKeyAt(calendar, at), respondMedian: hold.respondMinutes, fixMedian: hold.fixMinutes,
    extraNotes: [hold.notes], resolutionComment: hold.notes,
    quality: (doc, { resolvedAt }) => {
      const info = {
        holdInfoCompleted: true,
        holdInfoCompletedBy: quality._id,
        holdInfoCompletedAt: addMinutes(at, 25),
        // The die that was in the line: a person picks this on a quality report
        affectedTooling: ctx.dies[ctx.dieAt(hold.line, at)]._id,
        affectedProductNames: [product],
        cleanPointIdentified: 'yes',
        cleanPointDescription: hold.cleanPoint,
        qualityClosure: { closed: true, closedBy: quality._id, closedAt: addMinutes(resolvedAt, 10), closeReason: 'resolved_by_tech' }
      };
      if (hold.notOnHold) return { ...info, productOnHold: 'no', notOnHoldReason: hold.notOnHold };

      const dispositionedAt = addMinutes(resolvedAt, (hold.dispositionHours || 2) * 60);
      const split = hold.dispositions || [[hold.disposition, hold.holdQuantity]];
      const statuses = new Set(split.map(([status]) => status));
      return {
        ...info,
        productOnHold: 'yes',
        holdDetails: {
          holdTagNumber: hold.holdTag, location: hold.holdLocation, estimatedQuantity: hold.holdQuantity,
          holdPlacedBy: quality._id, holdPlacedAt: addMinutes(at, 20)
        },
        // Per product, with the overall status the app derives from it ('mixed' for a split)
        productDispositions: [{
          productName: product,
          dispositions: split.map(([status, quantity]) => ({ status, quantity, dispositionedBy: quality._id, dispositionedAt }))
        }],
        disposition: {
          status: statuses.size > 1 ? 'mixed' : split[0][0], quantityDispositioned: hold.holdQuantity,
          notes: hold.dispositionNotes, dispositionedBy: quality._id, dispositionedAt
        },
        qualityClosure: { ...info.qualityClosure, closedAt: addMinutes(dispositionedAt, 10) }
      };
    }
  });
}

/**
 * More quality holds, so Quality Trends has a trend. Each is placed by the pack and draws
 * from its own stream, so they change nothing else in the plant.
 */
function generateOtherHolds(pack, ctx, calendar, random, now) {
  return (pack.stories?.otherHolds || [])
    .map(hold => makeHold(pack, ctx, calendar, random, now, hold))
    .filter(issue => issue.createdAt <= now);
}

// ==================== STATES LAID OVER THE HISTORY ====================
// A wait for parts inside a fix, a fix marked temporary and a fix that was corrected
// (pack.stories.partsWaits, temporaryFixes and correctedFixes; a live issue's
// waitingForParts). They are added to issues the history already holds. Nothing here
// draws a random number or moves a time, a cause or a count, so the planted stories and
// every number quoted from them stay as they are.

const DAY = 24 * 60 * MINUTE;
const systemNote = (text, by, at, eventType, messageKey, params) => ({
  text, createdBy: by, createdAt: at, isSystemGenerated: true, eventType, messageKey, ...(params && { params })
});
/** The same time of day some days later, moved on past the days the plant doesn't work */
const daysLater = (pack, date, days) => {
  const day = moment.tz(date, getFacilityTimezone()).add(days, 'days');
  while (!pack.workingDays.includes(day.isoWeekday())) day.add(1, 'day');
  return day.toDate();
};
/** Put a note where its time belongs among an issue's notes */
const insertNote = (issue, note) => {
  const index = issue.workNotes.findIndex(n => n.createdAt > note.createdAt);
  issue.workNotes.splice(index === -1 ? issue.workNotes.length : index, 0, note);
};
/**
 * The latest fix on a line, of this problem or with this cause (or both), made at least
 * daysAgo days ago, that passes `fits` (what follows it must have happened by now)
 */
const latestFix = (ctx, issues, now, { line, problem, cause, daysAgo = 0 }, fits = () => true) => issues
  .filter(i => i.status === 'resolved' && String(i.line) === String(ctx.lines[line].line._id)
    && (!problem || i.description === problem) && (!cause || i.resolution.rootCause === cause)
    && i.resolvedAt <= new Date(now - daysAgo * DAY)
    && !i.resolution.temporary && !i.resolution.corrections)
  .sort((x, y) => y.resolvedAt - x.resolvedAt)
  .find(fits);

/**
 * A wait for parts on an issue someone was (or is) working on, as the app records it.
 * from: when the wait starts. It ends part of the way to the fix; on a live issue it is
 * still running.
 */
function addPartsWait(issue, { part, from, now }) {
  if (issue.status === 'open' || issue.partsWait) return;
  const tech = issue.inProgressBy[0];
  const startedAt = from || addMinutes(issue.inProgressAt, Math.min(8, (now - issue.inProgressAt) / MINUTE / 2));
  const wait = { kind: 'parts', ...(part && { note: part }), startedAt, startedBy: tech };
  if (issue.status === 'resolved') {
    const fixMinutes = (issue.resolvedAt - issue.inProgressAt) / MINUTE;
    // Between a third and two thirds of the fix, by the minute it was reported (no random number)
    const share = 0.35 + (Math.floor(issue.createdAt / MINUTE) % 30) / 100;
    wait.endedAt = new Date(Math.min(addMinutes(startedAt, fixMinutes * share), addMinutes(issue.resolvedAt, -1)));
    wait.endedBy = tech;
    if (wait.endedAt - startedAt < MINUTE) return;
  }
  issue.partsWait = { isWaiting: !wait.endedAt, waits: [wait] };
  insertNote(issue, systemNote(part ? `Waiting for parts: ${part}` : 'Waiting for parts', tech, startedAt,
    'waiting_parts', part ? 'waitingForPartsNote' : 'waitingForParts', part && { note: part }));
  if (wait.endedAt) insertNote(issue, systemNote('Parts are here', tech, wait.endedAt, 'parts_arrived', 'partsArrived'));
}

function addStates(pack, ctx, issues, now) {
  const stories = pack.stories || {};
  const { rootCauseLabels } = ctx;
  const worked = issues.filter(i => i.status === 'resolved');

  // Waits for parts: every issue with the night note (the wait starts with it), or
  // every nth fix of a problem and cause
  for (const rule of stories.partsWaits || []) {
    if (rule.nightWait) {
      for (const issue of worked) {
        const note = issue.workNotes.find(n => n.text === pack.nightWaitNote);
        if (note) addPartsWait(issue, { part: rule.part, from: note.createdAt, now });
      }
    } else {
      worked.filter(i => i.description === rule.problem && (!rule.cause || i.resolution.rootCause === rule.cause))
        .filter((issue, n) => n % rule.every === 0)
        .forEach(issue => addPartsWait(issue, { part: rule.part, now }));
    }
  }

  // Temporary fixes: still in place, or made permanent some working days later by the
  // person who made them
  for (const story of stories.temporaryFixes || []) {
    const madePermanent = fix => daysLater(pack, fix.resolvedAt, story.madePermanentAfterDays);
    const issue = latestFix(ctx, issues, now, story, fix => !story.madePermanentAfterDays || madePermanent(fix) < now);
    if (!issue) continue;
    issue.resolution.temporary = { isTemporary: true, needs: story.needs };
    if (story.comment) issue.resolution.additionalComments = story.comment;
    if (story.madePermanentAfterDays) {
      const madePermanentAt = madePermanent(issue);
      const by = issue.resolvedBy[0];
      Object.assign(issue.resolution.temporary, { madePermanentAt, madePermanentBy: by });
      insertNote(issue, systemNote('Temporary fix made permanent', by, madePermanentAt, 'made_permanent', 'madePermanent'));
    }
  }

  // A fix recorded wrong and corrected on the next working day by the person who made
  // it: the first version is kept under the fix, and the note written when it was
  // resolved still names the first cause
  for (const story of stories.correctedFixes || []) {
    const issue = latestFix(ctx, issues, now, story, fix => daysLater(pack, fix.resolvedAt, 1) < now);
    if (!issue) continue;
    const correctedAt = daysLater(pack, issue.resolvedAt, 1);
    const by = issue.resolvedBy[0];
    const [from, to] = [rootCauseLabels.get(story.wasCause), rootCauseLabels.get(issue.resolution.rootCause)];
    issue.resolution.corrections = [{
      rootCause: story.wasCause, actionsTaken: story.wasActions, additionalComments: '',
      correctedBy: by, correctedAt, reason: story.reason
    }];
    const resolvedNote = issue.workNotes.find(n => n.eventType === 'resolved');
    Object.assign(resolvedNote, { text: `Resolved: ${from}`, params: { cause: from, causeKey: story.wasCause } });
    insertNote(issue, systemNote(`Fix corrected: root cause changed from ${from} to ${to}. Why: ${story.reason}`, by, correctedAt,
      'fix_corrected', 'fixCorrectedCause', { fromCause: from, toCause: to, fromKey: story.wasCause, toKey: issue.resolution.rootCause, reason: story.reason }));
  }

  // A problem only one person really fixes ("Who can fix what"): of its fixes on that line,
  // all but every keepEvery-th are theirs, called in from another shift where it happened
  // on one. Only who worked it changes: no time, cause or count moves.
  const oneFixer = stories.oneFixer;
  if (oneFixer) {
    const to = ctx.users[oneFixer.person]._id;
    worked.filter(i => String(i.line) === String(ctx.lines[oneFixer.line].line._id) && i.description === oneFixer.problem)
      .filter((issue, n) => n % oneFixer.keepEvery !== oneFixer.keepEvery - 1)
      .forEach((issue) => {
        const was = String(issue.resolvedBy[0]);
        const swap = id => (String(id) === was ? to : id);
        issue.resolvedBy = issue.resolvedBy.map(swap);
        issue.inProgressBy = issue.inProgressBy.map(swap);
        issue.workNotes.forEach((note) => { note.createdBy = swap(note.createdBy); });
      });
  }
}

function generateIssues(pack, ctx, calendar, random, now) {
  const { lines, users } = ctx;
  const issues = [];
  const problemsByName = new Map(pack.problems.map(p => [p.name, p]));
  const pickCause = p => random.weighted(p.causes.map(c => [c, c[1]]));
  const timing = (shiftKey, fixMinutes) => ({
    respondMedian: pack.shiftFactors[shiftKey].respondMinutes,
    fixMedian: fixMinutes * pack.shiftFactors[shiftKey].fix
  });
  const nightNotes = shiftKey => (shiftKey === SHIFT_KEYS[2] && pack.nightWaitNote && random.chance(0.45) ? [pack.nightWaitNote] : []);
  const repeatOf = at => (random.chance(0.08)
    ? [{ reportedBy: random.pick(onShift(users, 'operator', 'first'))._id, reportedAt: addMinutes(at, random.int(10, 40)), notes: 'Happened again before it was fixed' }]
    : []);
  const stories = pack.stories || {};
  const repeat = stories.repeatProblem;

  // Everyday issues
  for (const shift of calendar.shifts) {
    for (const line of Object.values(lines)) {
      const count = random.poisson(pack.baseIssuesPerShift);
      for (let i = 0; i < count; i++) {
        const candidates = pack.problems.filter(p => p.weight > 0 && p.stations.some(s => line.stations[s]))
          // The repeating problem story places its own issues on its line
          .filter(p => !(repeat && p.name === repeat.problem && line.key === repeat.line));
        const problem = random.weighted(candidates.map(p => [p, p.weight]));
        const station = random.pick(problem.stations.filter(s => line.stations[s]));
        const [cause, , actions] = pickCause(problem);
        const at = new Date(shift.start.getTime() + random.next() * (shift.end - shift.start));
        issues.push(makeIssue(ctx, random, now, {
          line, station, problem: problem.name, cause, actions, at, shift: shift.key,
          ...timing(shift.key, problem.fixMinutes), extraNotes: nightNotes(shift.key), recurrences: repeatOf(at)
        }));
      }
    }
  }

  // Start-up: extra issues in the first hours of the week's first shift (cookie: Monday 8-10)
  const startup = stories.startup;
  const startupShifts = startup ? calendar.shifts.filter(s => s.weekday === (startup.weekday || 1) && s.key === SHIFT_KEYS[0]) : [];
  for (const shift of startupShifts) {
    for (const lineKey of startup.lines) {
      const count = random.poisson(startup.extraIssues);
      for (let i = 0; i < count; i++) {
        const [problem, station, cause, actions] = random.pick(startup.problems);
        const at = plantTime(calendar, shift.week, shift.weekday, startup.hours[0], random.int(0, (startup.hours.length) * 60 - 1));
        issues.push(makeIssue(ctx, random, now, {
          line: lines[lineKey], station, problem, cause, actions, at, shift: shift.key,
          ...timing(shift.key, problemsByName.get(problem).fixMinutes)
        }));
      }
    }
  }

  // Breakdowns on one station while its PM is skipped (cookie: the Line 2 oven)
  const oven = stories.pmBreakdowns;
  for (const [week, count] of Object.entries(oven?.perWeek || {})) {
    const weekShifts = calendar.shifts.filter(s => s.week === Number(week));
    for (let i = 0; i < count; i++) {
      const shift = random.pick(weekShifts);
      if (!shift) continue;
      const [problem, cause, actions] = random.pick(oven.problems);
      const at = new Date(shift.start.getTime() + random.next() * (shift.end - shift.start));
      issues.push(makeIssue(ctx, random, now, {
        line: lines[oven.line], station: oven.station, problem, cause, actions, at, shift: shift.key,
        ...timing(shift.key, problemsByName.get(problem).fixMinutes * 1.5), extraNotes: nightNotes(shift.key)
      }));
    }
  }

  // A quality hold: one issue that put product on hold (cookie: the metal detector reject)
  if (stories.qualityHold) issues.push(makeHold(pack, ctx, calendar, random, now, stories.qualityHold));

  // A problem that keeps coming back because the first fixes treat the wrong cause, until
  // someone finds the real one (cookie: the film break on the Line 3 wrapper)
  const film = repeat;
  const filmShifts = film ? calendar.shifts.filter(s => s.week <= film.untilWeek) : [];
  let fixedOnce = false;
  for (let i = 0; i < filmShifts.length; i += film.everyDays * 3 + random.int(-2, 2)) {
    const shift = filmShifts[i];
    const at = new Date(shift.start.getTime() + random.next() * (shift.end - shift.start));
    const isFinal = shift.week === film.untilWeek && !fixedOnce;
    if (shift.week === film.untilWeek && fixedOnce) break;
    fixedOnce = fixedOnce || isFinal;
    issues.push(makeIssue(ctx, random, now, {
      line: lines[film.line], station: film.station, problem: film.problem,
      cause: isFinal ? film.rightCause : film.wrongCause,
      actions: isFinal ? film.rightActions : film.wrongActions,
      at, shift: shift.key, ...timing(shift.key, isFinal ? film.finalFixMinutes : film.fixMinutes),
      extraNotes: isFinal ? [film.finalNote] : nightNotes(shift.key),
      // The technician who found the real cause writes it with the fix
      resolutionComment: isFinal ? film.finalNote : undefined,
      // It happens again before anyone has fixed it (a repeat after the fix would be dropped)
      recurrences: isFinal ? [] : [{ reportedBy: random.pick(onShift(users, 'operator', shift.key))._id, reportedAt: addMinutes(at, random.int(3, 10)), notes: film.againNote }],
      monitoring: isFinal ? { fixApplied: film.rightFix } : { fixApplied: film.wrongFix, ineffective: random.chance(0.6) }
    }));
  }

  // Trouble right after a changeover on one line (medical: the extruder's tubing size
  // drifts until the new die is up to temperature)
  const after = stories.afterChangeover;
  for (const c of after ? ctx.changeovers.filter(c => c.line.key === after.line && !c.upcoming) : []) {
    if (!random.chance(after.chance)) continue;
    const at = addMinutes(c.actualCompletion, random.int(after.minutes[0], after.minutes[1]));
    const shiftKey = shiftKeyAt(calendar, at);
    issues.push(makeIssue(ctx, random, now, {
      line: lines[after.line], station: after.station, problem: after.problem, cause: after.cause, actions: after.actions,
      at, shift: shiftKey, ...timing(shiftKey, problemsByName.get(after.problem).fixMinutes)
    }));
  }

  // Live issues: reported in the last hour or so, still open or being worked on
  for (const live of stories.liveIssues || []) {
    const at = addMinutes(now, -live.minutesAgo);
    const shiftKey = shiftKeyAt(calendar, at);
    const issue = makeIssue(ctx, random, now, {
      line: lines[live.line], station: live.station, problem: live.problem, at, shift: shiftKey,
      state: live.state, respondMedian: Math.min(live.minutesAgo / 2, 10), fixMedian: 30
    });
    if (live.waitingForParts) addPartsWait(issue, { part: live.waitingForParts, now });
    issues.push(issue);
  }

  // Everything was generated for the whole week; keep what was reported by now
  const history = issues.filter(i => i.createdAt <= now).sort((a, b) => a.createdAt - b.createdAt);
  addStates(pack, ctx, history, now);
  return history;
}

async function createPM(pack, ctx, calendar, random, now) {
  // PM is a kind of check (services/checkService.js): each area's tasks of one frequency
  // are a plan, each task a question, and each time they were done is a check. The draws
  // are made task by task and week by week, as they always were, so no time moves.
  const { users, roles } = ctx;
  const CheckPlan = model('CheckPlan');
  const Check = model('Check');
  const { periodAt } = require('../services/checkService');
  const admin = users.admin._id;
  const techs = Object.values(users).filter(u => u.roleKey === 'technician');
  const named = user => ({ person: user._id, name: user.name });
  let completions = 0;

  for (const area of pack.pmAreas) {
    // One plan for each frequency the area's tasks have, made as its first task is met
    const plans = new Map();
    const done = new Map(); // `${frequency}|${week}` -> the answers given that week
    for (const task of area.tasks) {
      if (!plans.has(task.frequency)) {
        const several = new Set(area.tasks.map(t => t.frequency)).size > 1;
        const since = plantTime(calendar, 0, 1, 8);
        plans.set(task.frequency, await CheckPlan.create({
          name: several ? `${area.name}, ${task.frequency}` : area.name, kind: 'pm', place: { item: null, name: '' },
          roles: [roles.technician._id, roles.supervisor._id],
          fields: area.tasks.filter(t => t.frequency === task.frequency).map((t, order) => ({ key: t.key, name: t.description, names: {}, type: 'pass_fail', required: true, order, help: '', retired: false })),
          when: { every: task.frequency === 'monthly' ? 'month' : 'week', count: 1, whileRunning: false, since },
          addedBy: admin, createdAt: since
        }));
      }
      const everyWeeks = task.frequency === 'monthly' ? 4 : 1;
      for (let week = task.fromWeek || 0; week < pack.weeks; week += everyWeeks) {
        if ((task.skipWeeks || []).includes(week)) continue;
        const doneAt = plantTime(calendar, week, task.doneOn || 2, 9, random.int(0, 300));
        const completedBy = random.pick(techs.filter(t => t.shift === 'first'));
        if (doneAt > now) continue;
        const key = `${task.frequency}|${week}`;
        if (!done.has(key)) done.set(key, []);
        done.get(key).push({ task, doneAt, completedBy });
        completions += 1;
      }
    }
    const checks = [...done.entries()].map(([key, answers]) => {
      const plan = plans.get(key.split('|')[0]);
      const last = answers.reduce((latest, one) => (one.doneAt > latest.doneAt ? one : latest));
      return {
        plan: plan._id, name: plan.name, kind: 'pm', place: plan.place, asked: plan.fields, period: periodAt(plan, last.doneAt) || undefined,
        answers: answers.map(({ task, doneAt, completedBy }) => ({ field: task.key, name: task.description, type: 'pass_fail', value: 'pass', ok: true, source: 'person', by: completedBy._id, at: doneAt })),
        state: 'done', late: false, startedBy: named(last.completedBy), startedAt: addMinutes(last.doneAt, -35), doneBy: named(last.completedBy), doneAt: last.doneAt,
        secondPerson: { needed: false }, result: { judged: answers.length, failed: 0 }, createdAt: last.doneAt, updatedAt: last.doneAt
      };
    });
    if (checks.length) await Check.insertMany(checks);
  }
  return completions;
}

/**
 * 6S audits and safety incidents (both modules are off by default). They use their own
 * random stream, so adding them doesn't change the planted stories.
 */
async function createSafetyAndSixS(pack, ctx, calendar, now) {
  const { users } = ctx;
  const random = createRandom(pack.seed + 1);
  const supervisors = Object.values(users).filter(u => u.roleKey === 'supervisor');
  let audits = 0;

  if (pack.sixS) {
    // A 6S audit is a check of the kind "audit" (services/checkService.js): an area is a
    // plan with a score question under each of the six headings, and each audit is a check
    // with its score. The draws are made in the order they always were.
    const CheckPlan = model('CheckPlan');
    const Check = model('Check');
    const { periodAt } = require('../services/checkService');
    const HEADINGS = { sort: 'Sort', set_in_order: 'Set in order', shine: 'Shine', standardize: 'Standardize', sustain: 'Sustain', safety: 'Safety' };
    const named = user => ({ person: user._id, name: user.name });
    const asked = [
      ...pack.sixS.questions.map(([category, text], order) => ({ key: category, name: text, names: {}, type: 'score', max: 5, required: true, order, help: '', retired: false, group: HEADINGS[category] })),
      { key: 'recommendations', name: 'Recommendations', names: {}, type: 'text', required: false, order: pack.sixS.questions.length, help: '', retired: false }
    ];
    const share = values => Math.round((values.reduce((sum, value) => sum + value, 0) / (values.length * 5)) * 100);
    for (const [i, area] of pack.sixS.areas.entries()) {
      const since = plantTime(calendar, 0, 1, 8);
      const plan = await CheckPlan.create({
        name: area.name, kind: 'audit', place: { item: null, name: '' }, needs: area.description, fields: asked, target: 80,
        when: { every: 'week', count: area.everyWeeks, whileRunning: false, since }, createdAt: since
      });
      const docs = [];
      for (let week = i % area.everyWeeks, n = 0; week < pack.weeks; week += area.everyWeeks, n++) {
        const at = plantTime(calendar, week, 3, 10, random.int(0, 240));
        const responses = pack.sixS.questions.map(([category]) => {
          const score = Math.max(0, Math.min(5, Math.round(area.start + area.trend * n + (random.next() - 0.5) * 1.6)));
          return { category, score };
        });
        const auditedBy = random.pick(supervisors);
        if (at > now) continue;
        const answers = [
          ...responses.map(({ category, score }, order) => ({ field: category, name: asked[order].name, type: 'score', value: score, ok: null, source: 'person', by: auditedBy._id, at })),
          { field: 'recommendations', name: 'Recommendations', type: 'text', value: pack.sixS.recommendations[i % pack.sixS.recommendations.length], ok: null, source: 'person', by: auditedBy._id, at }
        ];
        docs.push({
          plan: plan._id, name: plan.name, kind: 'audit', place: plan.place, needs: area.description, asked, period: periodAt(plan, at) || undefined, answers,
          state: 'done', late: false, startedBy: named(auditedBy), startedAt: at, doneBy: named(auditedBy), doneAt: at, secondPerson: { needed: false },
          result: { judged: 0, failed: 0, score: share(responses.map(r => r.score)), scores: Object.fromEntries(responses.map(r => [HEADINGS[r.category], share([r.score])])) },
          target: 80, createdAt: at, updatedAt: at
        });
      }
      if (docs.length) await Check.insertMany(docs);
      audits += docs.length;
    }
  }

  const manager = firstUser(users, 'plant_manager');
  const technician = firstUser(users, 'technician');
  const incidents = (pack.safetyIncidents || [])
    .map(incident => ({ incident, at: plantTime(calendar, ...incident.when) }))
    .filter(({ at }) => at <= now);
  // A corrective action is an action hung on the incident (models/Action.js), owned by a
  // technician, given by the plant manager; a verified one is done and checked
  const { plantToday } = require('../config/timezone.config');
  const named = user => ({ person: user._id, name: user.name });
  const actionDocs = [];
  const docs = incidents.map(({ incident: s, at }, i) => {
    const _id = new (require('mongoose').Types.ObjectId)();
    const incidentNumber = `SI-${at.getFullYear()}-${String(i + 1).padStart(4, '0')}`;
    const reporter = users[s.reporter];
    const person = s.individual ? users[s.individual] : null;
    const investigated = !['reported', 'under_investigation'].includes(s.status);
    const closed = s.status === 'closed';
    // n days after the incident, but never in the future (capped dates keep their order)
    const days = n => new Date(Math.min(addMinutes(at, n * 24 * 60), addMinutes(now, n - 60)));
    const correctiveActions = (s.actions || []).map(([what, type, status], n) => {
      const done = ['completed', 'verified'].includes(status);
      const due = { date: plantToday(days(9 + n * 7)), occasion: null };
      const action = {
        _id: new (require('mongoose').Types.ObjectId)(), what, owner: named(technician), createdBy: named(manager),
        due, firstDue: due, moves: 0, notes: [], state: done ? 'done' : 'open',
        about: { kind: 'safety', item: _id, name: incidentNumber, line: null },
        ...(done && { doneAt: days(6 + n * 7), doneBy: named(technician) }),
        check: { asked: true, ...(status === 'verified' && { by: named(manager), at: days(8 + n * 7), effectiveness: 'effective' }) },
        createdAt: days(2), updatedAt: days(2)
      };
      actionDocs.push(action);
      return { action: action._id, type };
    });
    return {
      _id,
      incidentNumber,
      reporterName: reporter.name,
      reporterRelationship: s.sameAsReporter ? 'victim' : 'supervisor',
      dateOccurred: at,
      timeOccurred: `${String(s.when[2]).padStart(2, '0')}:00`,
      individualName: person?.name,
      jobTitle: person ? pack.roles.find(r => r.key === person.roleKey).name : undefined,
      injuredPersonSameAsReporter: !!s.sameAsReporter,
      areaDescription: s.area,
      location: s.location,
      incidentTypes: [s.type],
      description: s.description,
      immediateActions: s.immediateActions,
      injuryDetails: s.injury,
      damageDetails: s.damage,
      hazardDetails: s.hazard ? { hazardType: s.hazard } : undefined,
      incidentCauses: s.causes ? { causes: s.causes, exposures: s.exposures || [] } : undefined,
      witnesses: (s.witnesses || []).map(([name, witnessedDirectly]) => ({ name, witnessedDirectly })),
      status: s.status,
      investigation: investigated ? {
        conductedBy: manager._id, dateCompleted: days(2), rootCause: s.rootCause,
        contributingFactors: s.factors || [], findings: s.findings
      } : undefined,
      correctiveActions,
      lessonLearned: s.lesson,
      reviewedBy: investigated ? manager._id : undefined,
      reviewDate: investigated ? days(2) : undefined,
      closedBy: closed ? manager._id : undefined,
      closedDate: closed ? days(21) : undefined,
      createdAt: at, updatedAt: at
    };
  });
  if (docs.length) await model('SafetyIncident').insertMany(docs);
  if (actionDocs.length) await model('Action').insertMany(actionDocs);
  return { audits, incidents: docs.length };
}

/**
 * What each line made, and is making now: a run for each stretch between two changeovers,
 * with the product of the die that was in the line. A changeover ends one run when it starts
 * and starts the next when it is done. Laid over the finished history without a random draw,
 * so no number of the plant moves. Each issue is then stamped with the run that was open on
 * its line when it was reported.
 */
async function saveRuns(pack, ctx, stretches, changeovers) {
  const docs = [];
  for (const l of Object.values(ctx.lines)) {
    const done = changeovers.filter(c => c.line === l && !c.upcoming);
    stretches[l.key].forEach((stretch, i) => {
      const into = done[i - 1];
      const outOf = done[i];
      const product = pack.products.find(p => p.dies.includes(stretch.die));
      docs.push({
        line: l.line._id,
        state: outOf ? RUN_STATE.ENDED : RUN_STATE.OPEN,
        // A die that makes no product of the pack: the run is known by the die's name
        number: product ? '' : stretch.die,
        products: product ? [{ product: ctx.products[product.name]._id, name: product.name, names: namesFor(product.name), revision: '' }] : [],
        toolings: [{ tooling: ctx.dies[stretch.die]._id, name: stretch.die, names: namesFor(stretch.die) }],
        startedAt: stretch.from,
        startedBy: into ? into.completedBy : ctx.users.admin._id,
        endedAt: outOf ? outOf.actualStart : null,
        endedBy: outOf ? outOf.startedBy : null
      });
    });
  }
  const saved = await model('Run').insertMany(docs);
  const runService = require('../services/runService');
  for (const run of saved) await runService.restamp(run);

  // Each changeover that was done notes the run it ended and the run it started
  const notes = [];
  let first = 0;
  for (const l of Object.values(ctx.lines)) {
    const runs = saved.slice(first, first + stretches[l.key].length);
    first += runs.length;
    changeovers.filter(c => c.line === l && !c.upcoming).forEach((c, i) => {
      notes.push({ updateOne: { filter: { changeoverId: c.changeoverId }, update: { $set: { fromRun: runs[i]._id, toRun: runs[i + 1]?._id || null } } } });
    });
  }
  if (notes.length) await model('ChangeoverExecution').bulkWrite(notes);
  return saved.length;
}

/**
 * Calls of the plant's other kinds (services/callKindService.js) over the calendar's last two weeks:
 * waiting for material, quality and help asked for, and what an operator cleared
 * themselves, each closed with no fix, and one quality call still open. Placed by the
 * shift's number, with no random draw, and saved apart from the history: nothing that
 * counts problems or their fixes counts them (isProblem: false), so no number moves.
 */
const OTHER_CALLS = [
  { kind: 'Need help', every: 4, minutes: 10 },
  { kind: 'Waiting for material', every: 5, minutes: 25 },
  { kind: 'Need quality', every: 7, minutes: 15 },
  { kind: 'Cleared it myself', every: 3, minutes: 0 }
];

async function addOtherCalls(ctx, calendar, now) {
  const { stamp, kinds } = require('../services/callKindService');
  const all = await kinds(ctx.users.admin._id);
  const named = name => all.find(kind => kind.name === name);
  const lines = Object.values(ctx.lines);
  // The calendar's last two weeks, each shift by its place in the whole calendar, so the same
  // past is built at any time of the day and a week later with the dates moved
  const lastWeek = Math.max(...calendar.shifts.map(shift => shift.week));
  const docs = [];
  for (const [at, shift] of calendar.shifts.entries()) {
    if (shift.week < lastWeek - 1 || shift.end > now) continue;
    for (const [order, call] of OTHER_CALLS.entries()) {
      const kind = named(call.kind);
      if (!kind || (at + order) % call.every) continue;
      const line = lines[(at + order) % lines.length];
      const createdAt = new Date(shift.start.getTime() + (90 + order * 75 + (at % 4) * 20) * 60000);
      const reporter = onShift(ctx.users, 'operator', shift.key)[0];
      const closer = kind.countedOnly ? reporter : (onShift(ctx.users, 'supervisor', shift.key)[0] || reporter);
      const resolvedAt = new Date(createdAt.getTime() + call.minutes * 60000);
      docs.push({
        ...stamp(kind), description: kind.name, line: line.line._id, createdBy: reporter._id, createdAt, updatedAt: resolvedAt,
        status: 'resolved', resolvedAt, resolvedBy: [closer._id], resolution: { actionsTaken: [], additionalComments: '' }
      });
    }
  }
  // One quality call open now, on the first line
  const quality = named('Need quality');
  const shiftNow = calendar.shifts.filter(shift => shift.start <= now).pop();
  if (quality && shiftNow) {
    const createdAt = new Date(now.getTime() - 12 * 60000);
    docs.push({ ...stamp(quality), description: quality.name, line: lines[0].line._id, createdBy: onShift(ctx.users, 'operator', shiftNow.key)[0]._id, createdAt, updatedAt: createdAt, status: 'open' });
  }
  if (docs.length) await model('Issue').insertMany(docs);
  return docs.length;
}

/**
 * The pack's actions open on the plant now (services/actionService.js): an owner, a day
 * due (some late), on a line or on their own, and one done. Laid over the history: an
 * action counts in nothing the history quotes.
 */
async function addActions(pack, ctx, now) {
  const tz = getFacilityTimezone();
  const day = days => moment.tz(now, tz).add(days, 'days').format('YYYY-MM-DD');
  const person = key => ({ person: ctx.users[key]._id, name: ctx.users[key].name });
  const docs = (pack.stories?.actions || []).map((one) => {
    const line = one.line && ctx.lines[one.line].line;
    const due = { date: day(one.doneDaysAgo !== undefined ? -one.doneDaysAgo : one.due) };
    const createdAt = new Date(now.getTime() - ((one.doneDaysAgo || 0) + 6) * 86400000);
    return {
      what: one.what, owner: person(one.owner), due, firstDue: due, createdBy: person('manager'), createdAt, updatedAt: createdAt,
      about: line ? { kind: 'line', item: line._id, name: line.name, line: line._id } : { kind: null },
      ...(one.doneDaysAgo !== undefined && { state: 'done', doneAt: new Date(now.getTime() - one.doneDaysAgo * 86400000), doneBy: person(one.owner) })
    };
  });
  if (docs.length) await model('Action').insertMany(docs);
  return docs.length;
}

/**
 * The checklist every changeover asks for as it starts, in the pack's words: each step a
 * pass or fail with its minutes and what it waits for. It asks nothing of the changeovers
 * in the history; a visitor's changeover is worked from it.
 */
async function addChangeoverChecklist(pack, ctx) {
  const list = pack.changeoverChecklist;
  if (!list) return null;
  return require('../services/checkService').savePlan(null, {
    name: list.name, kind: 'changeover', when: { event: 'changeover' },
    fields: list.steps.map(step => ({ ...step, type: 'pass_fail', required: true }))
  }, { id: ctx.users.admin._id });
}

// The plant's trades: its technicians take them in turn
const DEMO_TRADES = ['Mechanical', 'Electrical'];

/**
 * Trades, who is on call, and the handover. The technicians take the trades in turn; one
 * of each trade is on call this week and another next week; the shift that just ended
 * handed over a note for the plant, a line and a trade. None of it is counted in the history.
 */
async function addTradesAndHandover(pack, ctx, now) {
  const User = model('User');
  const trades = {};
  for (const [order, name] of DEMO_TRADES.entries()) trades[name] = await model('Trade').create({ name, names: namesFor(name), order });
  // A pack can say each technician's trade (stories.trades: { personKey: trade }); otherwise
  // they take the trades in turn
  const technicians = Object.entries(ctx.users).filter(([, u]) => u.roleKey === 'technician');
  const tradeOf = new Map(technicians.map(([key, tech], at) => [tech, pack.stories?.trades?.[key] || DEMO_TRADES[at % DEMO_TRADES.length]]));
  const ofTrade = name => [...tradeOf.keys()].filter(tech => tradeOf.get(tech) === name);
  for (const [tech, name] of tradeOf) await User.updateOne({ _id: tech._id }, { $set: { trades: [trades[name]._id] } });

  const { startOfPlantWeek, lastFinishedShift } = require('../config/timezone.config');
  const weeks = [now, new Date(now.getTime() + 7 * 86400000)].map(date => startOfPlantWeek(date).format('YYYY-MM-DD'));
  for (const name of DEMO_TRADES) {
    const people = ofTrade(name);
    for (const [at, week] of weeks.entries()) {
      const person = people[at % people.length];
      if (person) await model('OnCall').create({ trade: trades[name]._id, week, person: { person: person._id, name: person.name }, setBy: ctx.users.manager._id });
    }
  }

  // The notes are the last finished shift's by the plant's own shifts: the one the Shift
  // Report opens on (the history's calendar has no weekend day shifts; the plant's shifts may)
  const said = pack.stories?.handover;
  const last = lastFinishedShift(now);
  if (!said || !last) return;
  const { key, name, date } = last;
  const supervisor = onShift(ctx.users, 'supervisor', key)[0];
  const technician = ofTrade(said.trade?.trade).find(tech => tech.shift === key) || ofTrade(said.trade?.trade)[0] || supervisor;
  const handover = require('../services/handoverService');
  const at = { date, shift: key, shiftName: name };
  if (said.plant) await handover.write({ ...at, about: { kind: 'plant' }, note: said.plant }, { id: supervisor._id });
  if (said.line) await handover.write({ ...at, about: { kind: 'line', item: String(ctx.lines[said.line.line].line._id) }, note: said.line.note }, { id: supervisor._id });
  if (said.trade && trades[said.trade.trade]) await handover.write({ ...at, about: { kind: 'trade', item: String(trades[said.trade.trade]._id) }, note: said.trade.note }, { id: technician._id });
  // Written as that shift ended, not as the plant was built (it read "1:30 PM" for the night)
  const ended = moment.tz(date, getFacilityTimezone()).add(Math.round(SHIFTS[key].end * 60), 'minutes');
  const notes = await model('ShiftHandover').find({ shiftDate: date, shiftKey: key }).select('_id').lean();
  for (const [order, note] of notes.entries()) {
    const writtenAt = ended.clone().subtract(20 - order * 4, 'minutes').toDate();
    await model('ShiftHandover').collection.updateOne({ _id: note._id }, { $set: { createdAt: writtenAt, updatedAt: writtenAt } });
  }
}

/**
 * A product being introduced, on one line, with a trial run of it planned next there
 * (services/runService.js). It ran nowhere in the history, so nothing that counts issues
 * moves; a line that already has a run planned keeps it.
 */
async function addTrialRun(pack, ctx) {
  const said = pack.stories?.introducing;
  if (!said) return null;
  const { STAGE_KIND, RUN_STATE } = require('../constants/statusEnums');
  const line = ctx.lines[said.line].line;
  const introducing = (await require('../services/whatRuns').stages(ctx.users.admin._id)).find(stage => stage.kind === STAGE_KIND.INTRODUCING);
  const product = await model('Product').create({
    productName: said.product, names: namesFor(said.product), associatedLines: [line._id], stage: introducing._id, addedBy: ctx.users.admin._id
  });
  if (await model('Run').exists({ line: line._id, state: RUN_STATE.NEXT })) return null;
  return require('../services/runService').planNext({ lineId: line._id, number: said.number, productIds: [String(product._id)], trial: true, userId: ctx.users.manager._id });
}

/**
 * What the plant did with what the app showed it, laid over the history (none of it is an
 * issue, so nothing the history quotes moves):
 * - pmTaken: a suggested PM task taken up some days ago, on each line named, into a PM check
 *   of its own (services/pmSuggestionService.js keeps how often the cause came back before)
 * - placedHolds: holds placed with no issue (a supplier's material, stock, a customer's
 *   complaint), some still waiting for a decision, the rest dispositioned
 * - targets: the plant's targets for its numbers (services/numberService.js)
 */
async function addFollowThrough(pack, ctx, now) {
  const stories = pack.stories || {};
  const person = key => ctx.users[key];

  const taken = stories.pmTaken;
  if (taken) {
    const at = new Date(now.getTime() - taken.daysAgo * DAY);
    const plan = await model('CheckPlan').create({
      name: taken.check, kind: 'pm', place: { item: null, name: '' },
      roles: [ctx.roles.technician._id, ctx.roles.supervisor._id],
      fields: taken.lines.map((line, order) => ({ key: `${slug(taken.cause)}_${line.toLowerCase()}`, name: `${ctx.lines[line].line.name}: ${taken.task}`, names: {}, type: 'pass_fail', required: true, order, help: '', retired: false })),
      when: { every: 'week', count: 1, whileRunning: false, since: at },
      addedBy: person(taken.by)._id, createdAt: at, updatedAt: at
    });
    const WINDOW_DAYS = await require('../services/ruleService').get('pmSuggestionDays');
    for (const line of taken.lines) {
      const timesBefore = await model('Issue').countDocuments({
        line: ctx.lines[line].line._id, status: 'resolved', trial: { $ne: true }, 'resolution.rootCause': taken.cause,
        createdAt: { $gte: new Date(at.getTime() - WINDOW_DAYS * DAY), $lt: at }
      });
      await model('PMSuggestion').create({ line: ctx.lines[line].line._id, rootCause: taken.cause, status: 'added', by: person(taken.by)._id, at, plan: plan._id, timesBefore });
    }
  }

  const holds = [];
  for (const one of stories.placedHolds || []) {
    const placedAt = new Date(now.getTime() - one.hoursAgo * 3600000);
    const by = person('quality')._id;
    const where = { where: one.where, lot: one.lot || '', amount: one.amount };
    const hold = {
      issue: null, line: one.line ? ctx.lines[one.line].line._id : null, source: one.source, title: one.title,
      affectedProductNames: [one.product], productOnHold: 'yes', cleanPointIdentified: 'not_applicable',
      quantity: { amount: one.amount, unit: one.unit }, places: [where],
      holdDetails: { holdTagNumber: one.tag, location: one.where, estimatedQuantity: `${one.amount} ${one.unit}`, holdPlacedBy: by, holdPlacedAt: placedAt },
      holdInfoCompleted: true, holdInfoCompletedBy: by, holdInfoCompletedAt: placedAt,
      createdAt: placedAt, updatedAt: placedAt
    };
    if (one.dispositions) {
      const dispositionedAt = new Date(placedAt.getTime() + one.dispositionHours * 3600000);
      const statuses = new Set(one.dispositions.map(([status]) => status));
      Object.assign(hold, {
        productDispositions: [{ productName: one.product, dispositions: one.dispositions.map(([status, quantity]) => ({ status, quantity, dispositionedBy: by, dispositionedAt })) }],
        disposition: { status: statuses.size > 1 ? 'mixed' : one.dispositions[0][0], quantityDispositioned: `${one.amount} ${one.unit}`, notes: one.notes, dispositionedBy: by, dispositionedAt },
        qualityClosure: { closed: true, closedBy: by, closedAt: dispositionedAt, closeReason: 'other' },
        updatedAt: dispositionedAt
      });
    }
    holds.push(hold);
  }
  // Each keeps the day it was placed (the model's own timestamps would say now)
  if (holds.length) await model('Hold').insertMany(holds, { timestamps: false });

  if (stories.targets) await require('../services/numberService').setTargets(stories.targets, ctx.users.admin._id);
  return holds.length;
}

/**
 * Problem solving, kaizen and document control (switched on for the plant's engineers and
 * quality people), laid over the history: a record of each is written with the time it
 * happened, none is an issue, and nothing draws, so no number the history quotes moves.
 * - problemSolving: records with their calls, holds, steps, cause and what was changed,
 *   and actions hung on them (services/problemCaseService.js reads them)
 * - kaizens: ideas at each stage, the one done with what it saved
 * - documents: written in the app (no file to store), with their versions, the roles that
 *   must read them and who has (services/documentReadService.js)
 */
async function addImprovement(pack, ctx, now) {
  const stories = pack.stories || {};
  const who = key => ({ person: ctx.users[key]._id, name: ctx.users[key].name });
  const ago = days => new Date(now.getTime() - days * DAY);
  const lineId = key => ctx.lines[key].line._id;
  const counts = { cases: 0, kaizens: 0, documents: 0 };

  const kinds = await require('../services/listService').byKey('problem_solving_kinds');
  const ProblemCase = model('ProblemCase');
  const Issue = model('Issue');
  const actions = [];
  for (const story of stories.problemSolving || []) {
    const kind = kinds.get(story.kind);
    const problem = story.problem ? await model('Problem').findOne({ problemName: story.problem }).select('_id').lean() : null;
    const record = new ProblemCase({
      kind: story.kind, title: story.title, source: story.source || 'floor', from: story.from || '',
      problem: problem?._id || null, line: story.line ? lineId(story.line) : null,
      owner: who(story.owner), team: (story.team || []).map(who), createdBy: who(story.owner)
    });
    let opened;
    let stepsDone = {};
    if (story.story === 'repeat') {
      // The pack's repeat problem (the cookie plant's film break, the medical plant's leak
      // test): opened once it had come back for weeks, its cause the final fix, closed a
      // week on; every report of it before is one of its calls
      const calls = await Issue.find({ line: lineId(story.line), description: story.problem }).sort({ createdAt: 1 }).select('createdAt resolvedAt resolution.rootCause').lean();
      const found = calls.find(call => call.resolution?.rootCause === pack.stories.repeatProblem.rightCause);
      if (!found) continue;
      opened = new Date(found.resolvedAt.getTime() - story.openedDaysBefore * DAY);
      const closedAt = new Date(Math.min(found.resolvedAt.getTime() + 7 * DAY, now.getTime() - DAY));
      record.calls = calls.map(call => call._id);
      record.cause = { says: story.causeSays, rootCause: pack.stories.repeatProblem.rightCause };
      stepsDone = { contain: new Date(opened.getTime() + 2 * 3600000), cause: found.resolvedAt, close: closedAt };
      Object.assign(record, { state: 'closed', closed: { by: who(story.owner), at: closedAt, confirmedBy: who(story.confirmedBy), note: story.closeNote } });
    } else {
      opened = ago(story.daysAgo);
      if (story.cause) {
        record.calls = (await Issue.find({
          line: { $in: story.lines.map(lineId) }, 'resolution.rootCause': story.cause, trial: { $ne: true },
          createdAt: { $gte: ago(story.daysAgo + story.callDays) }
        }).select('_id').lean()).map(call => call._id);
      }
      if (story.containment) record.containment = { kind: null, item: null, says: story.containment };
      record.cause = { says: story.causeSays, rootCause: story.cause || '' };
      stepsDone = Object.fromEntries(Object.entries(story.steps || {}).map(([step, days]) => [step, new Date(opened.getTime() + days * DAY)]));
      if (story.waitingOn) record.waitingOn = { what: story.waitingOn, since: ago(story.waitingDays) };
    }
    // A hold placed with no issue (placedHolds) that contains it, found by its title
    if (story.hold) {
      const hold = await model('Hold').findOne({ title: new RegExp(story.hold) }).select('_id').lean();
      if (hold) Object.assign(record, { holds: [hold._id], containment: { kind: 'hold', item: hold._id, says: story.holdSays || 'The cases still in our warehouse are on hold' } });
    }
    if (story.changedCheck) {
      const plan = await model('CheckPlan').findOne({ name: stories.pmTaken?.check }).select('_id').lean();
      if (plan) record.changed.push({ kind: 'check', item: plan._id, says: story.changedCheck });
    }
    if (story.changedOther) record.changed.push({ kind: 'other', item: null, says: story.changedOther });
    const days = kind?.extra?.days || {};
    for (const step of ProblemCase.STEPS) {
      record.steps[step] = { due: days[step] ? new Date(opened.getTime() + days[step] * DAY) : null, ...(stepsDone[step] && { doneAt: stepsDone[step] }) };
    }
    const said = { contain: 'Contained', cause: 'Cause found', close: 'Closed' };
    record.history = [{ at: opened, by: who(story.owner), says: 'Opened' },
      ...Object.entries(stepsDone).map(([step, at]) => ({ at, by: who(step === 'close' && story.confirmedBy ? story.confirmedBy : story.owner), says: said[step] }))];
    record.createdAt = opened;
    record.updatedAt = stepsDone.close || now;
    await record.save({ timestamps: false });
    counts.cases += 1;
    for (const one of story.actions || []) {
      const due = { date: moment.tz(now, getFacilityTimezone()).add(one.due, 'days').format('YYYY-MM-DD') };
      actions.push({ what: one.what, owner: who(one.owner), due, firstDue: due, createdBy: who(story.owner), createdAt: opened, updatedAt: opened,
        about: { kind: 'problem_solving', item: record._id, name: record.title } });
    }
  }

  const Kaizen = model('Kaizen');
  for (const idea of stories.kaizens || []) {
    const at = new Date(now.getTime() - idea.weeksAgo * 7 * DAY - 2 * DAY);
    const voters = (idea.votes || []).map((key, n) => ({ user: ctx.users[key]._id, voteType: n % 3 === 2 ? 'love' : 'like', votedAt: new Date(at.getTime() + (n + 1) * 3600000) }));
    const votes = { like: voters.filter(v => v.voteType === 'like').length, love: voters.filter(v => v.voteType === 'love').length, dislike: 0 };
    const approved = ['approved', 'in_progress', 'completed'].includes(idea.status);
    const doc = new Kaizen({
      title: idea.title, description: idea.description, impactArea: idea.area, expectedOutcome: idea.outcome, priorityLevel: idea.priority || 'medium',
      votes, voters, submittedBy: ctx.users[idea.by]._id, status: idea.status,
      ...(approved && { approvedBy: ctx.users.manager._id, approvedAt: new Date(at.getTime() + 2 * DAY) }),
      createdAt: at, updatedAt: at
    });
    if (idea.status === 'in_progress' || idea.status === 'completed') {
      const started = new Date(at.getTime() + 3 * DAY);
      const done = idea.status === 'completed' ? new Date(at.getTime() + 8 * DAY) : null;
      const due = { date: moment.tz(done || now, getFacilityTimezone()).add(done ? 0 : idea.due, 'days').format('YYYY-MM-DD') };
      const owner = who(idea.owner || idea.by);
      const action = { _id: new (require('mongoose').Types.ObjectId)(), what: idea.title, owner, due, firstDue: due, createdBy: who('manager'), createdAt: started, updatedAt: done || started,
        about: { kind: 'kaizen', item: doc._id, name: idea.title }, ...(done && { state: 'done', doneAt: done, doneBy: owner }) };
      actions.push(action);
      doc.action = action._id;
      if (done) doc.saved = { ...idea.saved, by: ctx.users.manager._id, at: new Date(done.getTime() + DAY) };
    }
    doc.totalScore = votes.like + votes.love * 2;
    await doc.save({ timestamps: false });
    counts.kaizens += 1;
  }
  if (actions.length) await model('Action').insertMany(actions);

  const AssetDocument = model('AssetDocument');
  const roleId = key => ctx.roles[key]._id;
  for (const said of stories.documents || []) {
    const steps = said.fromChecklist
      ? pack.changeoverChecklist.steps.map(step => [step.name, `About ${step.minutes} minutes.${step.after ? ` After: ${step.after.map(uid => pack.changeoverChecklist.steps.find(one => one.uid === uid).name.toLowerCase()).join(', ')}.` : ''}`])
      : said.steps;
    let previous = null;
    for (let version = 1; version <= (said.versions || 1); version += 1) {
      const latest = version === (said.versions || 1);
      const at = ago(latest ? 30 : 120);
      const doc = new AssetDocument({
        contentType: 'authored', title: said.title, description: said.description, category: said.category,
        overview: said.overview, steps: (latest ? steps : steps.slice(0, -1)).map(([title, description], order) => ({ title, description, order })),
        lineIds: (said.lines || []).map(lineId), isPublished: true, uploadedBy: ctx.users.manager._id, scope: 'asset', assets: [],
        version, parentDocument: previous ? (previous.parentDocument || previous._id) : null, isLatestVersion: latest,
        mustRead: said.mustRead.map(roleId), reviewDate: new Date(now.getTime() + said.reviewInDays * DAY),
        createdAt: at, updatedAt: at
      });
      await doc.save({ timestamps: false });
      previous = doc;
      if (latest) {
        await model('DocumentRead').insertMany(said.readBy.map((key, n) => ({ document: doc._id, person: ctx.users[key]._id, name: ctx.users[key].name, at: new Date(at.getTime() + (n + 1) * DAY) })));
        counts.documents += 1;
      }
    }
  }
  return counts;
}

async function setCurrentState(ctx, currentDie) {
  for (const l of Object.values(ctx.lines)) {
    const die = currentDie[l.key];
    // The die that is running now sits in its line in the tree
    await treeService.installTooling(await model('Tooling').findById(ctx.dies[die]._id), l.line._id, ctx.users.admin._id);
  }
}

// ==================== ENTRY ====================

/**
 * Build a plant from a pack into the connected (empty) database.
 * @param {Object} pack
 * @param {{ now?: Date, password: string, log?: Function }} options
 */
async function buildPlant(pack, { now = new Date(), password, log = () => {} }) {
  if (!password) throw new Error('A password for the demo users is required');
  // Changeovers, issues, PM and the other quality holds each draw from their own stream
  // (6S and safety use pack.seed + 1), so a change to one doesn't reshuffle the others
  const random = {
    changeovers: createRandom(pack.seed),
    issues: createRandom(pack.seed + 2),
    pm: createRandom(pack.seed + 3),
    holds: createRandom(pack.seed + 4)
  };
  const calendar = buildCalendar(pack, now);

  log('Plant');
  const { roles, users, crews } = await createSetup(pack, { password, log });
  const plant = await createPlant(pack, { users, log });
  const { sheets } = await createRecipes(pack, { users, ...plant, log });
  await createLists(pack, { users, log });

  log('History');
  const rootCauseLabels = new Map(pack.rootCauses.map(r => [r.key, r.label]));
  const ctx = { roles, users, ...plant, sheets, rootCauseLabels };
  const { changeovers, dieAt, currentDie, stretches } = simulateChangeovers(pack, ctx, calendar, random.changeovers, now);
  ctx.dieAt = dieAt;
  ctx.changeovers = changeovers;
  const changeoverCount = await saveChangeovers(pack, changeovers, ctx);

  const issues = [
    ...generateIssues(pack, ctx, calendar, random.issues, now),
    ...generateOtherHolds(pack, ctx, calendar, random.holds, now)
  ].sort((a, b) => a.createdAt - b.createdAt);
  // Each quality issue's hold comes off it and is saved as its own record (with the app's
  // own save, so its products are kept by id as the app keeps them)
  const holds = issues.filter(issue => issue.hold).map((issue) => {
    const hold = { ...issue.hold, issue: issue._id, line: issue.line, source: 'issue', createdAt: issue.createdAt };
    delete issue.hold;
    return hold;
  });
  await model('Issue').insertMany(issues);
  const otherCalls = await addOtherCalls(ctx, calendar, now);
  await addActions(pack, ctx, now);
  await addChangeoverChecklist(pack, ctx);
  await addTradesAndHandover(pack, ctx, now);
  if (holds.length) await model('Hold').create(holds);
  // Problem and product ids from the names, as the app stores them
  await require('../services/issueRefs').backfillIssueRefs();
  await require('../services/issueRefs').backfillIssueShifts();
  // Each issue's crew, by the shift just stamped on it (insertMany skips both stamps)
  for (const [key, crew] of Object.entries(crews)) {
    await model('Issue').updateMany({ shiftKey: key }, { $set: { crew: { item: crew._id, name: crew.name } } });
  }

  const runCount = await saveRuns(pack, ctx, stretches, changeovers);

  const completions = await createPM(pack, ctx, calendar, random.pm, now);
  const sixSAndSafety = await createSafetyAndSixS(pack, ctx, calendar, now);
  await setCurrentState(ctx, currentDie);
  await addTrialRun(pack, ctx);
  await addFollowThrough(pack, ctx, now);
  await addImprovement(pack, ctx, now);
  log(`  ${issues.length} issues and ${otherCalls} calls of other kinds, ${changeoverCount} changeovers, ${runCount} runs, ${completions} PM completions`);
  log(`  ${sixSAndSafety.audits} 6S audits, ${sixSAndSafety.incidents} safety incidents (modules off until an admin switches them on)`);

  return {
    issues: issues.length,
    changeovers: changeoverCount,
    pmCompletions: completions,
    logins: Object.values(users).map(u => ({ name: u.name, email: u.email, role: u.roleKey }))
  };
}

module.exports = { buildPlant, buildCalendar, emailDomain };
