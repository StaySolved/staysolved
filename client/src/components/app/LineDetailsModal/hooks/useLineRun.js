// client/src/components/app/LineDetailsModal/hooks/useLineRun.js
// What the line is making: its open run, what is next and its last runs, with the actions
// of whoever may start and end runs. Each action says what happened, reads the runs again
// and tells the board (its card says what the line is making).

import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../../utils/apiClient';
import { useNotifications } from '../../../../hooks/useNotifications';
import { errorMessage } from '../../../../i18n/errors';

// firstPiece: the first piece that waits on the line, where the plant asks why a run starts before it
const NOTHING = { run: null, held: null, next: null, past: [], introducing: [], changeover: null, firstPiece: null };

export function useLineRun(lineId) {
  const { t } = useTranslation('issues');
  const { showNotification } = useNotifications();
  const [state, setState] = useState({ ...NOTHING, loaded: false, busy: false });

  const load = useCallback(async () => {
    if (!lineId) return;
    try {
      const { data } = await api.runs.forLine(lineId);
      setState(prev => ({ ...prev, ...NOTHING, ...data, loaded: true }));
    } catch {
      // The window works without it: reporting and fixing never wait for a run
      setState(prev => ({ ...prev, loaded: true }));
    }
  }, [lineId]);

  useEffect(() => { load(); }, [load]);

  // Runs one change; true when it was saved
  const act = useCallback(async (change, done) => {
    setState(prev => ({ ...prev, busy: true }));
    try {
      await change();
      showNotification({ type: 'success', message: done });
      await load();
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', { detail: { reason: 'runChanged' } }));
      return true;
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'issues:run.failed') });
      return false;
    } finally {
      setState(prev => ({ ...prev, busy: false }));
    }
  }, [load, showNotification]);

  return {
    ...state,
    reload: load,
    /** Start a run now ({ number, productIds, firstPieceReason }), or plan it as next (planned: true) */
    start: (what, planned = false) => act(
      () => api.runs.start({ lineId, ...what, ...(planned && { planned: true }) }),
      t(planned ? 'run.planned' : 'run.started')
    ),
    startPlanned: firstPieceReason => act(() => api.runs.startPlanned(state.next._id, firstPieceReason ? { firstPieceReason } : {}), t('run.started')),
    dropPlanned: () => act(() => api.runs.dropPlanned(state.next._id), t('run.dropped')),
    end: () => act(() => api.runs.end(state.run._id), t('run.ended')),
    noteLot: note => act(() => api.runs.noteLot(state.run._id, note), t('run.lotNoted')),
    /** Correct a run afterwards: { number, productIds, reason } */
    correct: (runId, changes) => act(() => api.runs.correct(runId, changes), t('run.corrected'))
  };
}

export default useLineRun;
