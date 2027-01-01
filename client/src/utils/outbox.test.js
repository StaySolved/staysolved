// client/src/utils/outbox.test.js
// What is held while the network is down: kept per person, sent with its key, taken out
// once the server has it, kept waiting while it cannot be reached, kept with the reason
// where the server refuses it, and kept without its photos where there is no room.

import { fakeServer, refuse } from '../testUtils/screen';
import { drop, fromFormData, heldBy, hold, newKey, noNetwork, send } from './outbox';

const down = () => { throw new Error('Network Error'); };
afterEach(() => { window.localStorage.clear(); });

describe('the outbox', () => {
  it('knows when the server did not answer, and makes keys the server takes', () => {
    expect(noNetwork({ status: undefined })).toBe(true);
    expect(noNetwork({ status: 502 })).toBe(true);
    expect(noNetwork({ status: 400 })).toBe(false);
    expect(noNetwork(null)).toBe(false);
    expect(newKey()).toMatch(/^[0-9a-f]{32}$/);
    expect(newKey()).not.toBe(newKey());
  });

  it('keeps a form\'s fields and files, each person\'s apart', async () => {
    const form = new FormData();
    form.append('description', 'Seal leak');
    form.append('qualityProductIds[0]', 'x1');
    form.append('images', new File(['abc'], 'leak.jpg', { type: 'image/jpeg' }));
    const { body, files } = await fromFormData(form);
    expect(body).toEqual({ description: 'Seal leak', 'qualityProductIds[0]': 'x1' });
    expect(files).toEqual([{ field: 'images', name: 'leak.jpg', type: 'image/jpeg', data: expect.stringMatching(/^data:image\/jpeg;base64,/) }]);
    expect(hold({ key: 'k1', by: 'u1', kind: 'report', title: 'Line 1: Seal leak', form: true, method: 'post', url: '/lines/m1/issues', body, files })).toEqual({ held: true, photosLeft: false });
    hold({ key: 'k2', by: 'u2', kind: 'answers', title: 'Oven check', method: 'put', url: '/checks/c1/answers', body: { answers: { zone: 190 } } });
    expect(heldBy('u1').map(item => item.key)).toEqual(['k1']);
    expect(heldBy('u2').map(item => item.key)).toEqual(['k2']);
    expect(heldBy('u1')[0]).toMatchObject({ state: 'waiting', at: expect.any(String) });
    drop('k1');
    expect(heldBy('u1')).toEqual([]);
  });

  it('keeps a report without its photos where there is no room for them', () => {
    const real = Storage.prototype.setItem;
    // (room for a small one only)
    Storage.prototype.setItem = function setItem(key, value) { if (value.length > 400) throw new Error('QuotaExceededError'); return real.call(this, key, value); };
    try {
      const said = hold({ key: 'k3', by: 'u1', kind: 'report', title: 'Line 1', form: true, method: 'post', url: '/lines/m1/issues', body: { description: 'Jam' }, files: [{ field: 'images', name: 'a.jpg', type: 'image/jpeg', data: `data:image/jpeg;base64,${'A'.repeat(1000)}` }] });
      expect(said).toEqual({ held: true, photosLeft: true });
    } finally {
      Storage.prototype.setItem = real;
    }
    expect(heldBy('u1')[0]).toMatchObject({ files: [], photosLeft: true });
  });

  it('sends with its key: taken out when sent, waiting while the server is down, kept with the reason when refused', async () => {
    hold({ key: 'k4', by: 'u1', kind: 'answers', title: 'Oven check', method: 'put', url: '/checks/c1/answers', body: { answers: { zone: 190 } } });
    let server = fakeServer({ 'PUT /checks/:id/answers': down });
    expect(await send(heldBy('u1')[0])).toBe('waiting');
    expect(heldBy('u1')).toHaveLength(1);
    server = fakeServer({ 'PUT /checks/:id/answers': refuse(409, 'CONFLICT', {}, 'This check is done') });
    expect(await send(heldBy('u1')[0])).toBe('refused');
    expect(heldBy('u1')[0]).toMatchObject({ state: 'refused', why: 'This check is done' });
    server = fakeServer({ 'PUT /checks/:id/answers': { _id: 'c1' } });
    expect(await send(heldBy('u1')[0])).toBe('sent');
    expect(server.sent('PUT', '/checks/c1/answers')[0]).toMatchObject({ body: { answers: { zone: 190 } }, headers: expect.objectContaining({ 'X-Client-Key': 'k4' }) });
    expect(heldBy('u1')).toEqual([]);
  });

  it('sends a held report as a form, its photos with it', async () => {
    hold({ key: 'k5', by: 'u1', kind: 'report', title: 'Line 1: Seal leak', form: true, method: 'post', url: '/lines/m1/issues', body: { description: 'Seal leak' }, files: [{ field: 'images', name: 'leak.jpg', type: 'image/jpeg', data: 'data:image/jpeg;base64,YWJj' }] });
    const server = fakeServer({ 'POST /lines/:id/issues': { _id: 'i9' } });
    expect(await send(heldBy('u1')[0])).toBe('sent');
    const sent = server.sent('POST', '/lines/m1/issues')[0];
    expect(sent.body.description).toBe('Seal leak');
    expect(sent.body.images).toBeInstanceOf(Blob);
  });
});
