// client/src/hooks/useSeenBefore.js
// How an issue's problem was fixed before on the same line (GET .../seen-before), for the
// open issue in the line window and the top of the resolve form. null until there are two
// past fixes; on an error it stays null, because the box is only a help.

import { useState, useEffect } from 'react';
import { api } from '../utils/apiClient';

/**
 * @param {string} lineId
 * @param {string} issueId
 * @returns {{ seenBefore: Object|null, temporaryFix: Object|null, loading: boolean }}
 *   seenBefore: { total, lineName, problem, topCause: { key, label, times }, bestFix:
 *   { rootCause, rootCauseLabel, actions, actionLabels, times, held, lastFixed }, didNotHold:
 *   the most frequent fix where it kept coming back ({ ...as bestFix, cameBack }) or null, rootCauses: string[],
 *   actions: string[] }; temporaryFix: a temporary fix of this problem still in place on the
 *   line, { issueId, fixedAt, fixedBy: string[], needs }; openAgainst: what is open against
 *   the problem on the line, [{ kind: 'temporary'|'action'|'pm', what, owner, ... }]
 */
export function useSeenBefore(lineId, issueId) {
  const [state, setState] = useState({ seenBefore: null, temporaryFix: null, openAgainst: [], loading: false });

  useEffect(() => {
    if (!lineId || !issueId) return undefined;
    let cancelled = false;

    setState(prev => ({ ...prev, loading: true }));
    api.lines.getSeenBefore(lineId, issueId)
      .then((response) => {
        if (!cancelled) setState({ seenBefore: response.data?.seenBefore || null, temporaryFix: response.data?.temporaryFix || null, openAgainst: response.data?.openAgainst || [], loading: false });
      })
      .catch(() => {
        if (!cancelled) setState({ seenBefore: null, temporaryFix: null, openAgainst: [], loading: false });
      });

    return () => { cancelled = true; };
  }, [lineId, issueId]);

  return state;
}

export default useSeenBefore;
