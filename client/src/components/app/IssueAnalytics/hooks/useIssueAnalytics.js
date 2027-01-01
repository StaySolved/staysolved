// client/src/components/app/IssueAnalytics/hooks/useIssueAnalytics.js
// Loads issue analytics for the page's filters; reloads when they change.

import { useState, useEffect, useCallback } from 'react';

import i18n from '../../../../i18n';
import { errorMessage } from '../../../../i18n/errors';
import { api, ApiError } from '../../../../utils/apiClient';

import { toApiParams } from '../config/issueAnalyticsConfig';

/**
 * @param {{ range, from, to, line, station, shift, runs }} filters - as kept in the URL
 * @returns {{ data: Object|null, loading: boolean, error: string, refresh: Function }}
 */
export function useIssueAnalytics({ range, from, to, line, station, shift, runs }) {
  const [state, setState] = useState({ data: null, loading: true, error: '' });

  const load = useCallback(async (isCancelled = () => false) => {
    const params = toApiParams({ range, from, to, line, station, shift, runs });
    if (!params) {
      setState(prev => ({ ...prev, loading: false, error: i18n.t('analytics:issues.pickDates') }));
      return;
    }

    setState(prev => ({ ...prev, loading: true, error: '' }));
    try {
      const response = await api.analytics.getIssues(params);
      if (!isCancelled()) setState({ data: response.data, loading: false, error: '' });
    } catch (err) {
      console.error('Failed to load issue analytics:', err);
      if (!isCancelled()) {
        setState(prev => ({
          ...prev,
          loading: false,
          error: err instanceof ApiError ? errorMessage(err, 'analytics:issues.loadFailed') : i18n.t('analytics:issues.loadFailed')
        }));
      }
    }
  }, [range, from, to, line, station, shift, runs]);

  useEffect(() => {
    let cancelled = false;
    load(() => cancelled);
    return () => { cancelled = true; };
  }, [load]);

  return { ...state, refresh: load };
}

export default useIssueAnalytics;
