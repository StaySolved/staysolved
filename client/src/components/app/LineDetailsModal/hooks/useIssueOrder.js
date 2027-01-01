// client/src/components/app/LineDetailsModal/hooks/useIssueOrder.js
// Which issues the line window lists, and in what order.

import { useMemo, useRef } from 'react';

const STATUS_PRIORITY = { open: 0, in_progress: 1, long_term_action: 2, resolved: 3 };
const ACTIVE_SHOWN = 20;
const WITH_HISTORY_SHOWN = 10;

/**
 * @param {Array} issues - every issue the window has loaded
 * @param {boolean} showResolved - History is on: resolved issues are listed too
 * @returns {Array} the issues to list
 */
export function useIssueOrder(issues, showResolved) {
  const orderRef = useRef({ places: new Map(), top: 0, last: 0 });

  return useMemo(() => {
    const filtered = showResolved
      ? issues
      : issues.filter(issue =>
          issue.status === 'open' ||
          issue.status === 'in_progress' ||
          issue.status === 'long_term_action'
        );

    const sorted = [...filtered].sort((a, b) => {
      const statusDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      if (statusDiff === 0) {
        return new Date(b.createdAt) - new Date(a.createdAt);
      }
      return statusDiff;
    });
    // While the window is open, issues keep their places: starting one mustn't move it from
    // under the technician's finger. New ones go on top.
    // Places: the first list in its usual order; later, new active issues above everything,
    // and resolved ones (shown with History) below.
    const order = orderRef.current;
    const first = order.places.size === 0;
    sorted.forEach((issue) => {
      if (order.places.has(issue._id)) return;
      order.places.set(issue._id, first || issue.status === 'resolved' ? order.last++ : --order.top);
    });
    return sorted
      .sort((a, b) => order.places.get(a._id) - order.places.get(b._id))
      .slice(0, showResolved ? WITH_HISTORY_SHOWN : ACTIVE_SHOWN);
  }, [issues, showResolved]);
}

export default useIssueOrder;
