// client/src/hooks/useNotices.js
// What the signed-in person was told in the app (GET /api/tell/mine): their notices and how
// many they have not read. Shared by the user menu's count and the "What I was told" page,
// which stay in step through one event; a new notice arrives live.

import { useState, useEffect, useCallback } from 'react';
import { api } from '../utils/apiClient';
import websocketClient from '../utils/websocketClient';

// Sent in this browser when the person has read theirs, so every user of the hook reloads
const CHANGED = 'notices:changed';

/**
 * @param {Object} [options]
 * @param {boolean} [options.enabled] - false before anyone is signed in (no request is made)
 * @returns {{ notices: Object[], unread: number, loading: boolean, refresh: Function, markSeen: Function }}
 */
export function useNotices({ enabled = true } = {}) {
  const [state, setState] = useState({ notices: [], unread: 0, loading: enabled });

  const load = useCallback(() => {
    if (!enabled) return;
    api.tell.mine()
      .then(res => setState({ notices: res.data?.notices || [], unread: res.data?.unread || 0, loading: false }))
      // It is only a help: on an error the list and the count stay as they were
      .catch(() => setState(prev => ({ ...prev, loading: false })));
  }, [enabled]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!enabled) return undefined;
    const onUpdate = (update) => { if (update?.type === 'NOTICE') load(); };
    websocketClient.on('realtime:update', onUpdate);
    window.addEventListener(CHANGED, load);
    return () => {
      websocketClient.off('realtime:update', onUpdate);
      window.removeEventListener(CHANGED, load);
    };
  }, [enabled, load]);

  /** The person has read theirs: nothing is new to them until the next one */
  const markSeen = useCallback(async () => {
    await api.tell.seen();
    window.dispatchEvent(new Event(CHANGED));
  }, []);

  return { ...state, refresh: load, markSeen };
}

export default useNotices;
