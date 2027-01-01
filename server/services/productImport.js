// services/productImport.js
// Products brought in from a spreadsheet saved as CSV, one row for each product: its name,
// and where the file says them its revision, its family, its stage, the lines it runs on and
// the toolings it is made with (by their names; several in one cell, separated by ";").
// Every row is checked and answered by itself, the way the plant's tree answers a file
// (services/treeService.js, importRows): added, already there, or refused with a reason.
// With save off nothing is written: the same answer, to read before bringing it in.

const Product = require('../models/Product');
const ProductFamily = require('../models/ProductFamily');
const Line = require('../models/Line');
const Tooling = require('../models/Tooling');
const { stages } = require('./whatRuns');
const { logger } = require('../utils/errorHandler');

const same = text => String(text || '').trim().toLowerCase();
const listed = cell => String(cell || '').split(';').map(part => part.trim()).filter(Boolean);

/**
 * @param {object[]} rows - [{ line, name, revision, family, stage, lines, toolings }], line
 *   is the row's number in the file
 * @param {object} options
 * @param {boolean} options.save - false: check only
 * @param {string} options.userId
 * @returns {Promise<{ rows: object[], add: number, same: number, refused: number, added: number }>}
 */
async function importProducts(rows, { save, userId }) {
  const [products, families, allStages, lines, toolings] = await Promise.all([
    // A retired product still has its name
    Product.find({}).select('productName').lean(),
    ProductFamily.find({}).select('name').lean(),
    stages(userId),
    Line.find({}).inUse().select('name').lean(),
    Tooling.find({}).inUse().select('name').lean()
  ]);
  const taken = new Set(products.map(product => same(product.productName)));
  const called = (items, text) => items.find(item => same(item.name) === same(text));

  const result = [];
  let added = 0;
  const refuse = (row, reason, values = {}) => result.push({ line: row.line, name: row.name || '', action: 'refused', reason, values });

  for (const row of rows) {
    const name = String(row.name || '').trim();
    if (!name) { refuse(row, 'NO_NAME'); continue; }
    if (name.length > 50) { refuse(row, 'NAME_TOO_LONG'); continue; }
    if (/[<>]/.test(name)) { refuse(row, 'BAD_NAME'); continue; }
    if (taken.has(same(name))) { result.push({ line: row.line, name, action: 'same' }); continue; }

    const revision = String(row.revision || '').trim();
    if (revision.length > 30) { refuse(row, 'REVISION_TOO_LONG'); continue; }

    const family = String(row.family || '').trim() ? called(families, row.family) : null;
    if (String(row.family || '').trim() && !family) { refuse(row, 'FAMILY_NOT_FOUND', { family: row.family }); continue; }
    const stage = String(row.stage || '').trim() ? called(allStages, row.stage) : null;
    if (String(row.stage || '').trim() && !stage) { refuse(row, 'STAGE_NOT_FOUND', { stage: row.stage }); continue; }

    const onLines = listed(row.lines).map(text => [text, called(lines, text)]);
    const noLine = onLines.find(([, found]) => !found);
    if (noLine) { refuse(row, 'LINE_NOT_FOUND', { line: noLine[0] }); continue; }
    const withToolings = listed(row.toolings).map(text => [text, called(toolings, text)]);
    const noTooling = withToolings.find(([, found]) => !found);
    if (noTooling) { refuse(row, 'TOOLING_NOT_FOUND', { tooling: noTooling[0] }); continue; }

    if (save) {
      try {
        await Product.create({
          productName: name,
          revision,
          family: family?._id || null,
          stage: stage?._id || null,
          associatedLines: [...new Set(onLines.map(([, found]) => String(found._id)))],
          associatedToolings: [...new Set(withToolings.map(([, found]) => String(found._id)))],
          addedBy: userId
        });
        added += 1;
      } catch (error) {
        logger.warn('A row of a product file could not be saved', { line: row.line, error: error.message });
        refuse(row, 'COULD_NOT_SAVE');
        continue;
      }
    }
    // A second row of the same name in the file is already there
    taken.add(same(name));
    result.push({ line: row.line, name, action: 'add' });
  }

  const count = action => result.filter(row => row.action === action).length;
  return { rows: result, add: count('add'), same: count('same'), refused: count('refused'), added };
}

module.exports = { importProducts };
