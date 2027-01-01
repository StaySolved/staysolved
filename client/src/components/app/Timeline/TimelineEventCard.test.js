// client/src/components/app/Timeline/TimelineEventCard.test.js
// A note on the line with no call, as the line's timeline shows it.

import React from 'react';

import { createScreen, fakeServer } from '../../../testUtils/screen';
import TimelineEventCard from './TimelineEventCard';

let screen;
beforeEach(() => { screen = createScreen(); fakeServer({}); });
afterEach(() => screen.close());

describe('a note on the timeline', () => {
  it('says what it is on, what it says and who wrote it', () => {
    const titleValues = { thing: 'Wrapper', thingNames: { es: 'Envolvedora' } };
    screen.show(<TimelineEventCard event={{
      _id: 'tn-1', timestamp: '2026-11-28T14:05:00.000Z', eventType: 'thing_note', category: 'note', severity: 'info',
      title: 'Note on Wrapper', titleKey: 'thingNote', titleValues, description: 'Guard off for cleaning', actor: { _id: 'u1', name: 'Ben Ito' }
    }} />);
    expect(screen.text()).toContain('Note on Wrapper');
    expect(screen.text()).toContain('Guard off for cleaning');
    expect(screen.text()).toContain('Ben Ito');
    // The event it was given is left as it was
    expect(titleValues).toEqual({ thing: 'Wrapper', thingNames: { es: 'Envolvedora' } });
  });

  it('says a note the app wrote in the reader\'s words, from its key, not the text it stored', () => {
    screen.show(<TimelineEventCard event={{
      _id: 'wn-1', timestamp: '2026-11-28T14:05:00.000Z', eventType: 'waiting_parts', category: 'workNote', severity: 'info',
      title: 'Work note on Line 1', description: 'Stored words', actor: { _id: null, name: 'System' },
      metadata: { isSystemGenerated: true, messageKey: 'waitingFor', params: { kind: 'a forklift' } }
    }} />);
    expect(screen.text()).toContain('Waiting for a forklift');
    expect(screen.text()).not.toContain('Stored words');
  });
});
