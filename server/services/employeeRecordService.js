// services/employeeRecordService.js
// Employee records. The fields are the plant's own, each in
// one of two areas: contact details (seen by whoever may see them, for the people who report
// to them) and the HR record (seen by whoever keeps the records, for everyone). A person sees
// their own record, apart from fields the plant marks office-only. Opening someone's record is
// logged by the route. A leaver's ledger says what they are owed or owe.

const EmployeeRecord = require('../models/EmployeeRecord');
const HrSettings = require('../models/HrSettings');
const { APIError } = require('../utils/APIError');
const fieldService = require('./fieldService');

const same = (a, b) => String(a || '') === String(b || '');

async function fields() {
  return (await HrSettings.get()).recordFields || [];
}

/** The plant's record fields: [{ name, type, ..., area: 'contact'|'record', officeOnly }] */
async function setFields(sent, user) {
  if (!Array.isArray(sent)) throw APIError.validation('The fields must be a list');
  const was = await fields();
  const checked = fieldService.fieldsFrom(sent, was);
  const withAreas = checked.map((field, index) => {
    const area = sent[index]?.area === 'contact' ? 'contact' : 'record';
    return { ...field, area, officeOnly: sent[index]?.officeOnly === true };
  });
  await HrSettings.updateOne({ _singleton: true }, { $set: { recordFields: withAreas, updatedBy: user.id } }, { upsert: true });
  return withAreas;
}

/** Which areas of a person's record this user may see, and whether office-only fields too */
async function sees(personId, user) {
  if (user.hasPermission('VIEW_HR_RECORDS') || user.hasPermission('EDIT_HR_RECORDS')) return { areas: ['contact', 'record'], office: true };
  const own = same(personId, user.id);
  let contact = false;
  if (user.hasPermission('VIEW_CONTACT_DETAILS')) {
    const theirs = await require('./peopleService').reportsOf(user.id);
    contact = theirs.some(one => same(one._id, personId));
  }
  if (own) return { areas: ['contact', 'record'], office: false };
  return { areas: contact ? ['contact'] : [], office: false };
}

/** A person's record as this user may see it: { fields, answers } */
async function read(personId, user) {
  const can = await sees(personId, user);
  if (!can.areas.length) throw APIError.forbidden('That record is not one you may see');
  const shown = (await fields()).filter(field => can.areas.includes(field.area) && (can.office || !field.officeOnly));
  const keys = new Set(shown.map(field => field.key));
  const record = await EmployeeRecord.findOne({ person: personId }).lean();
  return { fields: shown, answers: (record?.answers || []).filter(answer => keys.has(answer.field)) };
}

/** Change a person's record (whoever may edit records): { answers } */
async function write(personId, sent, user) {
  if (!user.hasPermission('EDIT_HR_RECORDS')) throw APIError.forbidden('Only whoever keeps the records changes one');
  await require('./leaveService').personOf(personId);
  const record = await EmployeeRecord.findOne({ person: personId });
  const answers = await fieldService.answersFrom(await fields(), sent?.answers || {}, { was: record?.answers || [], by: user.id });
  await EmployeeRecord.updateOne({ person: personId }, { $set: { answers, updatedBy: user.id } }, { upsert: true });
  return read(personId, user);
}

/** What a leaver is owed or owes, by leave type: their balance now */
async function owed(personId) {
  return (await require('./leaveService').balances(personId)).map(one => ({ type: one.type, name: one.name, minutes: one.minutes }));
}

/** "Erase": the record and the leave history go with the person's other details */
async function erase(personId) {
  await Promise.all([
    EmployeeRecord.deleteMany({ person: personId }),
    require('../models/LeaveLine').deleteMany({ person: personId }),
    require('../models/LeaveRequest').deleteMany({ person: personId }),
    require('../models/Absence').updateMany({ person: personId }, { $set: { kind: '', leaveLines: [] } })
  ]);
}

module.exports = { fields, setFields, read, write, owed, erase, sees };
