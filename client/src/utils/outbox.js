// client/src/utils/outbox.js
// What a person sent while the network was down: a report or a check's answers, held in this
// browser and sent when the server answers again (hooks/useOutbox.js), shown plainly as "not
// sent" until then (HeldStrip). Each held thing belongs to the person who made it: it is
// sent only while they are signed in here. It carries a key (the X-Client-Key header) so a
// thing that reached the server once is not counted twice (the server's utils/clientKey.js).

import apiClient from './apiClient';

const STORAGE_KEY = 'staysolved.outbox';
const CHANGED = 'staysolved:outbox';

/** A key for one thing sent: random, and made without crypto.randomUUID (missing on plain http) */
export const newKey = () => {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
};

/** The server did not answer: no answer at all, or the gateway in front of it said it is not there */
export const noNetwork = error => Boolean(error) && (!error.status || [502, 503, 504].includes(error.status));

const readAll = () => {
  try { return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]'); } catch (error) { return []; }
};
const writeAll = (items) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event(CHANGED));
    return true;
  } catch (error) {
    return false;
  }
};

/** What a person has held here, oldest first */
export const heldBy = personId => readAll().filter(item => item.by === String(personId));

/** Run fn each time what is held changes; returns the function that stops it */
export const onHeldChange = (fn) => {
  window.addEventListener(CHANGED, fn);
  window.addEventListener('storage', fn);
  return () => { window.removeEventListener(CHANGED, fn); window.removeEventListener('storage', fn); };
};

const asDataUrl = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

/** A form's fields and its files, as something that can be kept: { body, files } */
export async function fromFormData(formData) {
  const body = {};
  const files = [];
  for (const [field, value] of formData.entries()) {
    if (typeof value === 'string') body[field] = field in body ? [].concat(body[field], value) : value;
    else files.push({ field, name: value.name, type: value.type, data: await asDataUrl(value) });
  }
  return { body, files };
}

/**
 * Hold something that could not be sent.
 * @param {{ key, by, kind: 'report' | 'answers', title, method, url, body, files?, form? }} item
 *   form: send it as a form (a report), not as JSON
 * @returns {{ held: boolean, photosLeft: boolean }} photosLeft: it was kept without its photos (no room for them)
 */
export function hold(item) {
  const entry = { ...item, by: String(item.by), at: new Date().toISOString(), files: item.files || [], state: 'waiting', why: '' };
  const others = readAll().filter(one => one.key !== entry.key);
  if (writeAll([...others, entry])) return { held: true, photosLeft: false };
  // No room for its photos: it is kept without them
  if (entry.files.length && writeAll([...others, { ...entry, files: [], photosLeft: true }])) return { held: true, photosLeft: true };
  return { held: false, photosLeft: false };
}

/** Take one thing out of what is held */
export const drop = key => writeAll(readAll().filter(item => item.key !== key));

const blobOf = async file => (await fetch(file.data)).blob();

/**
 * Send one held thing. It is taken out once the server has it; where the server cannot be
 * reached it stays waiting; where the server refuses it, it stays with the server's reason.
 * @returns {Promise<'sent' | 'waiting' | 'refused'>}
 */
export async function send(item) {
  let data = item.body;
  if (item.form) {
    data = new FormData();
    Object.entries(item.body || {}).forEach(([field, value]) => [].concat(value).forEach(one => data.append(field, one)));
    for (const file of item.files || []) data.append(file.field, await blobOf(file), file.name);
  }
  try {
    await apiClient.request({ method: item.method, url: item.url, data, headers: { 'X-Client-Key': item.key } });
    drop(item.key);
    return 'sent';
  } catch (error) {
    const status = error?.response?.status;
    if (!status || [502, 503, 504].includes(status)) return 'waiting';
    writeAll(readAll().map(one => (one.key === item.key ? { ...one, state: 'refused', why: error.response?.data?.message || '' } : one)));
    return 'refused';
  }
}
