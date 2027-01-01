// client/src/hooks/useOutbox.js
// What the signed-in person holds in this browser (utils/outbox.js), sent by itself: as the
// page opens, when the browser says it is back online, and every 30 seconds while anything
// waits. Only the person's own things are sent, so a shared tablet never sends one person's
// report as another.

import { useCallback, useEffect, useRef, useState } from 'react';
import { heldBy, onHeldChange, send, drop } from '../utils/outbox';

const EVERY_MS = 30 * 1000;

/** @returns {{ held: object[], sendNow: Function, remove: Function, sending: boolean }} */
export function useOutbox(personId) {
  const [held, setHeld] = useState(() => (personId ? heldBy(personId) : []));
  const [sending, setSending] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    const look = () => setHeld(personId ? heldBy(personId) : []);
    look();
    return onHeldChange(look);
  }, [personId]);

  const sendNow = useCallback(async () => {
    if (!personId || busy.current) return;
    busy.current = true;
    setSending(true);
    try {
      // Oldest first, and only what waits (a refused one waits for the person)
      for (const item of heldBy(personId).filter(one => one.state === 'waiting')) {
        // (the server is still not there: the rest wait too)
        if (await send(item) === 'waiting') break;
      }
    } finally {
      busy.current = false;
      setSending(false);
    }
  }, [personId]);

  const waiting = held.some(item => item.state === 'waiting');
  useEffect(() => {
    if (!waiting) return undefined;
    sendNow();
    const timer = setInterval(sendNow, EVERY_MS);
    window.addEventListener('online', sendNow);
    return () => { clearInterval(timer); window.removeEventListener('online', sendNow); };
  }, [waiting, sendNow]);

  return { held, sendNow, remove: drop, sending };
}

export default useOutbox;
