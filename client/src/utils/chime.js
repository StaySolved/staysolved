// client/src/utils/chime.js
// A short two-tone sound made in the browser (no file), for the wall display's new urgent
// call. A browser lets a page make sound only after someone has touched it, so the sound
// is "ready" once that has happened on this page.

let context = null;

/** Get ready to sound: call from a tap or a click. True when sound can be made. */
export function readyChime() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return false;
    if (!context) context = new Audio();
    if (context.state === 'suspended') context.resume();
    return true;
  } catch (error) {
    return false;
  }
}

/** Whether a sound would be heard now */
export const chimeIsReady = () => Boolean(context && context.state === 'running');

/** Two short tones. Does nothing where the page may not make sound yet. */
export function playChime() {
  if (!chimeIsReady()) return false;
  [[880, 0], [660, 0.22]].forEach(([frequency, after]) => {
    const tone = context.createOscillator();
    const level = context.createGain();
    tone.frequency.value = frequency;
    tone.connect(level);
    level.connect(context.destination);
    const start = context.currentTime + after;
    level.gain.setValueAtTime(0.0001, start);
    level.gain.exponentialRampToValueAtTime(0.4, start + 0.02);
    level.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
    tone.start(start);
    tone.stop(start + 0.22);
  });
  return true;
}
