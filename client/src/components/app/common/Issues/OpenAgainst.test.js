// client/src/components/app/common/Issues/OpenAgainst.test.js
// What is open against an issue's problem on its line, each with its owner or "nobody",
// read with "seen before" on the issue.

import React from 'react';

import { createScreen, fakeServer } from '../../../../testUtils/screen';
import { SeenBeforeForIssue } from './SeenBefore';

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());
const lines = () => [...document.querySelectorAll('[data-against]')].map(item => [item.dataset.against, item.textContent]);

describe('open against a problem', () => {
  it('lists a temporary fix, an action and a PM suggestion, with who owns each or nobody', async () => {
    fakeServer({
      'GET /lines/:id/issues/:issue/seen-before': {
        seenBefore: null,
        temporaryFix: null,
        openAgainst: [
          { kind: 'temporary', what: 'a new guide rail. ', since: '2026-11-20T10:00:00.000Z', by: ['Luis Ortega'], owner: null },
          { kind: 'action', what: 'Order a guide rail', owner: 'Dan Brooks', due: '2026-12-05', parked: false },
          { kind: 'pm', what: 'Worn infeed guide', times: 4, owner: null }
        ]
      }
    });
    screen.show(<SeenBeforeForIssue lineId="m1" issueId="i1" />);
    await screen.settle();
    const said = lines();
    expect(said[0]).toEqual(['temporary', expect.stringMatching(/^A temporary fix in place since .*, by Luis Ortega\. It needs: a new guide rail\. Owner: nobody\.$/)]);
    expect(said[1]).toEqual(['action', expect.stringMatching(/^Action: Order a guide rail, due .*\. Owner: Dan Brooks\.$/)]);
    expect(said[2]).toEqual(['pm', 'A PM task is suggested: Worn infeed guide was fixed 4 times on this line lately, counting every problem. Owner: nobody.']);
  });

  it('shows nothing where nothing is open', async () => {
    fakeServer({ 'GET /lines/:id/issues/:issue/seen-before': { seenBefore: null, temporaryFix: null, openAgainst: [] } });
    screen.show(<SeenBeforeForIssue lineId="m1" issueId="i1" />);
    await screen.settle();
    expect(document.querySelector('[data-testid="open-against"]')).toBeNull();
  });
});
