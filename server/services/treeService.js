// services/treeService.js
// The plant's tree: what the routes for lines and for the tree share. A line is a node of the
// tree (models/Line.js): it has a kind (a type of role "line"), a key of its own and the node
// it sits under (an area, or the plant). Here: adding and removing a line, moving a node,
// retiring one and bringing it back, and bringing nodes in from a spreadsheet's rows.

const Asset = require('../models/Asset');
const AssetType = require('../models/AssetType');
const AwayStatus = require('../models/AwayStatus');
const Line = require('../models/Line');
const Tooling = require('../models/Tooling');
const Issue = require('../models/Issue');
const { ASSET_ROLE, ISSUE_STATUS } = require('../constants/statusEnums');
const { APIError } = require('../utils/APIError');
const { generateUniqueAssetKey } = require('../utils/assetCrudHelpers');
const { updateDescendantPaths } = require('../models/shared/assetSchemaUtils');
const { seedAssetTypes } = require('../seeds/assetTypes');
const { logger } = require('../utils/errorHandler');

// ---------- Types ----------

/**
 * A plant has its tree's types from the start: the ones the app comes with are written the
 * first time one is needed. A plant changes and adds to them afterwards.
 */
async function ensureTypes(userId) {
  if (await AssetType.countDocuments({})) return;
  await seedAssetTypes(userId);
}

/** The kind a new line gets when none is picked: the first kind of line the plant has */
async function defaultLineType(userId) {
  await ensureTypes(userId);
  return AssetType.findOne({ role: ASSET_ROLE.LINE }).sort({ createdAt: 1, _id: 1 });
}

/**
 * Whether a type may sit under a parent's type. A type lists what goes under it; a list with
 * nothing in it allows anything. A plant's own kind of line (or area, station, tooling) goes
 * wherever the list names a type of the same role, so a new kind needs no list changed.
 * @param {object} parentType - with allowedChildTypes
 * @param {object} childType - with key and role
 * @param {object[]} types - every type (key and role), to read the roles of the listed keys
 */
function typeGoesUnder(parentType, childType, types) {
  const allowed = parentType.allowedChildTypes || [];
  if (allowed.length === 0 || allowed.includes(childType.key)) return true;
  if (childType.role === ASSET_ROLE.OTHER) return false;
  return types.some(type => allowed.includes(type.key) && type.role === childType.role);
}

/** Refuses a type under a parent node that does not take it */
async function refuseIfNotAllowedUnder(parentId, childType) {
  if (!parentId) return; // the top of the tree takes anything
  const parent = await Asset.findById(parentId).populate('assetType');
  if (!parent) throw APIError.notFound('Parent asset not found');
  if (!parent.assetType) throw APIError.badRequest('Parent asset has no type assigned');
  const types = await AssetType.find({}).select('key role').lean();
  if (!typeGoesUnder(parent.assetType, childType, types)) {
    throw APIError.badRequest(
      `Asset type '${childType.key}' is not allowed under '${parent.assetType.name}' (${parent.assetType.key}). Allowed types: ${parent.assetType.allowedChildTypes.join(', ')}`
    );
  }
}

// ---------- Lines ----------

/**
 * The places a line can sit under: the plant's areas and the plant itself, each with the
 * names above it ("StaySolved Cookie Co. > Bakery"), in the tree's order.
 */
async function placesForLines() {
  const places = await Asset.find({ role: { $in: [ASSET_ROLE.PLANT, ASSET_ROLE.AREA] } }).inUse()
    .select('name names role ancestors path').sort('path').lean();
  const nameOf = new Map(places.map(place => [String(place._id), place.name]));
  const missing = [...new Set(places.flatMap(place => place.ancestors.map(String)))].filter(id => !nameOf.has(id));
  if (missing.length) {
    (await Asset.find({ _id: { $in: missing } }).select('name').lean()).forEach(node => nameOf.set(String(node._id), node.name));
  }
  return places.map(({ _id, name, names, role, ancestors }) => ({
    _id,
    name,
    names,
    role,
    path: [...ancestors.map(id => nameOf.get(String(id))).filter(Boolean), name].join(' > ')
  }));
}

/**
 * For lines read with their `ancestors`: a function that gives a line its area, the nearest
 * area above it in the tree ({ _id, name, names, order }), or null.
 */
async function areaFinder(lines) {
  const above = [...new Set(lines.flatMap(line => (line.ancestors || []).map(String)))];
  const areas = above.length
    ? await Asset.find({ _id: { $in: above }, role: ASSET_ROLE.AREA }).select('name names order').lean()
    : [];
  const byId = new Map(areas.map(area => [String(area._id), area]));
  return line => [...(line.ancestors || [])].reverse().map(id => byId.get(String(id))).find(Boolean) || null;
}

/** Where a new line goes when nobody says: under the plant, when the tree has exactly one */
async function defaultPlace() {
  const plants = await Asset.find({ role: ASSET_ROLE.PLANT }).inUse().select('_id').limit(2).lean();
  return plants.length === 1 ? plants[0]._id : null;
}

/** A kind of line by its id, or the refusal */
async function lineType(typeId) {
  const type = await AssetType.findOne({ _id: typeId, role: ASSET_ROLE.LINE });
  if (!type) throw APIError.validation('That is not a kind of line');
  return type;
}

/**
 * Add a line to the tree.
 * @param {object} line
 * @param {string} line.name
 * @param {object} [line.names] - its name in other languages
 * @param {string} [line.typeId] - its kind: a type of role "line" (default: the plant's first)
 * @param {string|null} [line.parentId] - the node it sits under (an area, or the plant);
 *   null: the top of the tree; left out: under the plant, when the tree has one
 * @param {string} [line.description]
 * @param {string} [line.notes]
 * @param {number} [line.order] - its place in the plant's order
 * @param {string} line.userId - who adds it
 */
async function createLine({ name, names, typeId, parentId, description, notes, order, userId }) {
  const type = typeId ? await lineType(typeId) : await defaultLineType(userId);
  if (!type) throw APIError.validation('This plant has no kind of line to give it');
  const under = parentId === undefined ? await defaultPlace() : parentId;
  if (under && !(await Asset.exists({ _id: under }))) throw APIError.validation('The place it sits under was not found');
  await refuseIfNotAllowedUnder(under, type);

  const line = new Line({
    name,
    key: await generateUniqueAssetKey('line', name),
    assetType: type._id,
    parents: under ? [under] : [],
    description,
    notes,
    ...(order !== undefined && { order }),
    createdBy: userId
  });
  line.setNames(names);
  await line.save();
  return line;
}

/**
 * Take a line out of the tree, with everything under it (its stations). Nothing is erased:
 * the records stay, marked as removed. A line that anything was reported on is not removed
 * (the route refuses): it is retired, so its history keeps its name.
 */
async function removeLine(line, userId) {
  await takeOutToolingsUnder(line, userId);
  await line.softDelete(userId);
  await Asset.updateMany(
    { ancestors: line._id, deletedAt: null },
    { deletedAt: new Date(), deletedBy: userId, lastModifiedBy: userId }
  );
}

/**
 * Refuses to delete a line that is still set up: one that toolings fit or products run on
 * (the node itself, or a line under it). They are taken off it first.
 */
async function refuseDeleteIfSetUp(node) {
  const Product = require('../models/Product');
  const under = await Asset.find({ ancestors: node._id, role: ASSET_ROLE.LINE }).select('_id name').lean();
  for (const line of [...(node.role === ASSET_ROLE.LINE ? [node] : []), ...under]) {
    const [toolings, products] = await Promise.all([
      Tooling.countDocuments({ associatedLines: line._id }),
      Product.countDocuments({ associatedLines: line._id })
    ]);
    if (toolings || products) {
      throw APIError.lineOperationBlocked(line.name, 'delete', 'has active associations',
        [...(toolings ? [`${toolings} tooling items`] : []), ...(products ? [`${products} products`] : [])]);
    }
  }
}

/**
 * Refuses to delete a node that the plant's history names: a line anything was reported on
 * (the node itself, or one under it), a station an issue names, or a tooling an issue or a
 * quality hold names. It is retired instead.
 */
async function refuseDeleteIfReported(node) {
  const under = await Asset.find({ ancestors: node._id }).select('_id role name').lean();
  const all = [node, ...under];
  const ids = all.map(n => n._id);
  const lineIds = all.filter(n => n.role === ASSET_ROLE.LINE).map(n => n._id);
  const naming = wanted => ({ $or: [{ line: { $in: wanted.lines } }, { station: { $in: wanted.all } }, { 'belongsTo.item': { $in: wanted.all } }] });
  const used = await Issue.findOne(naming({ lines: lineIds, all: ids })).select('line station belongsTo.item').lean();
  if (!used) {
    // A hold names its tooling, and a hold with no issue its line
    const Hold = require('../models/Hold');
    const held = await Hold.findOne({ $or: [{ affectedTooling: { $in: ids } }, { line: { $in: lineIds } }] }).select('affectedTooling line').lean();
    if (!held) return;
    const name = all.find(n => [held.affectedTooling, held.line].some(id => String(id) === String(n._id)))?.name;
    throw new APIError({ status: 409, code: 'LINE_HAS_HISTORY', message: `A quality hold names '${name}', so it can't be deleted: the history needs its name. Retire it instead.`, details: { count: 1, name } });
  }
  // (an issue names a thing by being reported at it, or by a person saying it belongs to it)
  const namedIds = [used.station, used.belongsTo?.item, used.line].filter(Boolean).map(String);
  const named = namedIds.map(id => all.find(n => String(n._id) === id)).find(Boolean);
  const count = await Issue.countDocuments(naming({ lines: named.role === ASSET_ROLE.LINE ? [named._id] : [], all: [named._id] }));
  throw new APIError({
    status: 409,
    code: 'LINE_HAS_HISTORY',
    message: `${count} issue${count === 1 ? ' was' : 's were'} reported on '${named.name}', so it can't be deleted: the history needs its name. Retire it instead.`,
    details: { count, name: named.name }
  });
}

// ---------- Tooling ----------

/** The kind a new tooling gets when none is picked: the first kind of tooling the plant has */
async function defaultToolingType(userId) {
  await ensureTypes(userId);
  return AssetType.findOne({ role: ASSET_ROLE.TOOLING }).sort({ createdAt: 1, _id: 1 });
}

/**
 * Add a tooling to the tree. It starts out of any line (on the rack, or wherever the plant
 * says): putting it in a line is installTooling.
 * @param {object} tooling
 * @param {string} tooling.name
 * @param {object} [tooling.names]
 * @param {string[]} [tooling.lineIds] - the lines it fits
 * @param {string} [tooling.typeId] - its kind: a type of role "tooling" (default: the plant's first)
 * @param {string} [tooling.classification]
 * @param {string|null} [tooling.stageId] - one of the plant's stages (none: released)
 * @param {string} tooling.userId
 */
async function createTooling({ name, names, lineIds = [], typeId, classification, stageId = null, userId }) {
  const type = typeId ? await AssetType.findOne({ _id: typeId, role: ASSET_ROLE.TOOLING }) : await defaultToolingType(userId);
  if (!type) throw APIError.validation(typeId ? 'That is not a kind of tooling' : 'This plant has no kind of tooling to give it');
  const tooling = new Tooling({
    name,
    key: await generateUniqueAssetKey('tooling', name),
    assetType: type._id,
    parents: [],
    associatedLines: lineIds,
    stage: stageId,
    createdBy: userId,
    ...(classification && { classification, classifiedBy: userId, classifiedAt: new Date() })
  });
  tooling.setNames(names);
  await tooling.save();
  return tooling;
}

/**
 * Put a tooling in a line. It sits right under the line in the tree from then on, and is no
 * longer "out". A line it was not said to fit is added to the lines it fits.
 */
async function installTooling(tooling, lineId, userId) {
  const line = await Line.findById(lineId).select('name switchedOffAt');
  if (!line) throw APIError.validation('That line was not found');
  if (line.switchedOffAt) throw APIError.conflict(`'${line.name}' is retired: nothing is put in it.`, { reason: 'LINE_RETIRED' });
  if (tooling.switchedOffAt) throw APIError.conflict(`'${tooling.name}' is retired. Bring it back first.`, { reason: 'TOOLING_RETIRED' });
  // moveNode says what the move means for a tooling (toolingMoved)
  await moveNode(tooling, lineId, userId);
  return tooling;
}

/**
 * Take a tooling out of its line, or say where a thing that is out of its place is now.
 * @param {object} node - a tooling, or any asset that can leave its place
 * @param {object} where
 * @param {string|null} [where.statusId] - one of the plant's statuses (models/AwayStatus.js)
 * @param {string} [where.note]
 * @param {Date|string|null} [where.dueBack] - the date it is due back
 * @param {string} userId
 */
async function setAway(node, { statusId = null, note = '', dueBack = null }, userId) {
  if (statusId && !(await AwayStatus.exists({ _id: statusId }))) throw APIError.validation('That status was not found');
  node.away = {
    status: statusId || null,
    note: note || '',
    dueBack: dueBack ? new Date(dueBack) : null,
    // Out since the first time it was said to be out
    since: node.away?.since || new Date(),
    by: userId
  };
  node.lastModifiedBy = userId;
  // A tooling is out of its line by leaving it: it goes to the top of the tree
  const installed = node.role === ASSET_ROLE.TOOLING && node.parents?.[0] && await Line.exists({ _id: node.parents[0] });
  if (!installed || (await moveNode(node, null, userId)) === undefined) await node.save();
  return node;
}

const NOT_AWAY = { status: null, note: '', dueBack: null, since: null, by: null };

/** A thing that was out is back where it belongs (for a tooling in a line, see installTooling) */
async function clearAway(node, userId) {
  node.away = { ...NOT_AWAY };
  node.lastModifiedBy = userId;
  await node.save();
  return node;
}

/**
 * The toolings in a node (a line, an area, a crib) come out of it: they go to the top of the
 * tree. For a place that is removed or retired: its toolings are neither.
 */
async function takeOutToolingsUnder(node, userId) {
  const toolings = await Tooling.find({ ancestors: node._id });
  // To the top of the tree, wherever under the node each sat (moveNode marks one that
  // leaves a line as out from now; one kept in a crib or on a rack was out already)
  for (const tooling of toolings) await moveNode(tooling, null, userId);
  return toolings.length;
}

/** The plant's statuses for a thing that is out; the three it starts with are written the first time */
async function awayStatuses(userId) {
  if (!(await AwayStatus.countDocuments({}).setOptions({ includeDeleted: true }))) {
    await AwayStatus.insertMany(AwayStatus.STARTERS.map((starter, order) => ({ ...starter, order, addedBy: userId })));
  }
  return AwayStatus.find({}).select('name names order').sort({ order: 1, name: 1 }).lean();
}

// ---------- Moving ----------

/**
 * What a move means for a tooling (the caller saves it). Into a line: it is installed, so it
 * fits that line and is no longer out. Out of a line: it is out from now, with nothing said
 * yet about where (setAway says it).
 */
async function toolingMoved(tooling, fromId, toId) {
  const [into, outOf] = await Promise.all([toId && Line.exists({ _id: toId }), fromId && Line.exists({ _id: fromId })]);
  if (into) {
    if (!tooling.associatedLines.some(id => String(id) === String(toId))) tooling.associatedLines.push(toId);
    tooling.away = { ...NOT_AWAY };
  } else if (outOf && !tooling.away?.since) {
    tooling.away = { ...NOT_AWAY, since: new Date() };
  }
}

/** Refuses a node under itself, under something beneath it, or under a type that does not take it */
async function refuseBadMove(node, newParentId) {
  if (!newParentId) return;
  if (String(newParentId) === String(node._id)) throw APIError.badRequest('An asset cannot be its own parent');
  const under = await node.getDescendants();
  if (under.some(d => String(d._id) === String(newParentId))) {
    throw APIError.badRequest('Cannot move an asset into one of its own descendants');
  }
  const type = node.assetType?.key ? node.assetType : await AssetType.findById(node.assetType);
  if (type) await refuseIfNotAllowedUnder(newParentId, type);
}

/**
 * Put a node under another node (or at the top), with everything under it.
 * @param {object} node - an Asset document
 * @param {string|null} newParentId
 * @param {string} userId
 * @returns {Promise<string|null>} the id of the node it sat under before; undefined when it did not move
 */
async function moveNode(node, newParentId, userId) {
  const before = node.parents?.[0]?.toString() || null;
  if (String(newParentId || null) === String(before)) return undefined;
  await refuseBadMove(node, newParentId);

  // The first parent is where it sits; any others are links and stay
  node.parents = newParentId ? [newParentId, ...(node.parents?.slice(1) || [])] : [...(node.parents?.slice(1) || [])];
  node.lastModifiedBy = userId;
  if (node.role === ASSET_ROLE.TOOLING) await toolingMoved(node, before, newParentId);
  await node.save();
  await updateDescendantPaths(node);
  // The run that is open on a line keeps the toolings that are in it: it copies them again
  if (node.role === ASSET_ROLE.TOOLING) {
    const runService = require('./runService');
    for (const lineId of [before, newParentId].filter(Boolean)) await runService.toolingsChanged(lineId);
  }
  return before;
}

// ---------- Retiring ----------

const NOT_CLOSED = [ISSUE_STATUS.OPEN, ISSUE_STATUS.IN_PROGRESS, ISSUE_STATUS.LONG_TERM_ACTION];

/**
 * Retire a node, or bring it back. A retired node stays in the tree and in every record that
 * names it, and leaves the board and the lists people pick from. What is under it goes with
 * it and comes back with it (what was retired on its own before stays retired).
 * Refused: a line with an issue that is not closed, a node under a retired node (bring that
 * one back), and a tooling while it is in a line.
 * @returns {Promise<object>} the node as it is now
 */
async function setRetired(node, retired, userId) {
  if (retired === Boolean(node.switchedOffAt)) return node;
  if (retired && node.role === ASSET_ROLE.TOOLING && node.parents?.[0] && await Line.exists({ _id: node.parents[0] })) {
    throw APIError.conflict(`'${node.name}' is in a line. Take it out first, then retire it.`, { reason: 'RETIRE_INSTALLED' });
  }

  if (retired) {
    // The toolings in it come out: a line is retired, its dies are not
    if (node.role !== ASSET_ROLE.TOOLING) await takeOutToolingsUnder(node, userId);
    const under = await Asset.find({ ancestors: node._id }).inUse().select('_id role name').lean();
    const lines = [node, ...under].filter(n => n.role === ASSET_ROLE.LINE);
    const open = lines.length ? await Issue.findOne({ line: { $in: lines.map(l => l._id) }, status: { $in: NOT_CLOSED } }).select('line').lean() : null;
    if (open) {
      const name = lines.find(l => String(l._id) === String(open.line)).name;
      throw APIError.conflict(`"${name}" has an issue that is not closed. Close it first, then retire.`, { reason: 'RETIRE_HAS_OPEN_ISSUES', line: name });
    }
    const at = new Date();
    await Asset.updateMany(
      { _id: { $in: [node._id, ...under.map(n => n._id)] } },
      { switchedOffAt: at, switchedOffBy: userId, lastModifiedBy: userId }
    );
  } else {
    const above = node.parents?.[0] && await Asset.findById(node.parents[0]).select('name switchedOffAt').lean();
    if (above?.switchedOffAt) {
      throw APIError.conflict(`It sits under "${above.name}", which is retired. Bring that back.`, { reason: 'BRING_BACK_ABOVE_FIRST', above: above.name });
    }
    // What went with it has its moment; what was retired on its own before has another
    await Asset.updateMany(
      { $or: [{ _id: node._id }, { ancestors: node._id, switchedOffAt: node.switchedOffAt }] },
      { switchedOffAt: null, switchedOffBy: null, lastModifiedBy: userId }
    );
  }
  logger.info(retired ? 'Tree node retired' : 'Tree node brought back', { userId, nodeId: node._id, key: node.key });
  return Asset.findById(node._id);
}

// ---------- From a spreadsheet ----------

const same = text => String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
const KEY_PREFIX = { [ASSET_ROLE.LINE]: 'line', [ASSET_ROLE.AREA]: 'area', [ASSET_ROLE.PLANT]: 'plant', [ASSET_ROLE.STATION]: 'station', [ASSET_ROLE.TOOLING]: 'tooling' };

/**
 * Bring nodes into the tree from a file's rows, in the file's order: a place comes before
 * what sits under it. Nothing is added twice: a row whose node is there already (the same
 * name under the same node) answers "same", so a file can be brought in again.
 * @param {{ line: number, name: string, type: string, under?: string, key?: string, order?: string, description?: string }[]} rows
 *   `type` is a type's name or key; `under` a node's key, its name, or the end of its path of
 *   names ("Bakery > Oven 1") where a name alone is not enough
 * @param {object} options
 * @param {boolean} options.save - false: only say what would happen
 * @param {string} options.userId
 * @returns {Promise<{ rows: { line, name, action: 'add'|'same'|'refused', reason?: string, values?: object }[], add: number, same: number, refused: number, added: number }>}
 */
async function importRows(rows, { save, userId }) {
  await ensureTypes(userId);
  const types = await AssetType.find({}).lean();
  const typeById = new Map(types.map(type => [String(type._id), type]));
  const typeNamed = text => types.find(type => same(type.key) === same(text)) || types.find(type => same(type.name) === same(text));

  // Every node there is, and each one this file adds: what a row's "under" is looked up in
  const known = (await Asset.find({}).select('name key parents assetType role switchedOffAt').lean())
    .map(node => ({ id: String(node._id), name: node.name, key: node.key, parent: node.parents?.[0] ? String(node.parents[0]) : null, role: node.role, type: typeById.get(String(node.assetType)), retired: Boolean(node.switchedOffAt) }));
  const byId = new Map(known.map(node => [node.id, node]));
  const pathOf = (node) => {
    const names = [];
    for (let at = node, guard = 0; at && guard < 50; at = byId.get(at.parent), guard += 1) names.unshift(same(at.name));
    return names;
  };
  const nodesCalled = (text) => {
    const byKey = known.filter(node => same(node.key) === same(text));
    if (byKey.length === 1) return byKey;
    const wanted = text.split('>').map(same).filter(Boolean);
    return known.filter((node) => {
      const names = pathOf(node);
      return wanted.length > 0 && wanted.length <= names.length && wanted.every((name, i) => names[names.length - wanted.length + i] === name);
    });
  };

  const result = [];
  let added = 0;
  let made = 0;
  const refuse = (row, reason, values = {}) => result.push({ line: row.line, name: row.name || '', action: 'refused', reason, values });

  for (const row of rows) {
    const name = String(row.name || '').trim();
    if (!name) { refuse(row, 'NO_NAME'); continue; }
    if (name.length > 100) { refuse(row, 'NAME_TOO_LONG'); continue; }
    if (!String(row.type || '').trim()) { refuse(row, 'NO_TYPE'); continue; }
    const type = typeNamed(row.type);
    if (!type) { refuse(row, 'TYPE_NOT_FOUND', { type: row.type }); continue; }

    let parent = null;
    if (String(row.under || '').trim()) {
      const found = nodesCalled(row.under);
      if (found.length === 0) { refuse(row, 'UNDER_NOT_FOUND', { under: row.under }); continue; }
      if (found.length > 1) { refuse(row, 'UNDER_NOT_CLEAR', { under: row.under, count: found.length }); continue; }
      [parent] = found;
      if (parent.retired) { refuse(row, 'UNDER_RETIRED', { under: parent.name }); continue; }
      if (parent.type && !typeGoesUnder(parent.type, type, types)) { refuse(row, 'NOT_ALLOWED_UNDER', { type: type.name, under: parent.name, underType: parent.type.name }); continue; }
    }

    if (known.some(node => node.parent === (parent ? parent.id : null) && same(node.name) === same(name))) {
      result.push({ line: row.line, name, action: 'same' });
      continue;
    }
    // Two lines cannot share a name, nor two toolings
    if ([ASSET_ROLE.LINE, ASSET_ROLE.TOOLING].includes(type.role) && known.some(node => node.role === type.role && same(node.name) === same(name))) {
      refuse(row, 'LINE_NAME_TAKEN', { name });
      continue;
    }

    const key = String(row.key || '').trim().toLowerCase();
    if (key && !/^[a-z0-9_]+$/.test(key)) { refuse(row, 'BAD_KEY', { key: row.key }); continue; }
    if (key && known.some(node => node.key === key)) { refuse(row, 'KEY_TAKEN', { key }); continue; }
    const order = String(row.order ?? '').trim();
    if (order && !/^\d{1,4}$/.test(order)) { refuse(row, 'BAD_ORDER', { order: row.order }); continue; }
    const description = String(row.description || '').trim();
    if (description.length > 500) { refuse(row, 'DESCRIPTION_TOO_LONG'); continue; }

    let id = `new-${made += 1}`;
    let nodeKey = key;
    if (save) {
      try {
        nodeKey = key || await generateUniqueAssetKey(KEY_PREFIX[type.role] || type.key, name);
        const node = await Asset.forRole(type.role).create({
          name,
          key: nodeKey,
          assetType: type._id,
          parents: parent ? [parent.id] : [],
          // A tooling brought in under a line is in that line, and fits it
          ...(type.role === ASSET_ROLE.TOOLING && parent?.role === ASSET_ROLE.LINE && { associatedLines: [parent.id] }),
          description: description || undefined,
          purdueLevel: type.defaultPurdueLevel,
          order: order ? Number(order) : 0,
          createdBy: userId
        });
        id = String(node._id);
        added += 1;
      } catch (error) {
        logger.warn('A row of a tree file could not be saved', { line: row.line, error: error.message });
        refuse(row, 'COULD_NOT_SAVE');
        continue;
      }
    }
    const node = { id, name, key: nodeKey, parent: parent ? parent.id : null, role: type.role, type, retired: false };
    known.push(node);
    byId.set(id, node);
    result.push({ line: row.line, name, action: 'add' });
  }

  const count = action => result.filter(row => row.action === action).length;
  return { rows: result, add: count('add'), same: count('same'), refused: count('refused'), added };
}

module.exports = {
  ensureTypes,
  defaultLineType,
  typeGoesUnder,
  refuseIfNotAllowedUnder,
  placesForLines,
  areaFinder,
  defaultPlace,
  lineType,
  createLine,
  removeLine,
  createTooling,
  installTooling,
  setAway,
  clearAway,
  takeOutToolingsUnder,
  awayStatuses,
  refuseDeleteIfSetUp,
  refuseDeleteIfReported,
  refuseBadMove,
  moveNode,
  setRetired,
  importRows
};
