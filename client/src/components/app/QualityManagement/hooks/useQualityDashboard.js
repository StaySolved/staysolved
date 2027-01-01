// client/src/components/app/QualityManagement/hooks/useQualityDashboard.js
// Custom hook for Quality Dashboard data fetching and state management

import { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../../../../utils/apiClient';
import websocketClient from '../../../../utils/websocketClient';
import { errorMessage } from '../../../../i18n/errors';

/**
 * Custom hook for managing Quality Dashboard data
 * Handles data fetching, WebSocket subscriptions, and state management
 * 
 * @returns {Object} Dashboard data, loading states, and actions
 */
export function useQualityDashboard() {
  // 1. Consolidated State
  const [state, setState] = useState({
    summary: {
      needsFollowUp: 0,
      notOnHold: 0,
      pendingDisposition: 0
    },
    // The calls for quality that wait now
    calls: [],
    issuesNeedingFollowup: [],
    issuesNotOnHold: [],
    issuesPendingDisposition: [],
    rootCauses: [],
    actionsTakenOptions: [],
    loading: true,
    error: null,
    refreshing: false
  });

  // 2. Update state helper
  const updateState = useCallback((updates) => {
    setState(prev => ({ ...prev, ...updates }));
  }, []);

  // 3. Fetch dashboard data
  const fetchDashboardData = useCallback(async (isRefresh = false) => {
    try {
      updateState({
        loading: !isRefresh,
        refreshing: isRefresh,
        error: null
      });

      // Fetch all data in parallel (including resolution options for display)
      const [
        dashboardRes, 
        followupRes, 
        notOnHoldRes, 
        pendingRes, 
        rootCausesRes, 
        actionsRes
      ] = await Promise.all([
        api.quality.getDashboard(),
        api.quality.getIssuesNeedingFollowup(),
        api.quality.getIssuesNotOnHold(),
        api.quality.getIssuesPendingDisposition(),
        api.resolution.rootCauses.getAll({ activeOnly: 'true' }).catch(() => ({ data: { rootCauses: [] } })),
        api.resolution.actionsTaken.getAll({ activeOnly: 'true' }).catch(() => ({ data: { actionsTaken: [] } }))
      ]);

      updateState({
        summary: dashboardRes.data?.summary || {
          needsFollowUp: 0,
          notOnHold: 0,
          pendingDisposition: 0
        },
        calls: dashboardRes.data?.calls || [],
        issuesNeedingFollowup: followupRes.data?.issues || [],
        issuesNotOnHold: notOnHoldRes.data?.issues || [],
        issuesPendingDisposition: pendingRes.data?.issues || [],
        rootCauses: rootCausesRes.data?.rootCauses || rootCausesRes.rootCauses || [],
        actionsTakenOptions: actionsRes.data?.actionsTaken || actionsRes.actionsTaken || [],
        loading: false,
        refreshing: false
      });

    } catch (err) {
      console.error('Failed to fetch quality dashboard data:', err);
      updateState({
        error: errorMessage(err, 'quality:useQualityDashboard.failedToLoadQualityDashboard'),
        loading: false,
        refreshing: false
      });
    }
  }, [updateState]);

  // 4. Initial data fetch
  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // 5. WebSocket subscriptions for real-time updates
  useEffect(() => {
    // Join Quality dashboard room
    websocketClient.joinQualityDashboard();

    // Handle real-time updates
    const handleRealTimeUpdate = (update) => {
      // Quality-specific events
      const qualityEvents = [
        'QUALITY_HOLD_COMPLETED',
        'QUALITY_DISPOSITION_COMPLETED',
        'QUALITY_ISSUE_CHANGED',
        'QUALITY_HOLD_UPDATED'
      ];

      // Issue events that may affect quality dashboard
      const issueEvents = [
        'ISSUE_CREATED',
        'ISSUE_STATUS_UPDATED',
        'ISSUE_RESOLVED',
        'ISSUE_DELETED',
        'ISSUE_DEFERRED',
        'ISSUE_RESUMED',
        'ISSUE_REOPENED'
      ];

      if (qualityEvents.includes(update.type)) {
        // Quality-specific update - refresh dashboard
        fetchDashboardData(true);
      } else if (issueEvents.includes(update.type)) {
        // Check if the issue is quality-related
        const isQualityRelated = update.data?.isQualityRelated || 
                                  update.data?.issue?.isQualityRelated ||
                                  update.data?.qualityHold;
        if (isQualityRelated) {
          fetchDashboardData(true);
        }
      }
    };

    // Subscribe to real-time updates
    websocketClient.on('realtime:update', handleRealTimeUpdate);

    return () => {
      // Leave Quality dashboard room and unsubscribe
      websocketClient.leaveQualityDashboard();
      websocketClient.off('realtime:update', handleRealTimeUpdate);
    };
  }, [fetchDashboardData]);

  // 6. Memoized computed values
  const totalIssuesCount = useMemo(() => {
    return state.issuesNeedingFollowup.length + 
           state.issuesNotOnHold.length + 
           state.issuesPendingDisposition.length;
  }, [state.issuesNeedingFollowup.length, state.issuesNotOnHold.length, state.issuesPendingDisposition.length]);

  const hasAnyIssues = useMemo(() => {
    return totalIssuesCount > 0;
  }, [totalIssuesCount]);

  // 7. Clear error action
  const clearError = useCallback(() => {
    updateState({ error: null });
  }, [updateState]);

  // 8. Return values
  return {
    // Data
    summary: state.summary,
    calls: state.calls,
    issuesNeedingFollowup: state.issuesNeedingFollowup,
    issuesNotOnHold: state.issuesNotOnHold,
    issuesPendingDisposition: state.issuesPendingDisposition,
    rootCauses: state.rootCauses,
    actionsTakenOptions: state.actionsTakenOptions,
    
    // Loading states
    loading: state.loading,
    refreshing: state.refreshing,
    error: state.error,
    
    // Computed
    totalIssuesCount,
    hasAnyIssues,
    
    // Actions
    refresh: fetchDashboardData,
    clearError
  };
}

export default useQualityDashboard;
