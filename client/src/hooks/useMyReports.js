// client/src/hooks/useMyReports.js
// What happened to the problems the signed-in person reported in the last week (GET
// /api/lines/my-reports): where each stands, who fixed it and how, and how many
// outcomes are new to them. Shared by the strip on the board, the user menu's count and
// the "My reports" page, which stay in step through one event.

import { useState, useEffect, useCallback } from 'react';
import { api } from '../utils/apiClient';
import websocketClient from '../utils/websocketClient';

// Sent in this browser when the person has been shown their outcomes, so every user of the hook reloads
const CHANGED = 'myReports:changed';
// Live updates after which a report may stand somewhere new
const LIVE = ['ISSUE_STATUS_UPDATED', 'ISSUE_DEFERRED', 'ISSUE_RESUMED', 'ISSUE_REOPENED', 'ISSUE_UPDATED', 'ISSUE_CREATED', 'ISSUE_RECURRENCE_LOGGED', 'ISSUE_RECURRENCE_REOPENED'];
const SETTLE_MS = 1500;

/**
 * @param {Object} [options]
 * @param {boolean} [options.enabled] - false for someone who can't see the lines (no request is made)
 * @returns {{ reports: Object[], unseen: number, loading: boolean, refresh: Function, markSeen: Function }}
 */
export function useMyReports({ enabled = true } = {}) {
  const [state, setState] = useState({ reports: [], unseen: 0, loading: enabled });

  const load = useCallback(() => {
    if (!enabled) return;
    api.lines.getMyReports()
      .then(res => setState({ reports: res.data?.reports || [], unseen: res.data?.unseen || 0, loading: false }))
      // It is only a help: on an error the strip and the count stay as they were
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
    window.addEventListener(CHANGED, load);
    return () => {
      clearTimeout(timer);
      websocketClient.off('realtime:update', onUpdate);
      window.removeEventListener(CHANGED, load);
    };
  }, [enabled, load]);

  /** The person has been shown their outcomes: nothing is new to them until the next one */
  const markSeen = useCallback(async () => {
    await api.users.markReportsSeen();
    window.dispatchEvent(new Event(CHANGED));
  }, []);

  return { ...state, refresh: load, markSeen };
}

export default useMyReports;
