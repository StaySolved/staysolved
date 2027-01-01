// services/tabletService.js
// Shared tablets. The plant registers a tablet, with a name and the line
// or area it stands at. A registered tablet's sign-in page lists the people who sign in
// with a badge number and a PIN, those who work where it stands first: a person taps their
// name and types only their PIN. The tablet signs nobody in: the PIN goes through the same
// sign-in as a badge number typed in full, with its limits. Never on the demo.

const crypto = require('crypto');
const Tablet = require('../models/Tablet');
const { APIError } = require('../utils/APIError');

const TOKEN_PREFIX = 'sst_';
const hashOf = token => `sha256:${crypto.createHash('sha256').update(String(token)).digest('hex')}`;
const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));

/** Every tablet, newest first, with where it stands (never the hash) */
const list = () => Tablet.find({}).populate('place', 'name names role').populate('createdBy', 'name').sort({ createdAt: -1 }).lean();

/**
 * Register a tablet. The answer is the only time its token is shown.
 * @param {{ name: string, place?: string }} sent
 * @returns {Promise<{ token: string, record: object }>}
 */
async function register(sent, user) {
  const name = typeof sent?.name === 'string' ? sent.name.trim() : '';
  if (!name) throw APIError.validation('Say what the tablet is called');
  let place = null;
  if (sent.place) {
    const found = isId(sent.place) && await require('../models/Asset').findOne({ _id: sent.place, role: { $in: ['area', 'line'] } }).inUse().select('_id').lean();
    if (!found) throw APIError.validation('A tablet stands at a line or an area of the plant');
    place = found._id;
  }
  const token = `${TOKEN_PREFIX}${crypto.randomBytes(32).toString('hex')}`;
  const made = await Tablet.create({ name: name.slice(0, 100), place, tokenHash: hashOf(token), createdBy: user.id });
  const [record] = (await list()).filter(one => String(one._id) === String(made._id));
  return { token, record };
}

/** Take a tablet's registration back: it stops listing names at once and stays in the list */
async function revoke(id, user) {
  const record = isId(id) && await Tablet.findById(id);
  if (!record) throw APIError.notFound('Tablet not found');
  if (!record.revokedAt) {
    record.revokedAt = new Date();
    record.revokedBy = user.id;
    await record.save();
  }
  return record;
}

/**
 * What a registered tablet's sign-in page shows: its name, where it stands and the people
 * who sign in with a PIN (a name and the badge number the sign-in takes; nothing else),
 * those who work where it stands marked "here".
 * @returns {Promise<{ tablet: { name, place }, people: [{ name, badgeNumber, here }] }>}
 */
async function people(token) {
  const refused = () => APIError.unauthorized('This tablet is not registered');
  if (!token || !String(token).startsWith(TOKEN_PREFIX)) throw refused();
  const tablet = await Tablet.findOne({ tokenHash: hashOf(token), revokedAt: null }).populate('place', 'name names ancestors');
  if (!tablet) throw refused();
  if (!tablet.lastSeenAt || Date.now() - tablet.lastSeenAt.getTime() > 60 * 1000) {
    await Tablet.updateOne({ _id: tablet._id }, { $set: { lastSeenAt: new Date() } });
  }
  // Where it stands, what that is in, and the lines in it
  const at = new Set();
  if (tablet.place) {
    at.add(String(tablet.place._id));
    (tablet.place.ancestors || []).forEach(id => at.add(String(id)));
    (await require('../models/Asset').find({ ancestors: tablet.place._id }).select('_id').lean()).forEach(one => at.add(String(one._id)));
  }
  const User = require('../models/User');
  const all = await User.find({ deletedAt: null, badgeNumber: { $type: 'string' }, noSignIn: { $ne: true }, isDisplayAccount: { $ne: true }, isVerified: true })
    .select('name badgeNumber areas lines endsOn').sort({ name: 1 });
  return {
    tablet: { name: tablet.name, place: tablet.place ? { name: tablet.place.name, names: tablet.place.names } : null },
    people: all.filter(person => !person.hasEnded()).map(person => ({
      name: person.name,
      badgeNumber: person.badgeNumber,
      here: [...(person.areas || []), ...(person.lines || [])].some(id => at.has(String(id)))
    }))
  };
}

module.exports = { TOKEN_PREFIX, list, register, revoke, people };
