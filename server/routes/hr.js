// routes/hr.js
// HR and leave. Every change goes through services/leaveService.js.
//
//   GET  /me                          my balances and ledger
//   GET  /people/:id                  a person's balances and ledger (theirs, or with the permission)
//   POST /people/:id/corrections      { type, hours, reason, note? } (whoever manages leave)
//   PUT  /people/:id/group            { group } (whoever manages leave)
//   POST /openings                    { rows, check? } opening balances from a file

const express = require('express');
const router = express.Router();
const { auth, authAny } = require('../middleware/auth');
const { readOperationsLimiter, writeOperationsLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');
const { APIError, catchAsync } = require('../utils/APIError');
const leave = require('../services/leaveService');
const records = require('../services/employeeRecordService');
const { auditLog } = require('../utils/auditLogger');

const said = async personId => ({ balances: await leave.balances(personId), ledger: await leave.ledger(personId) });

router.get('/me', [readOperationsLimiter, auth()], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await said(req.user.id), 'My leave');
}));

router.get('/people/:id', [readOperationsLimiter, auth()], catchAsync(async (req, res) => {
  if (!leave.maySee(req.user, req.params.id)) throw APIError.forbidden('Only your own leave, or with the permission to see others\'');
  const person = await leave.personOf(req.params.id);
  return responsePatterns.success(res, { person: { _id: person._id, name: person.name, hrGroup: person.hrGroup }, ...(await said(person._id)) }, 'Leave');
}));

router.post('/people/:id/corrections', [writeOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  return responsePatterns.created(res, await leave.correct(req.params.id, req.body || {}, req.user), 'Corrected');
}));

router.put('/people/:id/group', [writeOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await leave.setGroup(req.params.id, req.body?.group, req.user), 'Saved');
}));

// HR's settings: when the leave year starts, the pay period
router.get('/settings', [readOperationsLimiter, auth()], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../models/HrSettings').get(), 'HR settings');
}));
router.put('/settings', [writeOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/earningService').setSettings(req.body || {}, req.user), 'Saved');
}));

// How leave is earned, per leave type and group
router.get('/earning-rules', [readOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, { rules: await require('../models/EarningRule').find({}).sort({ type: 1, group: 1 }).lean() }, 'Earning rules');
}));
router.post('/earning-rules', [writeOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  return responsePatterns.created(res, await require('../services/earningService').saveRule(req.body, req.user), 'Saved');
}));
router.put('/earning-rules/:id', [writeOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/earningService').saveRule(req.body, req.user, req.params.id), 'Saved');
}));
// Earn now (the scheduler does it once a day)
router.post('/earning/run', [writeOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/earningService').run(), 'Earned');
}));

// The day a person started
router.put('/people/:id/hired', [writeOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  await leave.personOf(req.params.id);
  const day = req.body?.hiredOn ? new Date(req.body.hiredOn) : null;
  if (req.body?.hiredOn && Number.isNaN(day.getTime())) throw APIError.validation('That is not a day');
  await require('../models/User').updateOne({ _id: req.params.id }, { $set: { hiredOn: day } });
  return responsePatterns.success(res, { person: req.params.id, hiredOn: day }, 'Saved');
}));

// Time off: my requests and those waiting for me; what asking would look like; asking, answering, calling off
router.get('/leave', [readOperationsLimiter, auth()], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/leaveRequestService').mine(req.user), 'Time off');
}));
router.post('/leave/preview', [readOperationsLimiter, auth()], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/leaveRequestService').preview(req.user, req.body || {}), 'Preview');
}));
router.post('/leave', [writeOperationsLimiter, auth()], catchAsync(async (req, res) => {
  return responsePatterns.created(res, await require('../services/leaveRequestService').ask(req.body || {}, req.user), 'Asked');
}));
router.post('/leave/:id/answer', [writeOperationsLimiter, auth()], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/leaveRequestService').answer(req.params.id, req.body || {}, req.user), 'Answered');
}));
router.post('/leave/:id/cancel', [writeOperationsLimiter, auth()], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/leaveRequestService').cancel(req.params.id, req.body || {}, req.user), 'Called off');
}));

// A shutdown on the plant's calendar booked as leave, for the groups it is charged to
router.post('/shutdowns/:id/book', [writeOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await leave.bookShutdown(req.params.id, req.body || {}, req.user), 'Booked');
}));

// Employee records: the plant's fields, and a person's record as this person may see it
router.get('/record-fields', [readOperationsLimiter, auth()], catchAsync(async (req, res) => {
  return responsePatterns.success(res, { fields: await records.fields() }, 'Record fields');
}));
router.put('/record-fields', [writeOperationsLimiter, auth(['EDIT_HR_RECORDS'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, { fields: await records.setFields(req.body?.fields, req.user) }, 'Saved');
}));
router.get('/people/:id/record', [readOperationsLimiter, auth()], catchAsync(async (req, res) => {
  const record = await records.read(req.params.id, req.user);
  // Opening someone else's record is logged
  if (String(req.params.id) !== String(req.user.id)) auditLog(req, { action: 'VIEW', category: 'user', entityType: 'EmployeeRecord', entityId: req.params.id });
  return responsePatterns.success(res, record, 'Record');
}));
router.put('/people/:id/record', [writeOperationsLimiter, auth(['EDIT_HR_RECORDS'])], catchAsync(async (req, res) => {
  const record = await records.write(req.params.id, req.body || {}, req.user);
  auditLog(req, { action: 'UPDATE', category: 'user', entityType: 'EmployeeRecord', entityId: req.params.id });
  return responsePatterns.success(res, record, 'Saved');
}));
// What a leaver is owed or owes
router.get('/people/:id/owed', [readOperationsLimiter, auth(['VIEW_LEAVE_BALANCES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, { owed: await records.owed(req.params.id) }, 'Owed');
}));

// Payroll: a pay period's hours by pay code, and closing it once sent
router.get('/payroll', [readOperationsLimiter, auth(['EXPORT_PAYROLL'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/payrollService').exportOf(req.query.day || require('../config/timezone.config').plantToday()), 'Payroll');
}));
router.post('/payroll/close', [writeOperationsLimiter, auth(['EXPORT_PAYROLL'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/payrollService').close(req.body?.day, req.user), 'Closed');
}));
// Who is off, and absence by month
router.get('/off', [readOperationsLimiter, authAny(['VIEW_SHIFT_REPORTS', 'VIEW_LEAVE_BALANCES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, { off: await require('../services/payrollService').whoIsOff(req.query.from, req.query.to, req.user) }, 'Who is off');
}));
router.get('/absence-by-month', [readOperationsLimiter, auth(['VIEW_LEAVE_BALANCES'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, { months: await require('../services/payrollService').byMonth(req.query.months, req.user) }, 'Absence by month');
}));

// Attendance points: a person's own, someone else's with the permission, and taking one back
router.get('/points/me', [readOperationsLimiter, auth()], catchAsync(async (req, res) => {
  const points = require('../services/attendancePointService');
  return responsePatterns.success(res, { ...(await points.live(req.user.id)), all: await points.all(req.user.id) }, 'My points');
}));
router.get('/people/:id/points', [readOperationsLimiter, auth(['VIEW_ATTENDANCE_POINTS'])], catchAsync(async (req, res) => {
  const points = require('../services/attendancePointService');
  await leave.personOf(req.params.id);
  return responsePatterns.success(res, { ...(await points.live(req.params.id)), all: await points.all(req.params.id) }, 'Points');
}));
router.post('/points/:id/take-back', [writeOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await require('../services/attendancePointService').takeBack(req.params.id, req.body?.why, req.user), 'Taken back');
}));

router.post('/openings', [writeOperationsLimiter, auth(['MANAGE_LEAVE'])], catchAsync(async (req, res) => {
  return responsePatterns.success(res, await leave.openings(req.body?.rows, { check: req.body?.check === true }, req.user), 'Opening balances');
}));

module.exports = router;
