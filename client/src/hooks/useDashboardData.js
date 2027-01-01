// client/src/hooks/useDashboardData.js

import { useEffect, useState, useMemo, useCallback } from 'react';
import debounce from 'lodash/debounce';
import { api, ApiError } from '../utils/apiClient';
import { DASHBOARD_OFFLINE_POLL_MS } from '../constants/time';
import websocketClient from '../utils/websocketClient';
import { hasPermission } from '../utils/permissions';

/**
 * Custom hook that manages all dashboard data, WebSocket connections, and state
 * This hook is shared between normal Dashboard and WallDashboard components
 */
export function useDashboardData(user, displayMode = 'normal') {
  // Read through a ref so the websocket listeners don't resubscribe when the words change

  const [dashboardState, setDashboardState] = useState({
    message: '',
    lines: [],
    lineError: '',
    linesLoading: true,
    upcomingChanges: [],
    hasInitialized: false
  });

  const [connectionStatus, setConnectionStatus] = useState({
    isConnected: false,
    connectionCount: 0,
    lastUpdate: null,
    status: 'connecting'
  });

  // Memoized permission checks
  const permissions = useMemo(() => ({
    canManageLines: user ? hasPermission(user, 'MANAGE_LINES') : false
  }), [user]);

  // Dashboard state updater
  const updateDashboardState = useCallback((updates) => {
    setDashboardState(prev => ({ ...prev, ...updates }));
  }, []);

  // Main data refresh function
  const refreshLines = useCallback(async (isInitialLoad = false, isBackgroundRefresh = false) => {
    if (!isBackgroundRefresh && (!isInitialLoad || dashboardState.lines.length === 0)) {
      updateDashboardState({ linesLoading: true, lineError: '' });
    }
    
    try {
      // One request: each line comes with its issues, its help request, what it is making and,
      // for those who work changeovers, the changeover in progress on it
      const dashboardResponse = await api.dashboard.getLines(displayMode === 'wall' ? { displayMode: 'wall' } : {});

      if (dashboardResponse.data?.lines) {
        updateDashboardState({ 
          lines: dashboardResponse.data.lines,
          linesLoading: false,
          hasInitialized: true,
          lineError: ''
        });
      }
    } catch (err) {
      updateDashboardState({
        lineError: err instanceof ApiError ? err.message : 'Error refreshing machines',
        linesLoading: false,
        hasInitialized: true
      });
    }
  }, [updateDashboardState, dashboardState.lines.length, displayMode]);

  // Debounced refresh: a burst of events (one report sends several) reloads the board once
  const debouncedRefresh = useMemo(
    () => debounce((isInitialLoad = false, isBackgroundRefresh = false) => refreshLines(isInitialLoad, isBackgroundRefresh), 300),
    [refreshLines]
  );

  // WebSocket event handling (connection is managed by App.js)
  useEffect(() => {
    if (!user) return;

    // Request notification permission

    // Every (re)connect reloads the board: events sent while it was offline never arrive
    const handleWebSocketConnected = () => {
      setConnectionStatus(prev => ({ ...prev, isConnected: true, status: 'connected' }));
      debouncedRefresh(false, true);
    };

    const handleWebSocketDisconnected = () => {
      setConnectionStatus(prev => ({ ...prev, isConnected: false, status: 'reconnecting' }));
    };

    const handleMaxReconnectFailed = () => {
      setConnectionStatus(prev => ({ ...prev, status: 'offline' }));
    };

    const handleNetworkOffline = () => {
      setConnectionStatus(prev => ({ ...prev, status: 'offline' }));
    };

    const handleConnectionCount = (count) => {
      setConnectionStatus(prev => ({ ...prev, connectionCount: count }));
    };

    const handleRealTimeUpdate = (update) => {
      setConnectionStatus(prev => ({ ...prev, lastUpdate: new Date().toISOString() }));
      
      const dashboardEvents = [
        'ISSUE_CREATED',
        'ISSUE_STATUS_UPDATED', 
        'ISSUE_RESOLVED',
        'ISSUE_DELETED',
        'ISSUE_DEFERRED',
        'ISSUE_RESUMED',
        'ISSUE_REOPENED',
        // A work note or a fix being monitored can change an issue's status
        'WORK_NOTE_ADDED',
        'MONITORING_STARTED',
        'MONITORING_CONFIRMED',
        'MONITORING_INEFFECTIVE',
        'LINE_CREATED',
        'LINE_DELETED',
        'HELP_REQUEST_STATE_CHANGED'
      ];

      if (dashboardEvents.includes(update.type)) {
        debouncedRefresh(false, true);
      }

    };

    // Set initial connection status
    if (websocketClient.isConnected) {
      setConnectionStatus(prev => ({ ...prev, isConnected: true, status: 'connected' }));
    }

    websocketClient.on('websocket:connected', handleWebSocketConnected);
    websocketClient.on('websocket:disconnected', handleWebSocketDisconnected);
    websocketClient.on('websocket:max_reconnect_failed', handleMaxReconnectFailed);
    websocketClient.on('websocket:network_offline', handleNetworkOffline);
    websocketClient.on('websocket:connection_count', handleConnectionCount);
    websocketClient.on('realtime:update', handleRealTimeUpdate);

    return () => {
      websocketClient.off('websocket:connected', handleWebSocketConnected);
      websocketClient.off('websocket:disconnected', handleWebSocketDisconnected);
      websocketClient.off('websocket:max_reconnect_failed', handleMaxReconnectFailed);
      websocketClient.off('websocket:network_offline', handleNetworkOffline);
      websocketClient.off('websocket:connection_count', handleConnectionCount);
      websocketClient.off('realtime:update', handleRealTimeUpdate);
    };
  }, [user, debouncedRefresh]);

  // While live updates are down, reload the board every minute so it doesn't go stale
  useEffect(() => {
    if (connectionStatus.isConnected) return undefined;
    const timer = setInterval(() => refreshLines(false, true), DASHBOARD_OFFLINE_POLL_MS);
    return () => clearInterval(timer);
  }, [connectionStatus.isConnected, refreshLines]);

  // Initial data load and event listeners
  useEffect(() => {
    refreshLines(true);
    
    const handleRankingUpdate = () => {
      debouncedRefresh(false);
    };
    
    window.addEventListener('rankingsUpdated', handleRankingUpdate);
    
    return () => {
      debouncedRefresh.cancel();
      window.removeEventListener('rankingsUpdated', handleRankingUpdate);
    };
  }, [refreshLines, debouncedRefresh]);

  // Connection status helper
  const getConnectionStatus = useCallback(() => {
    return connectionStatus.status || 'connecting';
  }, [connectionStatus.status]);

  // Return all the data and functions that dashboard components need
  return {
    // Data state
    dashboardState,
    connectionStatus,
    permissions,
    
    // Actions
    refreshLines,
    updateDashboardState,
    
    // Helpers
    getConnectionStatus,
    
    // Loading states
    isLoading: dashboardState.linesLoading && !dashboardState.hasInitialized,
    hasError: !!dashboardState.lineError,
    
    // Computed data
    lines: dashboardState.lines,
    message: dashboardState.message,
    error: dashboardState.lineError
  };
}