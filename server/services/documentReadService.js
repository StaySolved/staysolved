// services/documentReadService.js
// Document control's approval and "read and understood":
//   - where the plant's rule approveDocuments is on, a new revision waits for someone else who
//     may approve documents; the version before stays the one in use until it is approved;
//   - a document says which roles must read it; each of their people says they read and
//     understood the version in use, and a new revision asks them again. What a person still
//     has to read shows in "Waiting for me".

const mongoose = require('mongoose');
const AssetDocument = require('../models/AssetDocument');
const DocumentRead = require('../models/DocumentRead');
const { APIError } = require('../utils/APIError');

const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));
const found = async (id) => {
  const document = isId(id) && await AssetDocument.findOne({ _id: id, deletedAt: null });
  if (!document) throw APIError.notFound('Document not found');
  return document;
};
const chainOf = document => ({ $or: [{ _id: document.parentDocument || document._id }, { parentDocument: document.parentDocument || document._id }], deletedAt: null });

/** Whether a new revision waits for approval: the plant's rule */
const approvalNeeded = async () => (await require('./ruleService').get('approveDocuments')) === true;

/**
 * Approve a revision that waits: it becomes the one in use, and the one in use before it is
 * not. Not by the person who uploaded it.
 * @returns {Promise<{ approved: object, before: object|null }>}
 */
async function approve(id, user) {
  const document = await found(id);
  if (!document.approval?.waiting) throw APIError.conflict('This version does not wait for approval', { reason: 'NOT_WAITING' });
  if (String(document.uploadedBy) === String(user.id)) throw APIError.forbidden('Someone other than the person who uploaded it approves it');
  const before = await AssetDocument.findOne({ ...chainOf(document), isLatestVersion: true, _id: { $ne: document._id } });
  if (before) {
    before.isLatestVersion = false;
    await before.save();
  }
  document.isLatestVersion = true;
  document.approval = { waiting: false, by: user.id, at: new Date() };
  await document.save();
  return { approved: document, before };
}

/** Say which roles must read it: kept on every version of the document */
async function setMustRead(id, roleIds) {
  const document = await found(id);
  const ids = (Array.isArray(roleIds) ? roleIds : []).filter(isId);
  const known = await require('../models/Role').find({ _id: { $in: ids }, deletedAt: null }).select('_id').lean();
  if (known.length !== ids.length) throw APIError.validation('Pick the roles from the plant\'s roles');
  await AssetDocument.updateMany(chainOf(document), { $set: { mustRead: known.map(role => role._id) } });
  return AssetDocument.findById(document._id).lean();
}

/** The person read and understood this version (the one in use) */
async function read(id, user) {
  const document = await found(id);
  if (!document.isLatestVersion) throw APIError.conflict('This is not the version in use: read the one in use', { reason: 'NOT_IN_USE' });
  await DocumentRead.updateOne({ document: document._id, person: user.id }, { $setOnInsert: { name: user.name, at: new Date() } }, { upsert: true });
  return DocumentRead.findOne({ document: document._id, person: user.id }).lean();
}

/** The versions in use the person must read and has not said they read */
async function toRead(user) {
  const me = await require('../models/User').findById(user.id).select('dynamicRole additionalRoles').lean();
  const roles = [me?.dynamicRole, ...(me?.additionalRoles || [])].filter(Boolean);
  if (!roles.length) return [];
  const asked = await AssetDocument.find({ deletedAt: null, isLatestVersion: true, mustRead: { $in: roles } }).select('title version category').lean();
  if (!asked.length) return [];
  const done = new Set((await DocumentRead.find({ person: user.id, document: { $in: asked.map(one => one._id) } }).select('document').lean()).map(one => String(one.document)));
  return asked.filter(one => !done.has(String(one._id)));
}

/** Who read a version: [{ name, at }] */
const readers = id => (isId(id) ? DocumentRead.find({ document: new mongoose.Types.ObjectId(String(id)) }).select('person name at').sort({ at: 1 }).lean() : []);

module.exports = { approvalNeeded, approve, setMustRead, read, toRead, readers };
