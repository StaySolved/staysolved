// client/src/hooks/useWaiting.js
// What is the signed-in person's to do (GET /api/waiting): the calls that ask for them and
// the ones they are on, their actions, the checks due for their role, hold questions they
// answer. Shared by the user menu's count and the "Waiting for me" page. It is read again
// when the board changes and when the person is told something.

import { useState, useEffect, useCallback } from 'react';
import { api } from '../utils/apiClient';
import websocketClient from '../utils/websocketClient';

// Live updates after which something may be waiting, or no longer
const LIVE = ['NOTICE', 'ISSUE_CREATED', 'ISSUE_STATUS_UPDATED', 'ISSUE_UPDATED', 'ISSUE_DEFERRED', 'ISSUE_RESUMED', 'ISSUE_RECURRENCE_LOGGED'];
const SETTLE_MS = 1500;

/**
 * @param {Object} [options]
 * @param {boolean} [options.enabled] - false before anyone is signed in (no request is made)
 * @returns {{ waiting: Object|null, total: number, loading: boolean, refresh: Function }}
 */
export function useWaiting({ enabled = true } = {}) {
  const [state, setState] = useState({ waiting: null, loading: enabled });

  const load = useCallback(() => {
    if (!enabled) return;
    api.waiting()
      .then(res => setState({ waiting: res?.data || null, loading: false }))
      // It is only a help: on an error the page and the count stay as they were
      .catch(() => setState(prev => ({ ...prev, loading: false })));
  }, [enabled]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!enabled) return undefined;
    let timer = null;
    const onUpdate = (update) => {
      if (!LIVE.includes(update?.type)) return;
      clearTimeout(timer);
      timer = setTimeout(load, SETTLE_MS);
    };
    websocketClient.on('realtime:update', onUpdate);
    return () => {
      clearTimeout(timer);
      websocketClient.off('realtime:update', onUpdate);
    };
  }, [enabled, load]);

  return { ...state, total: state.waiting?.total || 0, refresh: load };
}

export default useWaiting;
