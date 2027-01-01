// client/src/hooks/useShiftStartOverview.js
// What else is waiting as a shift starts, beside the issues: preventive maintenance that is
// overdue or due today, today's changeovers, and product on hold. It
// reads the pages' own endpoints, and only the ones this plant uses and this person may see.

import { useEffect, useMemo, useState } from 'react';
import { api } from '../utils/apiClient';
import { hasPermission } from '../utils/permissions';
import { plantToday } from '../i18n/format';
import { usePlantSettings } from '../components/app/context/PlantSettingsContext';

const DAY_MS = 24 * 60 * 60 * 1000;
const CHANGEOVER_LIMIT = 100;

/**
 * @param {Object} user - the signed-in user
 * @returns {{ loading: boolean, shows: { pm: boolean, changeovers: boolean, quality: boolean, temporary: boolean },
 *   pm: { overdue: Object[], today: Object[] }, changeovers: Object[], holds: Object[], temporaryFixes: Object[] }}
 *   temporary is true only while at least one temporary fix is in place, and parts only
 *   while an issue is waiting for parts (waitingForParts: Object[])
 */
export function useShiftStartOverview(user) {
  const { isModuleOn } = usePlantSettings();
  const showPm = isModuleOn('pm') && hasPermission(user, 'VIEW_CHECKS');
  const showChangeovers = isModuleOn('changeovers') && hasPermission(user, 'EXECUTE_SMED');
  const showQuality = isModuleOn('quality') && hasPermission(user, 'VIEW_QUALITY_DASHBOARD');
  // Temporary fixes are part of the issues themselves: anyone who sees the lines sees them
  const askTemporary = hasPermission(user, 'VIEW_LINES');

  const [state, setState] = useState({ loading: true, pm: { overdue: [], today: [] }, changeovers: [], holds: [], temporaryFixes: [], waitingForParts: [] });

  useEffect(() => {
    let cancelled = false;
    const now = Date.now();
    // A list that fails leaves its card empty; it never fails the report
    const quiet = promise => promise.catch(() => null);
    Promise.all([
      // PM is a kind of check: the ones due now, and the ones nobody did in their last period
      showPm ? quiet(api.checks.plans(false, 'pm')) : null,
      // A day either side of now, then narrowed to the plant's own today
      showChangeovers ? quiet(api.changeovers.getAll({
        limit: CHANGEOVER_LIMIT,
        sortOrder: 'asc',
        dateFrom: new Date(now - DAY_MS).toISOString(),
        dateTo: new Date(now + DAY_MS).toISOString()
      })) : null,
      showQuality ? quiet(api.quality.getIssuesPendingDisposition()) : null,
      askTemporary ? quiet(api.lines.getTemporaryFixes()) : null,
      askTemporary ? quiet(api.lines.getWaitingForParts()) : null
    ]).then(([pm, changeovers, holds, temporary, parts]) => {
      if (cancelled) return;
      const today = plantToday();
      setState({
        loading: false,
        pm: { overdue: (pm?.data?.plans || []).filter(plan => plan.missed), today: (pm?.data?.plans || []).filter(plan => plan.due && !plan.missed) },
        changeovers: (changeovers?.data?.changeovers || []).filter(c =>
          c.status === 'in_progress' || (c.status === 'scheduled' && plantToday(c.scheduledStart) === today)),
        holds: holds?.data?.issues || [],
        temporaryFixes: temporary?.data?.fixes || [],
        waitingForParts: parts?.data?.waiting || []
      });
    });
    return () => { cancelled = true; };
  }, [showPm, showChangeovers, showQuality, askTemporary]);

  const showTemporary = state.temporaryFixes.length > 0;
  const showParts = state.waitingForParts.length > 0;
  const shows = useMemo(() => ({ pm: showPm, changeovers: showChangeovers, quality: showQuality, temporary: showTemporary, parts: showParts }),
    [showPm, showChangeovers, showQuality, showTemporary, showParts]);
  return { ...state, shows };
}

export default useShiftStartOverview;
