// utils/fileStorage.js
// Where uploaded files go, decided by which settings are filled in:
//   - Cloudinary (CLOUDINARY_CLOUD_NAME, _API_KEY and _API_SECRET): files live there and
//     are shown from Cloudinary's addresses.
//   - S3-compatible storage (S3_BUCKET): AWS S3, or with S3_ENDPOINT Cloudflare R2,
//     Backblaze B2, Wasabi, MinIO and the like. The bucket stays private: this server
//     reads the files and serves them.
//   - Otherwise the server's own disk (UPLOADS_DIR, default server/uploads), so a
//     self-hosted install needs nothing but MongoDB.
// Files on disk and on S3 have the same id (uploads/<folder>/<name>) and the same address
// (/uploads/<folder>/<name>, served by serveUploads in app.js), so an install moves
// between the two by copying the files across; nothing in the database changes.
//
// Every kind is a multer storage engine and gives each file the same fields:
//   path      - the address to show it (a Cloudinary URL, or /uploads/<folder>/<name>)
//   filename  - the id to delete it with (a Cloudinary public id, or uploads/<folder>/<name>)
//   size, secure_url, public_id
// Photos on disk and S3 are turned upright, shrunk to the same size Cloudinary makes them,
// and saved without their metadata (EXIF, including GPS location).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cloudinary = require('cloudinary').v2;
const { logger } = require('./errorHandler');
const { IMAGE_MAX_WIDTH, IMAGE_MAX_HEIGHT, IMAGE_CROP_MODE } = require('../constants/fileLimits');

const UPLOADS_URL = '/uploads';
const ID_PREFIX = 'uploads/';

// Each folder and file name: letters, digits, dots, dashes and underscores, never starting
// with a dot, so a stored path can't climb out of its folder or name a hidden file
const SAFE_PATH = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;

/** The folder files are saved in when neither Cloudinary nor S3 is set up */
const uploadsDir = () => path.resolve(process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads'));

const isCloudinaryConfigured = () => !!(process.env.CLOUDINARY_CLOUD_NAME
  && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);

/** 'cloudinary', 's3' or 'disk' */
function storageKind() {
  if (isCloudinaryConfigured()) return 'cloudinary';
  if (process.env.S3_BUCKET) return 's3';
  return 'disk';
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true
  });
}

// ─── S3 ──────────────────────────────────────────────────────────────

let s3 = null;
let s3Settings = '';

/** The S3 client for the current settings (made again if they change, as in tests) */
function s3Client() {
  const { S3_REGION, S3_ENDPOINT, S3_FORCE_PATH_STYLE, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  const settings = JSON.stringify([S3_REGION, S3_ENDPOINT, S3_FORCE_PATH_STYLE, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY]);
  if (!s3 || settings !== s3Settings) {
    const { S3Client } = require('@aws-sdk/client-s3');
    s3 = new S3Client({
      region: S3_REGION || 'us-east-1',
      endpoint: S3_ENDPOINT || undefined,
      forcePathStyle: S3_FORCE_PATH_STYLE === 'true',
      // Without keys the SDK uses the server's own AWS credentials (an IAM role, for example)
      credentials: S3_ACCESS_KEY_ID ? { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY } : undefined,
      // Checksums only where S3 requires them: several S3-compatible services refuse the newer ones
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED'
    });
    s3Settings = settings;
  }
  return s3;
}

/** The object key for a path under uploads/, inside S3_PREFIX when it's set */
function s3Key(relative) {
  const prefix = (process.env.S3_PREFIX || '').replace(/^\/+|\/+$/g, '');
  return prefix ? `${prefix}/${relative}` : relative;
}

const s3Command = (name, relative, extra = {}) => {
  const commands = require('@aws-sdk/client-s3');
  return s3Client().send(new commands[name]({ Bucket: process.env.S3_BUCKET, Key: s3Key(relative), ...extra }));
};

const isMissing = error => error?.name === 'NoSuchKey' || error?.name === 'NotFound'
  || error?.$metadata?.httpStatusCode === 404;

// ─── Disk and S3 ─────────────────────────────────────────────────────

/** The checked path under uploads/ (<folder>/<name>) of an id or address, or null */
function relativePath(idOrUrl) {
  if (typeof idOrUrl !== 'string') return null;
  let relative;
  if (idOrUrl.startsWith(ID_PREFIX)) relative = idOrUrl.slice(ID_PREFIX.length);
  else if (idOrUrl.startsWith(`${UPLOADS_URL}/`)) relative = idOrUrl.slice(UPLOADS_URL.length + 1);
  else return null;
  try {
    relative = decodeURIComponent(relative);
  } catch {
    return null;
  }
  return SAFE_PATH.test(relative) ? relative : null;
}

/** The file on disk for a checked relative path, or null if it would fall outside the folder */
function diskPath(relative) {
  const root = uploadsDir();
  const full = path.resolve(root, relative);
  return full.startsWith(root + path.sep) ? full : null;
}

async function saveFile(relative, buffer) {
  if (storageKind() === 's3') {
    await s3Command('PutObjectCommand', relative, { Body: buffer });
    return;
  }
  const target = diskPath(relative);
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  await fs.promises.writeFile(target, buffer);
}

async function loadFile(relative) {
  if (storageKind() === 's3') {
    const object = await s3Command('GetObjectCommand', relative);
    return Buffer.from(await object.Body.transformToByteArray());
  }
  return fs.promises.readFile(diskPath(relative));
}

async function removeFile(relative) {
  if (storageKind() === 's3') {
    await s3Command('DeleteObjectCommand', relative);
    return;
  }
  await fs.promises.unlink(diskPath(relative));
}

// ─── Uploading ───────────────────────────────────────────────────────

const newName = prefix => `${prefix}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

// Photo formats kept as they are; anything else is saved as JPEG
const IMAGE_FORMATS = { 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

const readStream = stream => new Promise((resolve, reject) => {
  const chunks = [];
  stream.on('data', chunk => chunks.push(chunk));
  stream.on('error', reject);
  stream.on('end', () => resolve(Buffer.concat(chunks)));
});

function uploadToCloudinary(file, { folder, name, kind }, cb) {
  configureCloudinary();
  const upload = cloudinary.uploader.upload_stream(kind === 'raw'
    ? { folder, public_id: name, resource_type: 'raw' }
    : {
      folder,
      public_id: name,
      allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
      transformation: [{ width: IMAGE_MAX_WIDTH, height: IMAGE_MAX_HEIGHT, crop: IMAGE_CROP_MODE }]
    }, (error, result) => {
    if (error) return cb(error);
    return cb(null, {
      path: result.secure_url, filename: result.public_id, size: result.bytes,
      secure_url: result.secure_url, public_id: result.public_id
    });
  });
  file.stream.pipe(upload);
}

async function uploadToServer(file, { folder, name, kind }) {
  let buffer = await readStream(file.stream);
  let extension = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '');
  if (kind === 'image') {
    const sharp = require('sharp');
    const format = IMAGE_FORMATS[file.mimetype] || 'jpeg';
    try {
      buffer = await sharp(buffer, { animated: format === 'gif' })
        .rotate()
        .resize({ width: IMAGE_MAX_WIDTH, height: IMAGE_MAX_HEIGHT, fit: 'inside', withoutEnlargement: true })
        .toFormat(format)
        .toBuffer();
    } catch (error) {
      // A file that says it is a picture and isn't one (damaged, or something else renamed):
      // the person's mistake to fix, not a server error
      const { APIError } = require('./APIError');
      throw APIError.validation('That file could not be read as a picture. Try another photo.');
    }
    extension = format === 'jpeg' ? '.jpg' : `.${format}`;
  }
  const relative = `${folder}/${name}${extension}`;
  if (!SAFE_PATH.test(relative)) throw new Error('Invalid file name');
  await saveFile(relative, buffer);
  const url = `${UPLOADS_URL}/${relative}`;
  return {
    path: url, filename: `${ID_PREFIX}${relative}`, size: buffer.length,
    secure_url: url, public_id: `${ID_PREFIX}${relative}`
  };
}

/**
 * A multer storage engine.
 * @param {Object} options
 * @param {string} options.folder - Cloudinary folder, or the folder under uploads/
 * @param {string} options.prefix - start of each file's name
 * @param {'image'|'raw'} [options.kind] - photos are resized; raw files (PDFs, text) are kept as sent
 */
function createStorage({ folder, prefix, kind = 'image' }) {
  return {
    _handleFile(req, file, cb) {
      const target = { folder, name: newName(prefix), kind };
      if (storageKind() === 'cloudinary') return uploadToCloudinary(file, target, cb);
      return uploadToServer(file, target).then(info => cb(null, info), cb);
    },

    _removeFile(req, file, cb) {
      deleteStoredFile(file.filename, 'upload-rollback').then(() => cb(null), cb);
    }
  };
}

// ─── Deleting, reading and serving ───────────────────────────────────

/**
 * Delete a stored file by its id (a Cloudinary public id or uploads/<folder>/<name>).
 * @returns {Promise<boolean>} true when it was deleted
 */
async function deleteStoredFile(id, context = 'file') {
  if (!id) return false;
  if (typeof id === 'string' && id.startsWith(ID_PREFIX)) {
    const relative = relativePath(id);
    if (!relative) return false;
    try {
      await removeFile(relative);
      return true;
    } catch (error) {
      logger.warn('Stored file not deleted', { id, context, error: error.message });
      return false;
    }
  }
  if (!isCloudinaryConfigured()) return false;
  try {
    configureCloudinary();
    const result = await cloudinary.uploader.destroy(id);
    return result.result === 'ok';
  } catch (error) {
    logger.error('Failed to delete file from Cloudinary', { id, context, error: error.message });
    return false;
  }
}

/** Whether an address is one the shared storage gives: inside this server's uploads, or Cloudinary's */
function isStoredAddress(url) {
  if (typeof url !== 'string') return false;
  if (url.startsWith(`${UPLOADS_URL}/`)) return Boolean(relativePath(url));
  return /^https:\/\/res\.cloudinary\.com\/[^\s"'<>]+$/.test(url);
}

/**
 * The bytes of a stored file, from its address: /uploads/... from the disk or S3,
 * Cloudinary addresses downloaded. Other addresses are refused, so a stored address can
 * never make the server fetch something else.
 */
async function readStoredFile(url) {
  if (typeof url !== 'string') throw new Error('No file address');
  if (url.startsWith(`${UPLOADS_URL}/`)) {
    const relative = relativePath(url);
    if (!relative) throw new Error('Invalid file address');
    return loadFile(relative);
  }
  if (!/^https:\/\/res\.cloudinary\.com\//.test(url)) throw new Error('Files are read only from this server or Cloudinary');
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to fetch file: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

// Uploaded files are served as plain files that can never run as a page: no scripts, no
// sniffing. Their names are never reused, so browsers may keep them.
function setFileHeaders(res) {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.set('Cache-Control', 'private, max-age=31536000, immutable');
}

/** Express middleware for /uploads: files from the disk, or read from S3 */
function serveUploads() {
  const fromDisk = express.static(uploadsDir(), {
    dotfiles: 'deny', index: false, cacheControl: false, setHeaders: setFileHeaders
  });

  return async (req, res, next) => {
    if (storageKind() !== 's3') return fromDisk(req, res, next);
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const relative = relativePath(`${UPLOADS_URL}${req.path}`);
    if (!relative) return res.status(404).end();
    try {
      const object = await s3Command('GetObjectCommand', relative);
      setFileHeaders(res);
      res.type(path.extname(relative) || 'application/octet-stream');
      if (object.ContentLength != null) res.set('Content-Length', String(object.ContentLength));
      if (req.method === 'HEAD') {
        object.Body.destroy?.();
        return res.end();
      }
      object.Body.on('error', error => res.destroy(error));
      return object.Body.pipe(res);
    } catch (error) {
      if (isMissing(error)) return res.status(404).end();
      logger.error('Failed to read a file from S3', { key: s3Key(relative), error: error.message });
      return res.status(502).end();
    }
  };
}

module.exports = {
  createStorage,
  deleteStoredFile,
  readStoredFile,
  isStoredAddress,
  serveUploads,
  storageKind,
  isCloudinaryConfigured,
  uploadsDir,
  UPLOADS_URL
};
