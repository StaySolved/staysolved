// client/src/utils/tourState.js
// Where a guided tour is, kept for the browser session: started, moved by Back and Next,
// ended by the close button, Escape or the last stop. sessionStorage can be blocked
// (private windows), so every access is wrapped and the tour then lives only in memory.
// Used by the demo's tour (utils/demoTour.js) and the first-use tour (utils/appTour.js).

/**
 * @param {string} key - the tour's name in sessionStorage
 * @returns {{ get: () => ({ stop: number }|null), start: Function, setStop: Function, end: Function, onChange: Function }}
 */
export function createTourState(key) {
  const changed = `${key}-changed`;
  let memory = null;

  const read = () => {
    try {
      const value = sessionStorage.getItem(key);
      return value ? JSON.parse(value) : null;
    } catch {
      return memory;
    }
  };

  const write = (value) => {
    memory = value;
    try {
      if (value) sessionStorage.setItem(key, JSON.stringify(value));
      else sessionStorage.removeItem(key);
    } catch {
      // Kept in memory only
    }
    window.dispatchEvent(new Event(changed));
  };

  return {
    /** The running tour ({ stop }) or null */
    get: read,
    start: () => write({ stop: 0 }),
    setStop: stop => write({ stop }),
    end: () => write(null),
    /** Call back whenever the tour starts, moves or ends; returns the unsubscribe function */
    onChange: (callback) => {
      window.addEventListener(changed, callback);
      return () => window.removeEventListener(changed, callback);
    }
  };
}
