// services/whatRuns.js
// What goes with what, each stored once:
//   a product's lines     Product.associatedLines     picked directly on the product
//   a product's toolings  Product.associatedToolings  optional: many lines run no tooling
//   a tooling's lines     Tooling.associatedLines     the lines it fits
//   what is in a line     the tooling's place         a tooling right under a line in the tree
// The other directions are look-ups, here. (A tooling used to keep a list of its products,
// a line a list of its toolings and a list of the ones installed, each kept in step with
// the other side by hand.)

const Product = require('../models/Product');
const Tooling = require('../models/Tooling');

const PRODUCT_FIELDS = 'productName names associatedToolings family revision stage';

/** The products that run on a line, by name (a retired one is not among them) */
const productsOfLine = lineId => Product.find({ associatedLines: lineId }).inUse().select(PRODUCT_FIELDS).sort({ productName: 1 }).lean();

/** The products made with a tooling, by name (a retired one is not among them) */
const productsOfTooling = toolingId => Product.find({ associatedToolings: toolingId }).inUse().select(PRODUCT_FIELDS).sort({ productName: 1 }).lean();

/** The toolings that fit a line, by name */
const toolingsOfLine = lineId => Tooling.find({ associatedLines: lineId }).select('name names parents').sort({ name: 1 }).lean();

/** A tooling is in a line when it sits right under it in the tree */
const isInLine = (tooling, lineId) => String(tooling.parents?.[0] || '') === String(lineId);

/**
 * The toolings installed in each of these lines, as a Map of line id to [{ _id, name, names }]
 * (by name). One query for all the lines; a line with none has an empty list.
 */
async function installedIn(lineIds) {
  const ids = lineIds.map(String);
  const byLine = new Map(ids.map(id => [id, []]));
  if (!ids.length) return byLine;
  const toolings = await Tooling.find({ parents: { $in: ids } }).inUse().select('name names parents').sort({ name: 1 }).lean();
  for (const { _id, name, names, parents } of toolings) byLine.get(String(parents[0]))?.push({ _id, name, names });
  return byLine;
}

/** The toolings installed in one line: [{ _id, name, names }] */
const installedInLine = async lineId => (await installedIn([lineId])).get(String(lineId));

/**
 * The toolings in a line now as a record keeps them (a run, a changeover): the tooling, and
 * its name as it is now, in each language: [{ tooling, name, names }]
 */
const toolingsKept = async lineId => (await installedInLine(lineId)).map(tooling => ({ tooling: tooling._id, name: tooling.name, names: tooling.names }));

/**
 * For toolings read from the database: each tooling's products, as { [toolingId]: products }.
 * One query for all of them.
 */
async function productsByTooling(toolingIds) {
  const products = await Product.find({ associatedToolings: { $in: toolingIds } }).inUse().select(PRODUCT_FIELDS).sort({ productName: 1 }).lean();
  const byTooling = Object.fromEntries(toolingIds.map(id => [String(id), []]));
  for (const product of products) {
    for (const toolingId of product.associatedToolings) byTooling[String(toolingId)]?.push(product);
  }
  return byTooling;
}

// ---------- Stages ----------

const Stage = require('../models/Stage');
const { STAGE_KIND } = require('../constants/statusEnums');

/** The plant's stages; the two it starts with are written the first time they are asked for */
async function stages(userId) {
  if (!(await Stage.countDocuments({}).setOptions({ includeDeleted: true }))) {
    await Stage.insertMany(Stage.STARTERS.map((starter, order) => ({ ...starter, order, addedBy: userId || null })));
  }
  return Stage.find({}).select('name names kind order').sort({ order: 1, name: 1 }).lean();
}

/**
 * Whether a product or a tooling is released: offered everywhere. One that is being
 * introduced is offered only for trial runs. No stage said: released.
 * @param {object} thing - with `stage` populated (kind), or none
 */
const isReleased = thing => !thing?.stage || thing.stage.kind !== STAGE_KIND.INTRODUCING;

module.exports = { stages, isReleased, productsOfLine, productsOfTooling, toolingsOfLine, productsByTooling, isInLine, installedIn, installedInLine, toolingsKept };
