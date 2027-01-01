// services/setupSheetService.js
// Settings as one system. The one place that reads and writes a line's
// settings:
//   - a kind of line holds the settings (AssetType.settings, fields of fieldService) and says
//     what a setup sheet is for: the line alone, or with the tooling in it, the product on
//     it, or both (AssetType.sheetBy);
//   - a setup sheet is the standard for one such combination (models/SetupSheet.js);
//   - which sheet a line is on now follows from the tooling in it and the product of its
//     open run;
//   - a value changed at the line is a deviation beside the standard, until it is set back,
//     its run ends, or it is made the standard;
//   - every change is in the sheet's history (models/SheetChange.js).

const AssetType = require('../models/AssetType');
const Line = require('../models/Line');
const Tooling = require('../models/Tooling');
const Product = require('../models/Product');
const Run = require('../models/Run');
const SetupSheet = require('../models/SetupSheet');
const SheetChange = require('../models/SheetChange');
const { ASSET_ROLE, RUN_STATE } = require('../constants/statusEnums');
const { APIError } = require('../utils/APIError');
const { fieldsFrom, answersFrom, asked, inWords } = require('./fieldService');
const { installedInLine } = require('./whatRuns');

// What a setting may ask: a value someone sets on a line
const SETTING_TYPES = ['number', 'reading', 'choice', 'yes_no', 'text'];
const MAX_REASON = 300;

const same = (a, b) => String(a || '') === String(b || '');
const reasonFrom = (reason, needed) => {
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (needed && !text) throw APIError.validation('Say why in a few words');
  if (text.length > MAX_REASON) throw APIError.validation(`The reason has up to ${MAX_REASON} characters`);
  return text;
};

// ---------- The kinds of line and their settings ----------

/** Each kind of line with its settings, what its sheets are for, and how many lines are of it */
async function kinds() {
  const types = await AssetType.find({ role: ASSET_ROLE.LINE }).sort({ name: 1 }).lean();
  const counts = new Map((await Line.aggregate([
    { $match: { deletedAt: null, assetType: { $in: types.map(type => type._id) } } },
    { $group: { _id: '$assetType', count: { $sum: 1 } } }
  ])).map(row => [String(row._id), row.count]));
  return types.map(type => ({
    _id: type._id,
    name: type.name,
    sheetBy: { tooling: type.sheetBy?.tooling === true, product: type.sheetBy?.product === true },
    settings: type.settings || [],
    lines: counts.get(String(type._id)) || 0
  }));
}

/**
 * Save a kind of line's settings and what its sheets are for.
 * @param {string} typeId
 * @param {object} sent - { settings?: [...], sheetBy?: { tooling, product } }; a part left out stays
 */
async function saveKind(typeId, sent, userId) {
  const type = await AssetType.findById(typeId);
  if (!type || type.role !== ASSET_ROLE.LINE) throw APIError.notFound('That kind of line was not found');
  if (sent.settings !== undefined) {
    type.settings = fieldsFrom(sent.settings, type.toObject().settings || [], { types: SETTING_TYPES });
  }
  if (sent.sheetBy !== undefined) {
    type.sheetBy = { tooling: sent.sheetBy?.tooling === true, product: sent.sheetBy?.product === true };
  }
  type.lastModifiedBy = userId;
  await type.save();
  return (await kinds()).find(kind => same(kind._id, type._id));
}

// ---------- Which sheet ----------

async function lineAndKind(lineId) {
  const line = await Line.findById(lineId).select('name names assetType switchedOffAt').lean();
  if (!line) throw APIError.lineNotFound('Line not found');
  const kind = await AssetType.findById(line.assetType).select('name settings sheetBy').lean();
  return { line, kind: { name: kind?.name, settings: kind?.settings || [], sheetBy: { tooling: kind?.sheetBy?.tooling === true, product: kind?.sheetBy?.product === true } } };
}

/** What the line is on now: the first tooling in it and the first product of its open run */
async function nowOn(lineId) {
  const [toolings, run] = await Promise.all([
    installedInLine(lineId),
    Run.findOne({ line: lineId, state: RUN_STATE.OPEN }).select('products number').lean()
  ]);
  const product = run?.products?.[0];
  return {
    tooling: toolings?.[0] ? { _id: toolings[0]._id, name: toolings[0].name, names: toolings[0].names } : null,
    product: product ? { _id: product.product, name: product.name, names: product.names } : null,
    run: run?._id || null
  };
}

/** The tooling and the product a sheet is for, by the kind and by what was asked (default: now) */
async function whatFor(lineId, kind, asked_ = {}) {
  const now = await nowOn(lineId);
  const named = async (Model, id, nameField) => {
    const found = await Model.findById(id).select(`${nameField} names`).lean();
    if (!found) throw APIError.validation('What the sheet is for was not found');
    return { _id: found._id, name: found[nameField], names: found.names };
  };
  const pick = async (by, key, Model, nameField) => {
    if (!by) return null;
    if (asked_[key] === undefined) return now[key];
    return asked_[key] ? named(Model, asked_[key], nameField) : null;
  };
  const tooling = await pick(kind.sheetBy.tooling, 'tooling', Tooling, 'name');
  const product = await pick(kind.sheetBy.product, 'product', Product, 'productName');
  // The sheet the line is on now is the only one a value is changed on at the line
  const isNow = same(tooling?._id, kind.sheetBy.tooling ? now.tooling?._id : null) && same(product?._id, kind.sheetBy.product ? now.product?._id : null);
  return { tooling, product, isNow, run: now.run };
}

const sheetOf = (lineId, forWhat) => SetupSheet.findOne({ line: lineId, tooling: forWhat.tooling?._id || null, product: forWhat.product?._id || null });

async function sheetToWrite(lineId, forWhat, userId) {
  const sheet = await sheetOf(lineId, forWhat);
  return sheet || new SetupSheet({ line: lineId, tooling: forWhat.tooling?._id || null, product: forWhat.product?._id || null, createdBy: userId });
}

/** The deviations that still stand: one made on a run stands while that run is open */
async function standing(deviations = []) {
  const runs = [...new Set(deviations.filter(one => one.run).map(one => String(one.run)))];
  const open = new Set((await Run.find({ _id: { $in: runs }, state: RUN_STATE.OPEN }).select('_id').lean()).map(run => String(run._id)));
  return deviations.filter(one => !one.run || open.has(String(one.run)));
}

// ---------- Reading ----------

/**
 * A line's settings: what the sheet is for, and each setting with its standard and what is
 * set now.
 * @param {string} lineId
 * @param {object} [which] - { tooling, product } ids to open another of the line's sheets (default: what it is on now)
 */
async function read(lineId, which = {}) {
  const { line, kind } = await lineAndKind(lineId);
  const forWhat = await whatFor(lineId, kind, which);
  const sheet = await sheetOf(lineId, forWhat).populate('answers.by', 'name').populate('deviations.by', 'name').lean();
  const standard = new Map((sheet?.answers || []).map(answer => [answer.field, answer]));
  const changed = new Map((await standing(sheet?.deviations)).map(one => [one.field, one]));
  // Every other sheet of a line of this kind: this line's to open, any of them to copy from
  const alike = await Line.find({ assetType: line.assetType }).select('_id name names').lean();
  const others = await SetupSheet.find({ line: { $in: alike.map(one => one._id) }, ...(sheet && { _id: { $ne: sheet._id } }) })
    .populate('tooling', 'name names').populate('product', 'productName names').select('line tooling product answers').lean();
  const lineOf = new Map(alike.map(one => [String(one._id), one]));
  return {
    line: { _id: line._id, name: line.name, names: line.names },
    kind: { name: kind.name, sheetBy: kind.sheetBy },
    for: { tooling: forWhat.tooling, product: forWhat.product, isNow: forWhat.isNow },
    sheetId: sheet?._id || null,
    settings: asked(kind.settings).map((field) => {
      const answer = standard.get(field.key) || null;
      const deviation = forWhat.isNow ? changed.get(field.key) || null : null;
      return {
        ...field,
        standard: answer,
        deviation,
        // What is set at the line now, in words; null where nothing is said
        now: deviation ? inWords(deviation) : answer ? inWords(answer) : null
      };
    }),
    // The other sheets of lines of this kind: this line's own can be opened, any can be copied from
    others: others.map(one => ({
      _id: one._id,
      line: { _id: one.line, name: lineOf.get(String(one.line))?.name, names: lineOf.get(String(one.line))?.names },
      ownLine: same(one.line, lineId),
      tooling: one.tooling ? { _id: one.tooling._id, name: one.tooling.name, names: one.tooling.names } : null,
      product: one.product ? { _id: one.product._id, name: one.product.productName, names: one.product.names } : null,
      values: one.answers.length
    }))
  };
}

// ---------- Writing ----------

/** A reading outside its setting's limits is refused: the limits are what the plant allows */
function refuseOutsideLimits(answers) {
  const out = answers.find(answer => answer.ok === false);
  if (!out) return;
  const range = [out.min !== undefined && `at least ${out.min}`, out.max !== undefined && `at most ${out.max}`].filter(Boolean).join(' and ');
  throw APIError.validation(`${out.name}: ${inWords(out)} is outside its limits (${range})`);
}

const words = answer => (answer ? inWords(answer) : null);

/** The history records for what differs between two lists of answers */
function changesBetween(sheet, was, now, { what, reason, by, run = null }) {
  const before = new Map(was.map(answer => [answer.field, answer]));
  const after = new Map(now.map(answer => [answer.field, answer]));
  const changes = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const [old, next] = [before.get(key), after.get(key)];
    if (words(old) === words(next)) continue;
    changes.push({ sheet: sheet._id, line: sheet.line, what, field: key, name: (next || old).name, unit: (next || old).unit, from: words(old), to: words(next), reason, run, by });
  }
  return changes;
}

/**
 * Change the standard of a sheet.
 * @param {string} lineId
 * @param {object} sent - { tooling?, product?, answers: { [key]: value }, reason }
 */
async function setStandard(lineId, sent, userId) {
  const { kind } = await lineAndKind(lineId);
  const forWhat = await whatFor(lineId, kind, { tooling: sent.tooling, product: sent.product });
  const sheet = await sheetToWrite(lineId, forWhat, userId);
  const was = sheet.toObject().answers || [];
  // A sheet is filled a value at a time, so one that is needed can still be empty
  const answers = await answersFrom(kind.settings, sent.answers, { was, by: userId, partial: true });
  refuseOutsideLimits(answers.filter(answer => !was.includes(answer)));
  const changes = changesBetween(sheet, was, answers, { what: 'standard', reason: reasonFrom(sent.reason, was.length > 0), by: userId });
  if (!changes.length) return read(lineId, { tooling: forWhat.tooling?._id || null, product: forWhat.product?._id || null });
  sheet.answers = answers;
  // A value changed at the line that the new standard now says is no longer a deviation
  const said = new Map(answers.map(answer => [answer.field, words(answer)]));
  sheet.deviations = sheet.deviations.filter(one => said.get(one.field) !== words(one));
  sheet.lastModifiedBy = userId;
  await sheet.save();
  await SheetChange.insertMany(changes);
  return read(lineId, { tooling: forWhat.tooling?._id || null, product: forWhat.product?._id || null });
}

/** The sheet the line is on now, one of its settings, and what stands on it */
async function atTheLine(lineId, fieldKey, userId) {
  const { kind } = await lineAndKind(lineId);
  const field = asked(kind.settings).find(one => one.key === fieldKey);
  if (!field) throw APIError.validation('That is not one of this line\'s settings');
  const forWhat = await whatFor(lineId, kind);
  const sheet = await sheetToWrite(lineId, forWhat, userId);
  sheet.deviations = await standing(sheet.toObject().deviations);
  return { field, forWhat, sheet };
}

/**
 * Change a value at the line: a deviation from the standard, on the sheet the line is on now.
 * @param {string} lineId
 * @param {object} sent - { field, value, reason }
 */
async function deviate(lineId, sent, userId) {
  const { field, forWhat, sheet } = await atTheLine(lineId, sent.field, userId);
  const reason = reasonFrom(sent.reason, true);
  const [answer] = await answersFrom([field], { [field.key]: sent.value }, { by: userId });
  if (!answer) throw APIError.validation(`${field.name}: say what it is set to`);
  refuseOutsideLimits([answer]);
  const standard = sheet.answers.find(one => one.field === field.key);
  const before = sheet.deviations.find(one => one.field === field.key);
  sheet.deviations = sheet.deviations.filter(one => one.field !== field.key);
  // Set to what the standard says: no deviation is left
  const back = standard && words(standard) === words(answer);
  if (!back) sheet.deviations.push({ ...answer, standard: standard ? standard.value : null, reason, run: forWhat.run });
  if (back && !before) return read(lineId);
  sheet.lastModifiedBy = userId;
  await sheet.save();
  await SheetChange.create({
    sheet: sheet._id, line: sheet.line, what: back ? 'set_back' : 'deviation', field: field.key, name: field.name, unit: field.unit,
    from: words(before || standard), to: words(answer), reason, run: forWhat.run, by: userId
  });
  return read(lineId);
}

/** Set a value changed at the line back to the standard */
async function setBack(lineId, fieldKey, userId) {
  const { field, forWhat, sheet } = await atTheLine(lineId, fieldKey, userId);
  const before = sheet.deviations.find(one => one.field === field.key);
  if (!before) throw APIError.conflict('That setting is at its standard', { reason: 'NOT_CHANGED' });
  sheet.deviations = sheet.deviations.filter(one => one.field !== field.key);
  sheet.lastModifiedBy = userId;
  await sheet.save();
  const standard = sheet.answers.find(one => one.field === field.key);
  await SheetChange.create({
    sheet: sheet._id, line: sheet.line, what: 'set_back', field: field.key, name: field.name, unit: field.unit,
    from: words(before), to: words(standard), run: forWhat.run, by: userId
  });
  return read(lineId);
}

/** Make a value changed at the line the standard */
async function makeStandard(lineId, fieldKey, userId) {
  const { field, forWhat, sheet } = await atTheLine(lineId, fieldKey, userId);
  const deviation = sheet.toObject().deviations.find(one => one.field === field.key);
  if (!deviation) throw APIError.conflict('That setting is at its standard', { reason: 'NOT_CHANGED' });
  const { standard: _was, reason, run: _run, ...answer } = deviation;
  const old = sheet.answers.find(one => one.field === field.key);
  sheet.answers = [...sheet.toObject().answers.filter(one => one.field !== field.key), { ...answer, by: userId, at: new Date() }];
  sheet.deviations = sheet.deviations.filter(one => one.field !== field.key);
  sheet.lastModifiedBy = userId;
  await sheet.save();
  await SheetChange.create({
    sheet: sheet._id, line: sheet.line, what: 'made_standard', field: field.key, name: field.name, unit: field.unit,
    from: words(old), to: words(answer), reason, run: forWhat.run, by: userId
  });
  return read(lineId);
}

/**
 * Copy another sheet's standard into one of this line's sheets. Both lines must be of the
 * same kind: the values answer that kind's settings. What the other sheet does not say stays.
 * @param {string} lineId
 * @param {object} sent - { from: sheet id, tooling?, product? }
 */
async function copy(lineId, sent, userId) {
  const { line, kind } = await lineAndKind(lineId);
  const source = await SetupSheet.findById(sent.from).lean();
  if (!source) throw APIError.notFound('The sheet to copy from was not found');
  const from = await Line.findById(source.line).select('assetType').lean();
  if (!same(from?.assetType, line.assetType)) throw APIError.validation('The two lines are of different kinds, so their settings differ');
  const forWhat = await whatFor(lineId, kind, { tooling: sent.tooling, product: sent.product });
  const sheet = await sheetToWrite(lineId, forWhat, userId);
  if (same(sheet._id, source._id)) throw APIError.validation('That is the same sheet');
  const today = new Set(asked(kind.settings).map(field => field.key));
  const was = sheet.toObject().answers || [];
  const coming = source.answers.filter(answer => today.has(answer.field)).map(answer => ({ ...answer, by: userId, at: new Date() }));
  const kept = was.filter(answer => !coming.some(one => one.field === answer.field));
  const changes = changesBetween(sheet, was, [...kept, ...coming], { what: 'copied', reason: '', by: userId });
  sheet.answers = [...kept, ...coming];
  sheet.lastModifiedBy = userId;
  await sheet.save();
  if (changes.length) await SheetChange.insertMany(changes);
  return read(lineId, { tooling: forWhat.tooling?._id || null, product: forWhat.product?._id || null });
}

// ---------- History and look-ups ----------

/** A sheet's history, newest first */
const history = (sheetId, limit = 100) => SheetChange.find({ sheet: sheetId }).sort({ at: -1, _id: -1 }).limit(limit).populate('by', 'name').lean();

/** The changes to the settings of some lines in a span of time, newest first (the timeline) */
const changesOn = (lineIds, { from, to, limit = 200 } = {}) => SheetChange.find({
  line: { $in: lineIds },
  ...((from || to) && { at: { ...(from && { $gte: from }), ...(to && { $lte: to }) } })
}).sort({ at: -1, _id: -1 }).limit(limit).populate('by', 'name').populate('line', 'name names').lean();

/** Whether each of these lines has settings (its kind has any), as a Set of line ids */
async function linesWithSettings(lines) {
  const withSettings = new Set((await AssetType.find({ role: ASSET_ROLE.LINE, 'settings.0': { $exists: true } }).select('settings').lean())
    .filter(type => asked(type.settings).length).map(type => String(type._id)));
  return new Set(lines.filter(line => withSettings.has(String(line.kind?._id || line.assetType?._id || line.assetType))).map(line => String(line._id)));
}

// ---------- In words, for Merlin and the Claude connector ----------

const whatForSaid = (tooling, product) => [tooling && `tooling ${tooling.name}`, product && `product ${product.name || product.productName}`].filter(Boolean).join(', ') || 'the line alone';

/**
 * A line's settings as they stand now, in words.
 * @param {string} lineId
 * @param {object} [filter] - name and group (part of a setting's name or heading), withHistory, limit
 */
async function said(lineId, { name, group, withHistory = false, limit = 50 } = {}) {
  const sheet = await read(lineId);
  const has = (text, part) => !part || String(text || '').toLowerCase().includes(String(part).toLowerCase());
  const settings = sheet.settings.filter(setting => has(setting.name, name) && has(setting.group, group)).slice(0, limit);
  const recent = withHistory && sheet.sheetId
    ? await SheetChange.find({ sheet: sheet.sheetId, field: { $in: settings.map(setting => setting.key) } }).sort({ at: -1, _id: -1 }).limit(100).populate('by', 'name').lean()
    : [];
  return {
    line: sheet.line.name,
    kindOfLine: sheet.kind.name,
    sheetFor: whatForSaid(sheet.for.tooling, sheet.for.product),
    count: settings.length,
    groups: [...new Set(sheet.settings.map(setting => setting.group).filter(Boolean))],
    parameters: settings.map(setting => ({
      name: setting.name,
      ...(setting.group && { group: setting.group }),
      // What is set at the line now, and the standard where the two differ
      value: setting.now,
      standard: setting.standard ? inWords(setting.standard) : null,
      ...(setting.deviation && { changedAtTheLine: { by: setting.deviation.by?.name, at: setting.deviation.at, reason: setting.deviation.reason } }),
      ...(setting.unit && { unit: setting.unit }),
      ...(setting.min !== undefined && { min: setting.min }),
      ...(setting.max !== undefined && { max: setting.max }),
      ...(withHistory && { recentChanges: recent.filter(change => change.field === setting.key).slice(0, 5).map(change => ({ what: change.what, from: change.from, to: change.to, by: change.by?.name, at: change.at, reason: change.reason || undefined })) })
    }))
  };
}

/** Setup sheets in words: their standards, by line and what each is for */
async function sheetsSaid({ lineIds, toolingIds, limit = 10 } = {}) {
  const sheets = await SetupSheet.find({ ...(lineIds && { line: { $in: lineIds } }), ...(toolingIds && { tooling: { $in: toolingIds } }) })
    .populate('line', 'name').populate('tooling', 'name').populate('product', 'productName').sort({ updatedAt: -1 }).limit(limit).lean();
  return sheets.map(sheet => ({
    line: sheet.line?.name,
    sheetFor: whatForSaid(sheet.tooling, sheet.product),
    parameterCount: sheet.answers.length,
    parameters: sheet.answers.map(answer => ({ name: answer.name, value: inWords(answer), ...(answer.min !== undefined && { min: answer.min }), ...(answer.max !== undefined && { max: answer.max }) })),
    changedAtTheLine: sheet.deviations.map(one => ({ name: one.name, value: inWords(one), reason: one.reason })),
    updatedAt: sheet.updatedAt
  }));
}

module.exports = { said, sheetsSaid, SETTING_TYPES, kinds, saveKind, read, setStandard, deviate, setBack, makeStandard, copy, history, changesOn, linesWithSettings, nowOn };
