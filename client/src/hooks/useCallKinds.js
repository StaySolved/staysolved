// client/src/hooks/useCallKinds.js
// The plant's kinds of call, read once for the app and kept (the report form offers them on
// every line's window). The page that keeps the list reads it again after a change.
//   const { kinds, others } = useCallKinds();
//   kinds   every kind, the plant's problem kind among them, switched-off ones too
//   others  the kinds a person can send beside a problem: not the problem kind, not switched off

import { useEffect, useState } from 'react';

import { api } from '../utils/apiClient';

let cache = null;
let pending = null;
const listeners = new Set();

/** Forget what was read (a test starts with none) */
export function clearCallKindsCache() {
  cache = null;
  pending = null;
}

/** Read the kinds; with `again`, from the server even when they are already here */
export function loadCallKinds(again = false) {
  if (cache && !again) return Promise.resolve(cache);
  if (!pending || again) {
    pending = api.callKinds.getAll()
      .then((res) => {
        cache = res?.data?.kinds || [];
        listeners.forEach(tell => tell(cache));
        return cache;
      })
      .catch(() => { pending = null; return []; });
  }
  return pending;
}

export function useCallKinds() {
  const [kinds, setKinds] = useState(cache || []);
  useEffect(() => {
    listeners.add(setKinds);
    loadCallKinds().then(read => setKinds(read));
    return () => { listeners.delete(setKinds); };
  }, []);
  return { kinds, others: kinds.filter(kind => !kind.builtIn && !kind.switchedOffAt) };
}
