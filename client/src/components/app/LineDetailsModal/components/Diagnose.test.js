// client/src/components/app/LineDetailsModal/components/Diagnose.test.js
// Walking a diagnostic tree on a call: the trees that fit are offered, each step is kept
// with the issue as it is answered, and the walks already kept are listed.

import React from 'react';

import { createScreen, fakeServer, refuse } from '../../../../testUtils/screen';
import Diagnose, { nextOf } from './Diagnose';

const tree = {
  _id: 't1', name: 'Film break', fits: 'problem',
  nodes: [
    { nodeId: 'q1', parentId: null, nodeType: 'question', label: 'Did it break right after a roll change?', order: 0, options: [{ label: 'Yes', targetNodeId: 'a1' }, { label: 'No', targetNodeId: 'c1' }] },
    { nodeId: 'a1', parentId: 'q1', nodeType: 'action', label: 'Re-thread the film.', notes: 'Check the splice tape.', order: 0, options: [] },
    { nodeId: 'a2', parentId: 'a1', nodeType: 'info', label: 'Run ten packs and watch.', order: 0, options: [] },
    { nodeId: 'c1', parentId: 'q1', nodeType: 'root_cause', label: 'Film roll defect.', order: 1, options: [] }
  ]
};
const issue = { _id: 'i1', description: 'Film break', status: 'in_progress' };

let screen;
beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

describe('where a step leads', () => {
  it('an answer leads to its target, a step with no answers to its first child, and the last step nowhere', () => {
    expect(nextOf(tree, tree.nodes[0], 'No').nodeId).toBe('c1');
    expect(nextOf(tree, tree.nodes[1]).nodeId).toBe('a2');
    expect(nextOf(tree, tree.nodes[3])).toBeNull();
  });
});

describe('a tree walked on a call', () => {
  it('offers the trees that fit, keeps each step as it is answered and finishes at the last one', async () => {
    const walks = [];
    const server = fakeServer({
      'GET /diagnostic-trees/for-issue/:id': { trees: [tree], diagnoses: [] },
      'POST /diagnostic-trees/for-issue/:id/walk': (request) => {
        walks.push(request.body);
        return { diagnoses: request.body.finished ? [{ _id: 'd1', treeName: 'Film break', name: 'Sam Patel', endedAt: '2026-11-27T15:00:00.000Z', outcome: { label: 'Run ten packs and watch.' }, steps: request.body.steps }] : [] };
      }
    });
    screen.show(<Diagnose issue={issue} onClose={() => {}} />);
    await screen.settle();
    expect(screen.text()).toContain('Pick a tree to walk:');
    screen.click(screen.button('Film break'));
    expect(screen.text()).toContain('Film break, step 1');
    expect(screen.text()).toContain('Did it break right after a roll change?');
    screen.click(screen.button('Yes'));
    await screen.settle();
    expect(screen.text()).toContain('Re-thread the film.');
    expect(screen.text()).toContain('Check the splice tape.');
    screen.click(screen.button('Next'));
    await screen.settle();
    expect(screen.text()).toContain('Run ten packs and watch.');
    screen.click(screen.button('Finish'));
    await screen.settle();
    expect(walks).toEqual([
      { tree: 't1', steps: [{ nodeId: 'q1', answer: 'Yes' }], finished: false },
      { tree: 't1', steps: [{ nodeId: 'q1', answer: 'Yes' }, { nodeId: 'a1' }], finished: false },
      { tree: 't1', steps: [{ nodeId: 'q1', answer: 'Yes' }, { nodeId: 'a1' }, { nodeId: 'a2' }], finished: true }
    ]);
    expect(server.sent('POST', '/diagnostic-trees/for-issue/i1/walk')).toHaveLength(3);
    // Back at the list, the walk that was kept is said
    expect(screen.text()).toContain('Film break: ended at "Run ten packs and watch." (Sam Patel');
  });

  it('says when no tree fits, and lists a walk left unfinished', async () => {
    fakeServer({ 'GET /diagnostic-trees/for-issue/:id': { trees: [], diagnoses: [{ _id: 'd0', treeName: 'Old tree', name: 'Dan Brooks', steps: [{ nodeId: 'q1' }, { nodeId: 'a1' }] }] } });
    screen.show(<Diagnose issue={issue} onClose={() => {}} />);
    await screen.settle();
    expect(screen.text()).toContain('No diagnostic tree fits this one yet.');
    expect(screen.text()).toContain('Old tree: 2 steps answered, not finished (Dan Brooks)');
  });

  it('a step the server refuses is said, and the walk stays on that step', async () => {
    fakeServer({
      'GET /diagnostic-trees/for-issue/:id': { trees: [tree], diagnoses: [] },
      'POST /diagnostic-trees/for-issue/:id/walk': refuse(409, 'CONFLICT', {}, 'This one is resolved: a tree is walked while it is being worked on')
    });
    screen.show(<Diagnose issue={issue} onClose={() => {}} />);
    await screen.settle();
    screen.click(screen.button('Film break'));
    screen.click(screen.button('No'));
    await screen.settle();
    expect(screen.text()).toContain('This one is resolved');
    expect(screen.text()).toContain('Did it break right after a roll change?');
  });
});
