// services/belongsToService.js
// What a problem belongs to. It shows up on a line and belongs to that line unless a person
// says otherwise: one of the line's stations, a tooling, a product, another thing in the
// plant's tree, or a choice of the plant's that is not a thing (models/BelongsToChoice.js).
// Asked when an issue is resolved or deferred, never when it is reported. What was running
// is offered, and is never read as fault.

const Asset = require('../models/Asset');
const Tooling = require('../models/Tooling');
const Product = require('../models/Product');
const Run = require('../models/Run');
const BelongsToChoice = require('../models/BelongsToChoice');
const { getStationsForLine } = require('./stationService');
const { installedInLine, productsOfLine } = require('./whatRuns');
const { BELONGS_TO } = require('../constants/statusEnums');
const { APIError } = require('../utils/APIError');

/** The plant's own choices that are not things (it starts with none) */
const choices = () => BelongsToChoice.find({}).select('name names order').sort({ order: 1, name: 1 }).lean();

const named = ({ _id, name, names }) => ({ _id, name, names });

/**
 * What the form offers for an issue on a line: the line's stations, the toolings and
 * products that were in the line (the run the issue was reported in, or the line as it is
 * where there was no run), and the plant's own choices. Each is [{ _id, name, names }].
 * @param {string} lineId
 * @param {object} [issue] - with `run`
 */
async function offered(lineId, issue = null) {
  const [stations, run, others] = await Promise.all([
    getStationsForLine(lineId),
    issue?.run ? Run.findById(issue.run).select('toolings products').lean() : null,
    choices()
  ]);
  const toolings = run?.toolings?.length
    ? run.toolings.map(kept => ({ _id: kept.tooling, name: kept.name, names: kept.names }))
    : (await installedInLine(lineId)).map(named);
  const products = run?.products?.length
    ? run.products.map(kept => ({ _id: kept.product, name: kept.name, names: kept.names }))
    : (await productsOfLine(lineId)).map(product => ({ _id: product._id, name: product.productName, names: product.names }));
  return { stations: stations.map(named), toolings, products, others: others.map(named) };
}

const notFound = () => APIError.validation('What it belongs to was not found');

/**
 * What an issue keeps about what it belongs to: { kind, item, name, names }, or null for
 * the line itself (nothing is stored then).
 * @param {string} lineId - the issue's line
 * @param {{ kind: string, id: string }} said
 */
async function kept(lineId, { kind, id } = {}) {
  if (!kind || kind === BELONGS_TO.LINE) return null;
  if (!id) throw notFound();
  const keep = (thing, name = thing.name) => ({ kind, item: thing._id, name, names: thing.names });
  if (kind === BELONGS_TO.STATION) {
    const station = (await getStationsForLine(lineId)).find(one => String(one._id) === String(id));
    if (!station) throw APIError.validation('That is not a station of this line');
    return keep(station);
  }
  if (kind === BELONGS_TO.TOOLING) {
    const tooling = await Tooling.findById(id).select('name names').lean();
    if (!tooling) throw notFound();
    return keep(tooling);
  }
  if (kind === BELONGS_TO.PRODUCT) {
    const product = await Product.findById(id).select('productName names').lean();
    if (!product) throw notFound();
    return keep(product, product.productName);
  }
  if (kind === BELONGS_TO.ASSET) {
    // The line itself is the default, not "something else"
    if (String(id) === String(lineId)) return null;
    const asset = await Asset.findById(id).select('name names').lean();
    if (!asset) throw notFound();
    return keep(asset);
  }
  if (kind === BELONGS_TO.OTHER) {
    const choice = await BelongsToChoice.findById(id).select('name names').lean();
    if (!choice) throw notFound();
    return keep(choice);
  }
  throw notFound();
}

/**
 * Take what a form said an issue belongs to (belongsToKind, belongsToId), where it said
 * anything. Not saved here.
 * @returns {Promise<boolean>} whether the answer changed
 */
async function take(issue, body = {}) {
  if (body.belongsToKind === undefined) return false;
  const before = issue.belongsTo?.kind ? `${issue.belongsTo.kind}:${issue.belongsTo.item}` : '';
  const answer = await kept(issue.line, { kind: body.belongsToKind, id: body.belongsToId });
  issue.belongsTo = answer || { kind: null, item: null, name: '', names: undefined };
  return before !== (answer ? `${answer.kind}:${answer.item}` : '');
}

module.exports = { choices, offered, kept, take };
