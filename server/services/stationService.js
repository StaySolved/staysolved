// services/stationService.js
// Stations: what is right under a line in the plant's tree.
//
// A line is a node of the tree (models/Line.js). The nodes right under it whose type has
// the role "station" (a machine, a conveyor, a robot, a vision system, or a kind the plant
// made itself) are its stations. Tooling, products and plant services are not.
// An issue can optionally name one station (Issue.station). A retired station is not offered.

const Asset = require('../models/Asset');
const { ASSET_ROLE } = require('../constants/statusEnums');

/**
 * Stations for a line, sorted by the asset tree order then name.
 * @returns {Promise<Array<{ _id, name, assetType: { name, key } }>>}
 */
async function getStationsForLine(lineId) {
  return Asset.find({ parents: lineId, role: ASSET_ROLE.STATION }).inUse()
    .select('name names assetType order')
    .populate('assetType', 'name key')
    .sort({ order: 1, name: 1 })
    .lean();
}

/**
 * True when stationId is one of the line's stations.
 */
async function isStationOfLine(stationId, lineId) {
  const stations = await getStationsForLine(lineId);
  return stations.some(s => s._id.toString() === stationId.toString());
}

module.exports = {
  getStationsForLine,
  isStationOfLine
};
