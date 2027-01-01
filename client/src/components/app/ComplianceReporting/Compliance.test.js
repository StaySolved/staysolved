// client/src/components/app/ComplianceReporting/Compliance.test.js
// Security and records: an access review says what each row is (a person with no sign-in, a
// token and whom it acts as, a tablet), the rules it names each say what the app does and
// what the plant must still do, and the encryption card claims only what the server saw.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import { AccessReviewsTab } from './components/AccessReviewsTab';
import { RulesTab } from './components/RulesTab';
import { IncidentsTab } from './components/IncidentsTab';
import { EncryptionStatus } from './components/EncryptionStatus';

const reviews = {
  reviewDashboard: { byStatus: {}, total: 3 }, reviewPagination: { pages: 1 }, dormantAccounts: [], excessivePrivileges: [],
  fetchAccessReviews: () => {}, showInitiateForm: false, setShowInitiateForm: () => {}, initiateForm: {}, setInitiateForm: () => {},
  handleInitiateReview: () => {}, reviewDecision: {}, setReviewDecision: () => {}, handleReviewDecision: () => {}, setShowSignatureModal: () => {},
  reviewList: [
    { _id: 'a', subject: { kind: 'person' }, reviewedUserName: 'Temp worker', reviewPeriod: 'Q4', status: 'pending', decision: 'pending', accessSnapshot: { noSignIn: true, primaryRole: { name: 'Operator' }, permissionCount: 4 } },
    { _id: 'b', subject: { kind: 'token' }, reviewedUserName: 'Weekly spreadsheet', reviewPeriod: 'Q4', status: 'pending', decision: 'pending', accessSnapshot: { tokenKind: 'api', actsAs: 'Maria Lopez' } },
    { _id: 'c', subject: { kind: 'tablet' }, reviewedUserName: 'Packing tablet', reviewPeriod: 'Q4', status: 'pending', decision: 'pending', accessSnapshot: { place: 'Packing' } }
  ]
};

let screen;
beforeEach(() => { screen = createScreen(); fakeServer({}); });
afterEach(() => screen.close());

describe('security and records', () => {
  it('says what each row of an access review is', () => {
    screen.show(<AccessReviewsTab reviews={reviews} loading={false} canManage canConductAccessReviews />);
    const text = screen.text();
    expect(text).toContain('Temp worker · no sign-in');
    expect(text).toContain('Token: Weekly spreadsheet (the numbers out)');
    expect(text).toContain('Acts as Maria Lopez');
    expect(text).toContain('Tablet: Packing tablet');
  });

  it('names its rules with what the app does and what the plant must still do, and claims no more', () => {
    screen.show(<RulesTab />);
    expect([...document.querySelectorAll('[data-rule]')].map(one => one.getAttribute('data-rule'))).toEqual(['part11', 'tisax', 'iatf']);
    expect(screen.text()).toContain('It does not make a plant meet any of them');
    expect(screen.text()).not.toMatch(/\bcompliant\b/i);
  });

  it('says what the server saw of its encryption, and "Not known" for what it could not see', () => {
    const rows = encryptionStatus => {
      screen.show(<EncryptionStatus encryptionStatus={encryptionStatus} />);
      const text = screen.text();
      return ['Encrypted connection', 'HTTPS', 'HSTS', 'Lowest TLS version'].map(label => text.match(new RegExp(`${label}(On|Off|Not seen|Not known)`))?.[1]);
    };
    const unseen = { encryptionAtRest: null };
    // A plant on its own network, over plain http
    expect(rows({ database: { ...unseen, tlsEnabled: false }, fileStorage: { ...unseen, provider: 'disk' }, transport: { httpsEnabled: false, tlsVersion: null, hsts: false }, application: {} }))
      .toEqual(['Off', 'Not seen', 'Not seen', 'Not known']);
    expect(screen.text().match(/Encrypted where it is storedNot known/g)).toHaveLength(2);
    expect(screen.text()).toContain("On this server's disk");
    // Behind HTTPS, on Atlas and S3
    expect(rows({ database: { ...unseen, tlsEnabled: true }, fileStorage: { ...unseen, provider: 's3' }, transport: { httpsEnabled: true, tlsVersion: null, hsts: true }, application: {} }))
      .toEqual(['On', 'On', 'On', 'Not known']);
    expect(screen.text()).toContain('In S3-compatible storage');
  });

  it('works a security incident: acknowledged, then resolved with its cause and what was done', async () => {
    const server = fakeServer({
      'GET /security-incidents': { incidents: [
        { _id: 'i1', incidentNumber: 'SI-0001', title: 'Many failed sign-ins', priority: 'critical', status: 'open', createdAt: '2026-11-28T10:00:00.000Z' },
        { _id: 'i2', incidentNumber: 'SI-0002', title: 'Refused requests', priority: 'high', status: 'acknowledged', createdAt: '2026-11-28T11:00:00.000Z' }
      ] }
    });
    screen.show(<IncidentsTab canManage />);
    await screen.settle();
    screen.click(screen.button('Acknowledge'));
    await screen.settle();
    expect(server.sent('PUT', '/security-incidents/i1/acknowledge')).toHaveLength(1);
    screen.click(screen.button('Say how it was resolved'));
    expect(screen.button('Save').disabled).toBe(true);
    screen.type(screen.field('What caused it'), 'A badge PIN was guessed');
    screen.type(screen.field('What was done (a line each)'), 'Reset the PIN\nLocked the account for an hour');
    screen.click(screen.button('Save'));
    await screen.settle();
    expect(server.sent('PUT', '/security-incidents/i2/resolve')[0].body).toEqual({ rootCause: 'A badge PIN was guessed', remediationSteps: ['Reset the PIN', 'Locked the account for an hour'], preventiveMeasures: '' });
  });
});

