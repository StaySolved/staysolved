// client/src/components/app/WallSound.test.js
// The wall display's sound: off until someone turns it on, then a new urgent call sounds
// and the calls the page opened with do not. The browser's audio is stood in for.

import React from 'react';

import { createScreen } from '../../testUtils/screen';
import WallSound from './WallSound';

// Each tone made is counted (two tones are one sound)
let tones = 0;
class FakeAudio {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
  resume() { this.state = 'running'; }
  createOscillator() { tones += 1; return { frequency: {}, connect() {}, start() {}, stop() {} }; }
  createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
}
const sounds = () => tones / 2;
const line = (urgent = [], more = []) => ({ _id: 'l1', name: 'Line 1', openIssues: [{ _id: 'i1', urgent: false }, ...urgent.map(id => ({ _id: id, urgent: true })), ...more], inProgressIssues: [] });

let screen;
beforeEach(() => { screen = createScreen(); tones = 0; window.localStorage.clear(); window.AudioContext = FakeAudio; });
afterEach(() => { screen.close(); delete window.AudioContext; });
const button = () => document.querySelector('[data-testid="wall-sound"]');

describe('the wall display\'s sound', () => {
  it('remembers that it was on, and says to tap after a reload (a browser asks for a touch first)', async () => {
    window.localStorage.setItem('wallSound', 'on');
    screen.show(<WallSound lines={[line()]} />);
    await screen.settle();
    expect(button().textContent).toBe('Sound: tap to turn it back on');
    // A new urgent call before anyone has touched the page: no sound can be made
    screen.show(<WallSound lines={[line(['i9'])]} />);
    await screen.settle();
    expect(sounds()).toBe(0);
  });

  it('is off until someone turns it on, and then sounds for a new urgent call only', async () => {
    screen.show(<WallSound lines={[line(['i2'])]} />);
    await screen.settle();
    expect(button().textContent).toBe('Sound: off. Tap to hear a new urgent call');
    // (the urgent call the page opened with made no sound)
    expect(sounds()).toBe(0);

    screen.click(button());
    expect(button().textContent).toBe('Sound: on');
    expect(button().getAttribute('aria-pressed')).toBe('true');
    // It plays once as it is turned on, so the person hears what it is
    expect(sounds()).toBe(1);
    expect(window.localStorage.getItem('wallSound')).toBe('on');

    // A new call that is not urgent: nothing
    screen.show(<WallSound lines={[line(['i2'], [{ _id: 'i3', urgent: false }])]} />);
    await screen.settle();
    expect(sounds()).toBe(1);
    // A new urgent call: it sounds
    screen.show(<WallSound lines={[line(['i2', 'i4'])]} />);
    await screen.settle();
    expect(sounds()).toBe(2);
    // The same calls again (the board refreshed): nothing
    screen.show(<WallSound lines={[line(['i2', 'i4'])]} />);
    await screen.settle();
    expect(sounds()).toBe(2);

    // Turned off: the next urgent call is silent
    screen.click(button());
    expect(button().textContent).toBe('Sound: off. Tap to hear a new urgent call');
    screen.show(<WallSound lines={[line(['i2', 'i4', 'i5'])]} />);
    await screen.settle();
    expect(sounds()).toBe(2);
  });
});
