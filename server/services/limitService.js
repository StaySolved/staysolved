// services/limitService.js
// A limit is stored once, where it belongs. A product holds its own limits
// (models/Product.js: a weight, a length), each with a key made from its name, so "weight"
// is the same limit on every product. A check's reading that watches "product:weight"
// takes that limit from the product running on the line when the check starts, and keeps no
// copy on its plan: one check serves every product.
//
// Not here yet: a limit on a setting for a process value (the settings hold their own, on
// the kind of line), and on an asset for a PM reading.

const Product = require('../models/Product');
const Run = require('../models/Run');
const { RUN_STATE } = require('../constants/statusEnums');
const { APIError } = require('../utils/APIError');
const { keyFrom } = require('./fieldService');

const MAX_LIMITS = 40;
const isNumber = value => typeof value === 'number' && Number.isFinite(value);
const numberFrom = (value) => {
  if (value === undefined || value === null || value === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
};
const text = value => (typeof value === 'string' ? value.trim() : '');

/**
 * A product's limits from a request: [{ key?, name, unit?, min?, max?, warnMin?, warnMax? }].
 * A limit keeps its key; a new one gets a key from its name, the same on every product.
 */
function limitsFrom(sent) {
  if (!Array.isArray(sent)) throw APIError.validation('The limits must be a list');
  if (sent.length > MAX_LIMITS) throw APIError.validation(`A product holds up to ${MAX_LIMITS} limits`);
  const seen = new Set();
  return sent.map((one) => {
    const name = text(one?.name);
    if (!name || name.length > 80) throw APIError.validation('A limit needs a name of up to 80 characters');
    const key = /^[a-z0-9_]{1,60}$/.test(one.key || '') ? one.key : keyFrom(name, new Set()).slice(0, 60);
    if (seen.has(key)) throw APIError.validation(`${name}: this product has that limit already`);
    seen.add(key);
    const [min, max, warnMin, warnMax] = [one.min, one.max, one.warnMin, one.warnMax].map(numberFrom);
    if ([min, max, warnMin, warnMax].some(Number.isNaN)) throw APIError.validation(`${name}: a limit is a number`);
    if (min === undefined && max === undefined) throw APIError.validation(`${name}: give the lowest allowed, the highest, or both`);
    if (min !== undefined && max !== undefined && min > max) throw APIError.validation(`${name}: the lowest allowed is above the highest`);
    if (warnMin !== undefined && warnMax !== undefined && warnMin > warnMax) throw APIError.validation(`${name}: the lower warning limit is above the upper one`);
    if ((warnMin !== undefined && min !== undefined && warnMin < min) || (warnMax !== undefined && max !== undefined && warnMax > max)) throw APIError.validation(`${name}: a warning limit sits inside the limit`);
    const unit = text(one.unit);
    if (unit.length > 20) throw APIError.validation(`${name}: a unit has up to 20 characters`);
    return { key, name, unit, ...(min !== undefined && { min }), ...(max !== undefined && { max }), ...(warnMin !== undefined && { warnMin }), ...(warnMax !== undefined && { warnMax }) };
  });
}

/** Save a product's limits */
async function save(productId, sent) {
  const product = /^[a-f0-9]{24}$/i.test(String(productId)) && await Product.findOne({ _id: productId, deletedAt: null });
  if (!product) throw APIError.notFound('Product not found');
  product.limits = limitsFrom(sent);
  await product.save();
  return product.limits;
}

/** The limits the plant's products have, by name: [{ key, name, unit, products: how many hold it }] */
async function names() {
  const products = await Product.find({ deletedAt: null, 'limits.0': { $exists: true } }).select('limits').lean();
  const byKey = new Map();
  products.forEach(product => product.limits.forEach((limit) => {
    const known = byKey.get(limit.key) || { key: limit.key, name: limit.name, unit: limit.unit || '', products: 0 };
    byKey.set(limit.key, { ...known, products: known.products + 1 });
  }));
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * A check's questions as they are asked now at a place: a reading that watches a product's
 * limit takes it from the product running there (the first of the open run's), and says
 * whose limit it is (`limitsOf`). With nothing running, or a product that has no such
 * limit, the question keeps the limits written on it.
 */
async function asNow(fields, lineId) {
  if (!fields.some(field => field.watch)) return fields;
  const run = lineId ? await Run.findOne({ line: lineId, state: RUN_STATE.OPEN }).select('products').lean() : null;
  const first = run?.products?.[0];
  const product = first ? await Product.findById(first.product).select('productName limits').lean() : null;
  return fields.map((field) => {
    if (!field.watch) return field;
    const limit = (product?.limits || []).find(one => `product:${one.key}` === field.watch);
    if (!limit) return field;
    const { min, max, warnMin, warnMax, ...rest } = field;
    return {
      ...rest, unit: limit.unit || field.unit,
      ...(isNumber(limit.min) && { min: limit.min }), ...(isNumber(limit.max) && { max: limit.max }),
      ...(isNumber(limit.warnMin) && { warnMin: limit.warnMin }), ...(isNumber(limit.warnMax) && { warnMax: limit.warnMax }),
      limitsOf: product.productName
    };
  });
}

module.exports = { limitsFrom, save, names, asNow };
