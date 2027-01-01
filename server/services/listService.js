// services/listService.js
// The plant's lists: the one place that reads and writes them. A list is
// declared by the app (config/lists.js) or added by the plant (models/PlantList.js). Every
// entry is a ListEntry: a name per language, an order, a fixed meaning where the list has
// them, on or off. An entry that records use is switched off, never removed.

const ListEntry = require('../models/ListEntry');
const PlantList = require('../models/PlantList');
const declared = require('../config/lists');
const { APIError } = require('../utils/APIError');
const { isModuleOn } = require('./plantSettingsService');

const OWN = 'own_';
const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));
const ownKey = list => `${OWN}${list._id}`;
const slug = name => String(name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'entry';
const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/** A list by its key: { key, name, own, manage, meanings, uses }, or it is refused */
async function listOf(key) {
  if (declared[key]) {
    const { name, module: moduleKey, manage, meanings, uses, extra } = declared[key];
    if (moduleKey && !(await isModuleOn(moduleKey))) throw APIError.notFound('There is no such list');
    return { key, name, own: false, manage: manage || 'MANAGE_PLANT_SETTINGS', meanings: meanings || null, uses, extra: extra || null };
  }
  const own = String(key).startsWith(OWN) && isId(key.slice(OWN.length)) && await PlantList.findById(key.slice(OWN.length));
  if (!own) throw APIError.notFound('There is no such list');
  return { key, name: own.name, names: own.names, own: true, manage: 'MANAGE_PLANT_SETTINGS', meanings: null, record: own };
}

/** The root cause that says nobody knows the cause yet: every plant has it (config/lists.js, always) */
const NOT_KNOWN_CAUSE = 'not_known';

/**
 * A declared list's starter entries are written the first time it is read, and its "always"
 * entries whenever one is missing (a list that has entries already gets them too).
 */
async function ensureStarters(key) {
  // The starters first, on a list that never had entries; then whatever "always" entry is missing
  const starter = declared[key]?.starter;
  if (starter?.length && !(await ListEntry.countDocuments({ list: key }).setOptions({ includeDeleted: true }))) {
    // (a removed entry stays in the collection: a list that ever had entries is not started again)
    await ListEntry.insertMany(starter.map((entry, order) => ({ list: key, key: entry.key, name: entry.name, names: entry.names || {}, means: entry.means || null, order, ...(entry.extra && { extra: entry.extra }) })), { ordered: false })
      .catch((error) => { if (error.code !== 11000) throw error; });
  }
  const always = declared[key]?.always || [];
  if (!always.length) return;
  const have = new Set(await ListEntry.distinct('key', { list: key, key: { $in: always.map(entry => entry.key) } }).setOptions({ includeDeleted: true }));
  const missing = always.filter(entry => !have.has(entry.key));
  if (!missing.length) return;
  const last = await ListEntry.findOne({ list: key }).sort({ order: -1 }).select('order').setOptions({ includeDeleted: true }).lean();
  await ListEntry.insertMany(missing.map((entry, index) => ({ list: key, key: entry.key, name: entry.name, names: entry.names || {}, means: null, order: (last?.order ?? -1) + 1 + index })), { ordered: false })
    .catch((error) => { if (error.code !== 11000) throw error; });
}

/**
 * A list's entries, in order. Only what is offered, unless `all` (the set-up page, and any
 * reader that has to name an entry that was switched off).
 */
async function entries(key, { all = false } = {}) {
  await ensureStarters(key);
  return ListEntry.find({ list: key, ...(all ? {} : { switchedOffAt: null }) }).sort({ order: 1, name: 1 }).lean({ virtuals: true });
}

/** Every list a person can see: the declared ones whose module is on, then the plant's own */
async function all(user) {
  const keys = [];
  for (const key of Object.keys(declared)) {
    if (!declared[key].module || await isModuleOn(declared[key].module)) keys.push(key);
  }
  const own = await PlantList.find({}).sort({ name: 1 }).lean();
  const lists = [
    ...keys.map(key => ({ key, name: declared[key].name, own: false, manage: declared[key].manage || 'MANAGE_PLANT_SETTINGS', meanings: declared[key].meanings || null })),
    ...own.map(list => ({ key: ownKey(list), name: list.name, names: list.names, own: true, manage: 'MANAGE_PLANT_SETTINGS', meanings: null }))
  ];
  return Promise.all(lists.map(async list => ({
    ...list, canManage: Boolean(user?.hasPermission(list.manage)), entries: (await entries(list.key, { all: true })).map(shown)
  })));
}
// Names in other languages as a plain object (a document holds them as a Map), or undefined where there are none
const namesOf = (entry) => {
  const names = entry.names instanceof Map ? Object.fromEntries(entry.names) : entry.names;
  return names && Object.keys(names).length ? names : undefined;
};
const shown = entry => ({ _id: entry._id, key: entry.key, name: entry.name, names: namesOf(entry), description: entry.description || '', order: entry.order, means: entry.means, isActive: entry.switchedOffAt == null, ...(entry.extra !== undefined && { extra: entry.extra }) });

const mayManage = (list, user) => { if (!user.hasPermission(list.manage)) throw APIError.forbidden('Your role does not change this list'); };

function meaningFor(list, means, { needed }) {
  if (!list.meanings) return null;
  if (means && Object.prototype.hasOwnProperty.call(list.meanings, means)) return means;
  if (needed || means) throw APIError.validation(`Say what it counts as: ${Object.values(list.meanings).join(', ')}`);
  return undefined;
}
async function refuseSameName(key, name, exceptId) {
  const others = await ListEntry.find({ list: key, ...(exceptId && { _id: { $ne: exceptId } }) }).select('name').lean();
  if (others.some(other => sameName(other.name, name))) throw APIError.conflict('This list already has an entry with that name');
}
const nameFrom = (sent) => {
  const name = typeof sent.name === 'string' ? sent.name.trim() : '';
  if (!name || name.length > 80) throw APIError.validation('An entry needs a name of up to 80 characters');
  return name;
};
const descriptionFrom = (sent) => {
  const description = typeof sent.description === 'string' ? sent.description.trim() : '';
  if (description.length > 500) throw APIError.validation('A description has up to 500 characters');
  return description || undefined;
};
async function entryOf(key, id) {
  const entry = isId(id) && await ListEntry.findOne({ _id: id, list: key });
  if (!entry) throw APIError.notFound('That entry was not found');
  return entry;
}

// ---------- Entries ----------

/** Add an entry: { name, names?, means? } */
async function add(key, sent, user) {
  const list = await listOf(key);
  mayManage(list, user);
  const before = await entries(key, { all: true });
  const name = nameFrom(sent);
  await refuseSameName(key, name);
  // Its key is made once, from its first name (or given, where the person keeps keys of
  // their own), and is what records store from then on
  const taken = new Set((await ListEntry.find({ list: key }).setOptions({ includeDeleted: true }).select('key').lean()).map(entry => entry.key));
  let made = slug(name);
  if (sent.key !== undefined && sent.key !== '') {
    made = String(sent.key).trim().toLowerCase();
    if (!/^[a-z0-9_]{2,50}$/.test(made)) throw APIError.validation('A key has 2 to 50 lowercase letters, numbers and underscores');
    if (taken.has(made)) throw APIError.conflict('This list already has an entry with that key');
  } else {
    for (let n = 2; taken.has(made); n += 1) made = `${slug(name)}_${n}`;
  }
  const entry = new ListEntry({
    list: key, key: made, name, description: descriptionFrom(sent), means: meaningFor(list, sent.means, { needed: true }),
    order: Number.isInteger(sent.order) && sent.order >= 0 ? sent.order : before.length, addedBy: user.id
  });
  entry.setNames(sent.names);
  if (list.extra) entry.extra = list.extra(sent.extra, undefined);
  await entry.save();
  return shown(entry.toObject());
}

/** Change an entry: { name?, names?, means?, isActive? }. Its key never changes. */
async function change(key, id, sent, user) {
  const list = await listOf(key);
  mayManage(list, user);
  const entry = await entryOf(key, id);
  if (sent.name !== undefined) {
    const name = nameFrom(sent);
    await refuseSameName(key, name, entry._id);
    entry.name = name;
  }
  if (sent.names !== undefined) entry.setNames(sent.names);
  if (sent.description !== undefined) entry.description = descriptionFrom(sent);
  if (Number.isInteger(sent.order) && sent.order >= 0) entry.order = sent.order;
  const means = meaningFor(list, sent.means, { needed: false });
  if (means) entry.means = means;
  if (sent.isActive === false && entry.switchedOffAt == null) Object.assign(entry, { switchedOffAt: new Date(), switchedOffBy: user.id });
  if (sent.isActive === true) Object.assign(entry, { switchedOffAt: null, switchedOffBy: null });
  if (list.extra && sent.extra !== undefined) { entry.extra = list.extra(sent.extra, entry.extra); entry.markModified('extra'); }
  await entry.save();
  return shown(entry.toObject());
}

/** The entries in a new order: { order: [entry ids] } */
async function reorder(key, sent, user) {
  const list = await listOf(key);
  mayManage(list, user);
  const ids = Array.isArray(sent.order) ? sent.order.filter(isId).map(String) : [];
  await Promise.all(ids.map((id, order) => ListEntry.updateOne({ _id: id, list: key }, { $set: { order } })));
  return (await entries(key, { all: true })).map(shown);
}

/** Remove an entry nothing uses; one that records use is switched off instead */
async function remove(key, id, user) {
  const list = await listOf(key);
  mayManage(list, user);
  const entry = await entryOf(key, id);
  // One the app keeps in every plant is switched off, never removed
  if ((declared[key]?.always || []).some(one => one.key === entry.key)) {
    throw APIError.conflict(`"${entry.name}" is one the app keeps: switch it off instead`, { reason: 'ENTRY_ALWAYS' });
  }
  const used = list.uses ? await list.uses(entry) : 0;
  if (used > 0) {
    throw APIError.conflict(`${used} record${used === 1 ? ' uses' : 's use'} "${entry.name}", so it can't be removed: switch it off instead, and it keeps its name where it was used`, { reason: 'ENTRY_IN_USE', count: used });
  }
  await entry.softDelete(user.id);
  return { removed: true };
}

// ---------- The plant's own lists ----------

async function addList(sent, user) {
  if (!user.hasPermission('MANAGE_PLANT_SETTINGS')) throw APIError.forbidden('Your role does not add lists');
  const name = typeof sent.name === 'string' ? sent.name.trim() : '';
  if (!name || name.length > 60) throw APIError.validation('A list needs a name of up to 60 characters');
  const taken = [...Object.values(declared).map(list => list.name), ...(await PlantList.find({}).select('name').lean()).map(list => list.name)];
  if (taken.some(other => sameName(other, name))) throw APIError.conflict('There is already a list with that name');
  const list = new PlantList({ name, addedBy: user.id });
  list.setNames(sent.names);
  await list.save();
  return { key: ownKey(list), name: list.name, names: list.names, own: true, meanings: null, canManage: true, entries: [] };
}

async function renameList(key, sent, user) {
  const list = await listOf(key);
  if (!list.own) throw APIError.validation('Only a list the plant added can be renamed');
  mayManage(list, user);
  const name = typeof sent.name === 'string' ? sent.name.trim() : '';
  if (!name || name.length > 60) throw APIError.validation('A list needs a name of up to 60 characters');
  const others = await PlantList.find({ _id: { $ne: list.record._id } }).select('name').lean();
  if ([...Object.values(declared), ...others].some(other => sameName(other.name, name))) throw APIError.conflict('There is already a list with that name');
  list.record.name = name;
  if (sent.names !== undefined) list.record.setNames(sent.names);
  await list.record.save();
  return { key, name };
}

/** A list the plant added is removed with its entries, while nothing chooses from it */
async function removeList(key, user) {
  const list = await listOf(key);
  if (!list.own) throw APIError.validation('Only a list the plant added can be removed');
  mayManage(list, user);
  await ListEntry.updateMany({ list: key, deletedAt: null }, { $set: { deletedAt: new Date(), deletedBy: user.id } });
  await list.record.softDelete(user.id);
  return { removed: true };
}

// ---------- For the code that reads a list ----------

/** The entries by key, switched-off ones too: for naming what a record stored */
async function byKey(key) {
  return new Map((await entries(key, { all: true })).map(entry => [entry.key, entry]));
}
/** What an entry counts as: one of the list's fixed meanings, or null */
async function meansOf(key, entryKey) {
  return (await byKey(key)).get(entryKey)?.means || null;
}

/**
 * A list as the options a form or a chart uses: [{ key, label, names, description, order }],
 * in order. What is offered now, or with `all` the switched-off ones too (to name what a
 * record stored).
 */
const options = async (key, { all: every = false } = {}) => (await entries(key, { all: every }))
  .map(entry => ({ _id: entry._id, key: entry.key, label: entry.name, ...(namesOf(entry) && { names: namesOf(entry) }), description: entry.description || '', order: entry.order }));

/** For a request's rules: the value is the key of an entry the list offers now */
const offered = key => async (value) => {
  if (!(await entries(key)).some(entry => entry.key === value)) throw new Error('Pick one from the list');
  return true;
};

module.exports = { NOT_KNOWN_CAUSE, offered, options, all, entries, add, change, reorder, remove, addList, renameList, removeList, byKey, meansOf, listOf };
