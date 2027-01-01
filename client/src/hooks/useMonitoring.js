// client/src/hooks/useMonitoring.js
// Hook for managing the monitoring sub-state on in_progress issues

import { useState, useCallback } from 'react';
import { api, ApiError } from '../utils/apiClient';
import i18n from '../i18n';
import { errorMessage } from '../i18n/errors';

/**
 * Hook for managing monitoring state on an issue
 *
 * @param {Object} options
 * @param {string} options.lineId - Line ID
 * @param {string} options.issueId - Issue ID
 * @param {Object} options.user - Current user
 * @param {Function} options.onUpdate - Callback after any monitoring action succeeds (receives updated issue)
 * @returns {Object} Monitoring actions and loading state
 */
export function useMonitoring({ lineId, issueId, user, onUpdate }) {
  const [state, setState] = useState({
    starting: false,
    confirming: false,
    markingIneffective: false,
    error: null
  });

  const updateState = useCallback((updates) => {
    setState(prev => ({ ...prev, ...updates }));
  }, []);

  // Start monitoring (fix applied, watching)
  const startMonitoring = useCallback(async (fixApplied, expectedMinutes, fixPhotos) => {
    if (!lineId || !issueId) return null;

    updateState({ starting: true, error: null });

    try {
      let payload;
      if (fixPhotos?.length > 0) {
        payload = new FormData();
        payload.append('fixApplied', fixApplied);
        if (expectedMinutes) payload.append('expectedMinutes', expectedMinutes);
        fixPhotos.forEach(photo => payload.append('fixPhotos', photo));
      } else {
        payload = { fixApplied, expectedMinutes };
      }

      const response = await api.lines.startMonitoring(lineId, issueId, payload);
      const updatedIssue = response.data;


      onUpdate?.(updatedIssue);
      updateState({ starting: false });
      return updatedIssue;
    } catch (err) {
      console.error('Failed to start monitoring:', err);
      updateState({
        starting: false,
        error: err instanceof ApiError ? errorMessage(err) : i18n.t('issues:errors.startMonitoring')
      });
      throw err;
    }
  }, [lineId, issueId, onUpdate, updateState]);

  // Confirm monitoring (fix worked)
  const confirmMonitoring = useCallback(async () => {
    if (!lineId || !issueId) return null;

    updateState({ confirming: true, error: null });

    try {
      const response = await api.lines.confirmMonitoring(lineId, issueId);
      const updatedIssue = response.data;


      onUpdate?.(updatedIssue);
      updateState({ confirming: false });
      return updatedIssue;
    } catch (err) {
      console.error('Failed to confirm monitoring:', err);
      updateState({
        confirming: false,
        error: err instanceof ApiError ? errorMessage(err) : i18n.t('issues:errors.confirmFix')
      });
      throw err;
    }
  }, [lineId, issueId, onUpdate, updateState]);

  // Mark monitoring as ineffective (fix didn't work)
  const markIneffective = useCallback(async (reason) => {
    if (!lineId || !issueId) return null;

    updateState({ markingIneffective: true, error: null });

    try {
      const response = await api.lines.markMonitoringIneffective(lineId, issueId, { reason });
      const updatedIssue = response.data;


      onUpdate?.(updatedIssue);
      updateState({ markingIneffective: false });
      return updatedIssue;
    } catch (err) {
      console.error('Failed to mark monitoring ineffective:', err);
      updateState({
        markingIneffective: false,
        error: err instanceof ApiError ? errorMessage(err) : i18n.t('issues:errors.markIneffective')
      });
      throw err;
    }
  }, [lineId, issueId, onUpdate, updateState]);

  const clearError = useCallback(() => updateState({ error: null }), [updateState]);

  return {
    starting: state.starting,
    confirming: state.confirming,
    markingIneffective: state.markingIneffective,
    error: state.error,
    startMonitoring,
    confirmMonitoring,
    markIneffective,
    clearError
  };
}

export default useMonitoring;
