// services/peopleImport.js
// The plant's people brought in from a spreadsheet saved as CSV, one row for each person
//: their name; an email or a badge number, or neither for a person on record
// with no sign-in; and where the file says them their role, crew or shift, trades, areas,
// lines, who they report to, language and last day (each by its name; several in one cell,
// separated by ";"). Every row is checked and answered by itself, the way the plant's tree
// and its products answer a file: added, already there, or refused with a reason. With save
// off nothing is written: the same answer, to read before bringing it in.
//
// The file holds no passwords. A person added with a badge number is given a first PIN, and
// one added with an email a first password they must change; both are in the answer once,
// for the supervisor to hand out, and are kept nowhere else. Running the same file again
// adds nobody twice and changes nobody.

const { firstPin, firstPassword } = require('../utils/firstSecret');
const User = require('../models/User');
const Role = require('../models/Role');
const Crew = require('../models/Crew');
const Trade = require('../models/Trade');
const Asset = require('../models/Asset');
const { ASSET_ROLE } = require('../constants/statusEnums');
const { SHIFTS, SHIFT_KEYS } = require('../config/timezone.config');
const { isValidLanguage } = require('../constants/languages');
const { isDay } = require('./calendarService');
const { logger } = require('../utils/errorHandler');

const same = text => String(text || '').trim().toLowerCase();
const text = cell => String(cell || '').trim();
const listed = cell => String(cell || '').split(';').map(part => part.trim()).filter(Boolean);
const EMAIL = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const BADGE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,29}$/;

/**
 * @param {object[]} rows - [{ line, name, email, badge, role, crew, shift, trades, areas,
 *   lines, reportsTo, language, lastDay }], line is the row's number in the file
 * @param {object} options
 * @param {boolean} options.save - false: check only
 * @param {string} options.userId - who brings the file in
 * @param {boolean} options.mayGiveRoles - whether that person may give people roles
 * @param {Set<string>} [options.rolesBeyond] - ids of the roles that hold more than that person does
 * @returns {Promise<{ rows: object[], add: number, same: number, refused: number, added: number, created: object[] }>}
 *   created: the people added, each { _id, name, role, signIn, firstPin?, firstPassword? }
 */
async function importPeople(rows, { save, userId, mayGiveRoles, rolesBeyond = new Set() }) {
  const [people, roles, crews, trades, areas, lines] = await Promise.all([
    User.find({}).select('name email badgeNumber noSignIn').lean(),
    Role.find({}).select('name').lean(),
    Crew.find({}).select('name').lean(),
    Trade.find({}).select('name').lean(),
    Asset.find({ role: ASSET_ROLE.AREA }).inUse().select('name').lean(),
    Asset.find({ role: ASSET_ROLE.LINE }).inUse().select('name').lean()
  ]);
  const called = (items, value) => items.find(item => same(item.name) === same(value));
  const shiftCalled = value => SHIFT_KEYS.find(key => same(SHIFTS[key].name) === same(value) || key === same(value));
  const emails = new Set(people.map(person => same(person.email)).filter(Boolean));
  const badges = new Set(people.map(person => same(person.badgeNumber)).filter(Boolean));
  const noSignInNames = new Set(people.filter(person => person.noSignIn).map(person => same(person.name)));
  // Everyone a row can report to: the plant's people as they are before this file, and the
  // people this file adds. Each is counted once, so a name only one person has says who.
  const alreadyThere = row => (same(row.email) && emails.has(same(row.email))) || (same(row.badge) && badges.has(same(row.badge)))
    || (!same(row.email) && !same(row.badge) && noSignInNames.has(same(row.name)));
  const keyOf = row => same(row.email) || same(row.badge) || `name:${same(row.name)}`;
  const newRows = new Map(rows.filter(row => text(row.name) && !alreadyThere(row)).map(row => [keyOf(row), row]));
  /** The people a cell names: ids of people the plant has, and keys of people this file adds */
  const named = (value, exceptKey) => {
    const wanted = same(value);
    const have = people.filter(person => same(person.name) === wanted || same(person.email) === wanted || same(person.badgeNumber) === wanted).map(person => String(person._id));
    const adds = [...newRows].filter(([key, row]) => key !== exceptKey && (same(row.name) === wanted || same(row.email) === wanted || same(row.badge) === wanted)).map(([key]) => key);
    return { have, adds };
  };
  const addedByKey = new Map();

  const result = [];
  const created = [];
  const toReport = [];
  const refuse = (row, reason, values = {}) => result.push({ line: row.line, name: text(row.name), action: 'refused', reason, values });

  for (const row of rows) {
    const name = text(row.name);
    if (!name) { refuse(row, 'NO_NAME'); continue; }
    if (name.length > 50) { refuse(row, 'NAME_TOO_LONG'); continue; }

    const email = same(row.email);
    const badge = same(row.badge);
    if (email && badge) { refuse(row, 'EMAIL_AND_BADGE'); continue; }
    if (email && !EMAIL.test(email)) { refuse(row, 'BAD_EMAIL', { email: text(row.email) }); continue; }
    if (badge && !BADGE.test(badge)) { refuse(row, 'BAD_BADGE', { badge: text(row.badge) }); continue; }
    const noSignIn = !email && !badge;
    // Already there: the same email or badge number, or (with no sign-in) the same name
    if ((email && emails.has(email)) || (badge && badges.has(badge)) || (noSignIn && noSignInNames.has(same(name)))) {
      result.push({ line: row.line, name, action: 'same' });
      continue;
    }

    const role = text(row.role) ? called(roles, row.role) : null;
    if (text(row.role) && !role) { refuse(row, 'ROLE_NOT_FOUND', { role: text(row.role) }); continue; }
    if (role && noSignIn) { refuse(row, 'NO_ROLE_WITHOUT_SIGN_IN'); continue; }
    if (role && !mayGiveRoles) { refuse(row, 'MAY_NOT_GIVE_ROLES'); continue; }
    // Nobody gives a role that holds more than they do (services/reachService.js)
    if (role && rolesBeyond.has(String(role._id))) { refuse(row, 'ROLE_BEYOND_YOU', { role: role.name }); continue; }

    if (text(row.crew) && text(row.shift)) { refuse(row, 'CREW_AND_SHIFT'); continue; }
    const crew = text(row.crew) ? called(crews, row.crew) : null;
    if (text(row.crew) && !crew) { refuse(row, 'CREW_NOT_FOUND', { crew: text(row.crew) }); continue; }
    const shift = text(row.shift) ? shiftCalled(row.shift) : null;
    if (text(row.shift) && !shift) { refuse(row, 'SHIFT_NOT_FOUND', { shift: text(row.shift) }); continue; }

    const found = (cell, items) => listed(cell).map(value => [value, called(items, value)]);
    const hasTrades = found(row.trades, trades);
    const hasAreas = found(row.areas, areas);
    const hasLines = found(row.lines, lines);
    const missing = [['TRADE_NOT_FOUND', 'trade', hasTrades], ['AREA_NOT_FOUND', 'area', hasAreas], ['LINE_NOT_FOUND', 'lineName', hasLines]]
      .map(([reason, key, pairs]) => [reason, key, pairs.find(([, item]) => !item)]).find(([, , pair]) => pair);
    if (missing) { refuse(row, missing[0], { [missing[1]]: missing[2][0] }); continue; }

    const language = same(row.language);
    if (language && !isValidLanguage(language)) { refuse(row, 'LANGUAGE_NOT_FOUND', { language: text(row.language) }); continue; }
    const lastDay = text(row.lastDay);
    if (lastDay && !isDay(lastDay)) { refuse(row, 'BAD_LAST_DAY', { lastDay }); continue; }

    // Who they report to: by email or badge number, or by a name only one person has. A
    // person further down this file counts: they are set once everyone is added.
    const boss = text(row.reportsTo);
    const bosses = boss ? named(boss, keyOf(row)) : { have: [], adds: [] };
    if (boss && bosses.have.length + bosses.adds.length === 0) { refuse(row, 'REPORTS_TO_NOT_FOUND', { name: boss }); continue; }
    if (boss && bosses.have.length + bosses.adds.length > 1) { refuse(row, 'REPORTS_TO_AMBIGUOUS', { name: boss }); continue; }

    let person = null;
    if (save) {
      const secret = noSignIn ? {} : badge ? { firstPin: firstPin() } : { firstPassword: firstPassword() };
      try {
        person = await User.create({
          name,
          ...(noSignIn ? { noSignIn: true } : { ...(badge ? { badgeNumber: badge } : { email }), password: secret.firstPin || secret.firstPassword }),
          ...(role && { dynamicRole: role._id }),
          ...(crew ? { crew: crew._id } : shift && { shift }),
          trades: hasTrades.map(([, item]) => item._id),
          areas: hasAreas.map(([, item]) => item._id),
          lines: hasLines.map(([, item]) => item._id),
          ...(language && { language }),
          ...(lastDay && { endsOn: lastDay }),
          isVerified: true
        });
        // A first password is theirs to change the first time they sign in (saving one
        // clears the flag, so it is set after)
        if (secret.firstPassword) await User.updateOne({ _id: person._id }, { $set: { mustChangePassword: true } });
        if (role) {
          // What the role brings with it (its training), as when a role is given on screen
          try {
            await require('./roleTransitionService').handleRoleTransition(String(person._id), null, String(role._id), userId);
          } catch (error) {
            logger.warn('Role training could not be set up for a person from a file', { userId: person._id, error: error.message });
          }
        }
        created.push({ _id: person._id, name, role: role?.name || null, signIn: noSignIn ? null : badge || email, ...secret });
      } catch (error) {
        logger.warn('A row of a people file could not be saved', { line: row.line, error: error.message });
        refuse(row, 'COULD_NOT_SAVE');
        continue;
      }
      addedByKey.set(keyOf(row), person._id);
      if (boss) toReport.push({ person: person._id, boss: bosses.have[0] || null, bossKey: bosses.adds[0] || null });
    }
    // A second row of the same person in the file is already there
    if (email) emails.add(email);
    if (badge) badges.add(badge);
    if (noSignIn) noSignInNames.add(same(name));
    result.push({ line: row.line, name, action: 'add' });
  }

  // Now that everyone is there: who each one reports to
  // (the person named may be further down the file, or may not have been saved)
  for (const { person, boss, bossKey } of toReport) {
    const to = boss || addedByKey.get(bossKey);
    if (to && String(to) !== String(person)) await User.updateOne({ _id: person }, { $set: { reportsTo: to } });
  }

  const count = action => result.filter(row => row.action === action).length;
  return { rows: result, add: count('add'), same: count('same'), refused: count('refused'), added: created.length, created };
}

module.exports = { importPeople };
