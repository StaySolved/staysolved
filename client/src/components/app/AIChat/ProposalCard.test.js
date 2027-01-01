// client/src/components/app/AIChat/ProposalCard.test.js
// The button on each of Merlin's suggestion cards opens a page the app has. They used to
// set a "#/..." address the app never reads, so every one of them did nothing.

import React from 'react';

import { declaredPages } from '../../../testUtils/declared';
import { createScreen } from '../../../testUtils/screen';
import { PROPOSAL_TYPES } from '../../../utils/aiChatConstants';
import ProposalCard from './ProposalCard';

const pagePaths = declaredPages().map(page => page.path);

let screen;

beforeEach(() => {
  screen = createScreen();
});

afterEach(() => screen.close());

describe('a suggestion card from Merlin', () => {
  it.each([
    ['a PM task', { proposalType: PROPOSAL_TYPES.PM_TASK, title: 'Check the infeed guide', frequency: 'weekly' }, 'Open PM', '/pm', ''],
    ['an issue update', { proposalType: PROPOSAL_TYPES.ISSUE_UPDATE, issueId: 'i1', lineId: 'm1', suggestedAction: 'Add a note' }, 'Open it on the board', '/dashboard', '?line=m1'],
    ['a safety action', { proposalType: PROPOSAL_TYPES.SAFETY_ACTION, incidentNumber: 'INC-1' }, 'Open Safety', '/safety', ''],
    ['a training', { proposalType: PROPOSAL_TYPES.TRAINING_ASSIGNMENT, trainingTitle: 'Lockout' }, 'Open Training', '/training', '']
  ])('for %s opens a page the app has', (name, proposal, button, pathname, search) => {
    screen.show(<ProposalCard proposal={proposal} />, { route: '/ai-chat' });
    expect(pagePaths).toContain(pathname);
    screen.click(screen.button(button));
    expect(screen.location()).toMatchObject({ pathname, search });
  });

  it('offers no button for an issue it could not find', () => {
    screen.show(<ProposalCard proposal={{ proposalType: PROPOSAL_TYPES.ISSUE_UPDATE, issueId: 'gone', suggestedAction: 'Add a note' }} />);
    expect(screen.text()).toContain('Add a note');
    expect(screen.container.querySelector('button')).toBeNull();
  });
});
