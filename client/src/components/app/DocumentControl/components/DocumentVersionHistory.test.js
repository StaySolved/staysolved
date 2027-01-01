// client/src/components/app/DocumentControl/components/DocumentVersionHistory.test.js
// A document's versions: one waiting for approval is approved by someone else who may; the
// version in use is read and understood, and shows who read it.

import React from 'react';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import DocumentVersionHistory from './DocumentVersionHistory';

const inUse = { _id: 'v1', title: 'Wrapper lockout', version: 1, isLatestVersion: true, approval: { waiting: false }, uploadedBy: { _id: 'u5', name: 'Grace Kim' }, mustRead: [], createdAt: '2026-11-20T10:00:00.000Z' };
const waiting = { _id: 'v2', title: 'Wrapper lockout', version: 2, isLatestVersion: false, approval: { waiting: true }, uploadedBy: { _id: 'u5', name: 'Grace Kim' }, createdAt: '2026-11-28T10:00:00.000Z' };
const show = user => screen.show(<DocumentVersionHistory isOpen onClose={() => {}} documentId="v1" documentTitle="Wrapper lockout" user={user} />);

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('a document\'s versions', () => {
  it('a revision waiting for approval is approved by someone else who may', async () => {
    const server = fakeServer({ 'GET /documents/documents/:id/versions': [waiting, inUse], 'GET /documents/documents/:id/readers': { readers: [] }, 'POST /documents/documents/:id/approve': { ...waiting, isLatestVersion: true } });
    show({ id: 'u9', name: 'Dan Brooks', permissions: ['VIEW_DOCUMENTS', 'APPROVE_DOCUMENTS'] });
    await screen.settle();
    expect(document.querySelector('[data-waiting]').textContent).toBe('Waiting for approval');
    screen.click(screen.button('Approve'));
    await screen.settle();
    expect(server.sent('POST', '/documents/documents/v2/approve')).toHaveLength(1);
  });

  it('is not approved by the person who uploaded it', async () => {
    fakeServer({ 'GET /documents/documents/:id/versions': [waiting, inUse], 'GET /documents/documents/:id/readers': { readers: [] } });
    show({ id: 'u5', name: 'Grace Kim', permissions: ['VIEW_DOCUMENTS', 'APPROVE_DOCUMENTS'] });
    await screen.settle();
    expect(screen.button('Approve')).toBeUndefined();
  });

  it('the version in use is read and understood, and says who read it', async () => {
    const server = fakeServer({
      'GET /documents/documents/:id/versions': [inUse],
      'GET /documents/documents/:id/readers': { readers: [{ person: 'u7', name: 'Ana Ruiz', at: '2026-11-21T10:00:00.000Z' }] },
      'POST /documents/documents/:id/read': { person: 'u8' }
    });
    show({ id: 'u8', name: 'Ben Ito', permissions: ['VIEW_DOCUMENTS'] });
    await screen.settle();
    expect(document.querySelector('[data-readers]').textContent).toBe('Read by Ana Ruiz.');
    screen.click(screen.button('Read and understood'));
    await screen.settle();
    expect(server.sent('POST', '/documents/documents/v1/read')).toHaveLength(1);
  });
});
