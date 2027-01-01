// client/src/hooks/usePLCSignals.js
// Hook for managing PLC signals for a specific line
// Used by LineDetailsModal to display real-time signal data

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { api } from '../utils/apiClient';
import websocketClient from '../utils/websocketClient';
import { errorMessage } from '../i18n/errors';
import i18n from '../i18n';
import { rawValue, formatPlcValue } from '../components/app/PLCMonitoring/plcValue';

/**
 * Hook for managing PLC signals for a line
 * 
 * @param {Object} options - Hook options
 * @param {string} options.lineId - Line ID to fetch signals for
 * @param {boolean} options.enabled - Whether to fetch signals (default: true)
 * @returns {Object} Signals data, loading state, and utility functions
 */
export function usePLCSignals({ lineId, enabled = true }) {
  // State
  const [state, setState] = useState({
    signals: [],
    signalsByGroup: {},
    loading: true,
    error: null,
    lastUpdated: null
  });

  // Track mounted state for cleanup
  const mountedRef = useRef(true);

  // Update state helper
  const updateState = useCallback((updates) => {
    if (mountedRef.current) {
      setState(prev => ({ ...prev, ...updates }));
    }
  }, []);

  // Fetch signals for line
  const fetchSignals = useCallback(async () => {
    if (!lineId || !enabled) return;

    updateState({ loading: true, error: null });

    try {
      const response = await api.plc.signals.getByLine(lineId);
      // The server sends each value as { value, quality, timestamp }; the screen and the
      // live updates work with the bare value and when it arrived
      const signalsData = (response.data?.signals || response.signals || []).map(signal => ({
        ...signal,
        currentValue: rawValue(signal.currentValue),
        lastValueAt: signal.currentValue?.timestamp || signal.lastValueAt
      }));

      // Group signals by their group field
      const grouped = signalsData.reduce((acc, signal) => {
        const groupName = signal.group || 'Uncategorized';
        if (!acc[groupName]) {
          acc[groupName] = [];
        }
        acc[groupName].push(signal);
        return acc;
      }, {});

      updateState({
        signals: signalsData,
        signalsByGroup: grouped,
        loading: false,
        lastUpdated: new Date()
      });
    } catch (err) {
      updateState({
        error: errorMessage(err, 'plc:usePLCSignals.failedToLoadSignals'),
        loading: false
      });
    }
  }, [lineId, enabled, updateState]);

  // Update a single signal's current value (from WebSocket)
  const updateSignalValue = useCallback((signalId, newValue, timestamp) => {
    setState(prev => {
      const updatedSignals = prev.signals.map(signal => {
        if (signal._id === signalId) {
          return {
            ...signal,
            currentValue: newValue,
            lastValueAt: timestamp || new Date().toISOString()
          };
        }
        return signal;
      });

      // Rebuild grouped signals
      const grouped = updatedSignals.reduce((acc, signal) => {
        const groupName = signal.group || 'Uncategorized';
        if (!acc[groupName]) {
          acc[groupName] = [];
        }
        acc[groupName].push(signal);
        return acc;
      }, {});

      return {
        ...prev,
        signals: updatedSignals,
        signalsByGroup: grouped,
        lastUpdated: new Date()
      };
    });
  }, []);

  // Batch update multiple signals (from WebSocket bulk update)
  const updateMultipleSignals = useCallback((updates) => {
    // updates is an array of { signalId, value, timestamp }
    setState(prev => {
      const updatesMap = new Map(updates.map(u => [u.signalId, u]));
      
      const updatedSignals = prev.signals.map(signal => {
        const update = updatesMap.get(signal._id);
        if (update) {
          return {
            ...signal,
            currentValue: update.value,
            lastValueAt: update.timestamp || new Date().toISOString()
          };
        }
        return signal;
      });

      // Rebuild grouped signals
      const grouped = updatedSignals.reduce((acc, signal) => {
        const groupName = signal.group || 'Uncategorized';
        if (!acc[groupName]) {
          acc[groupName] = [];
        }
        acc[groupName].push(signal);
        return acc;
      }, {});

      return {
        ...prev,
        signals: updatedSignals,
        signalsByGroup: grouped,
        lastUpdated: new Date()
      };
    });
  }, []);

  // Initial fetch
  useEffect(() => {
    fetchSignals();
  }, [fetchSignals]);

  // WebSocket subscription for real-time updates
  useEffect(() => {
    if (!lineId || !enabled) return;

    // Subscribe to signal updates for this line
    const handleSignalUpdate = (data) => {
      if (data.lineId === lineId || 
          state.signals.some(s => s._id === data.signalId)) {
        updateSignalValue(data.signalId, data.value, data.timestamp);
      }
    };

    const handleBulkSignalUpdate = (data) => {
      if (data.lineId === lineId) {
        updateMultipleSignals(data.updates);
      }
    };

    // Register WebSocket listeners
    websocketClient.on('plc:signal:update', handleSignalUpdate);
    websocketClient.on('plc:signals:bulk', handleBulkSignalUpdate);

    return () => {
      websocketClient.off('plc:signal:update', handleSignalUpdate);
      websocketClient.off('plc:signals:bulk', handleBulkSignalUpdate);
    };
  }, [lineId, enabled, state.signals, updateSignalValue, updateMultipleSignals]);

  // Mounted while the component is on screen. Set on mount as well as cleared on unmount:
  // React's strict mode (development) mounts, unmounts and mounts again, and a flag that
  // was only ever cleared left the window on "Loading signals..." for good.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Computed values
  const groupNames = useMemo(() => {
    return Object.keys(state.signalsByGroup).sort();
  }, [state.signalsByGroup]);

  const hasSignals = useMemo(() => {
    return state.signals.length > 0;
  }, [state.signals]);

  const enabledSignals = useMemo(() => {
    return state.signals.filter(s => s.monitoring?.isEnabled);
  }, [state.signals]);

  const activeCount = useMemo(() => {
    return enabledSignals.filter(s => s.currentValue !== undefined && s.currentValue !== null).length;
  }, [enabledSignals]);

  // Format signal value for display
  const formatSignalValue = useCallback(signal => formatPlcValue(signal.currentValue, signal.dataType, signal.unit), []);

  // Get signal status (for styling)
  const getSignalStatus = useCallback((signal) => {
    if (!signal.monitoring?.isEnabled) {
      return 'disabled';
    }

    if (signal.currentValue === undefined || signal.currentValue === null) {
      return 'no-data';
    }

    // For boolean signals, return based on value
    if (signal.dataType === 'BOOL') {
      return signal.currentValue ? 'active' : 'inactive';
    }

    return 'normal';
  }, []);

  // Format timestamp for display
  const formatTimestamp = useCallback((timestamp) => {
    if (!timestamp) return i18n.t('plc:value.never');
    
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now - date;
    
    // Less than a minute ago
    if (diffMs < 60000) {
      return i18n.t('common:time.justNow');
    }
    
    // Less than an hour ago
    if (diffMs < 3600000) {
      const mins = Math.floor(diffMs / 60000);
      return i18n.t('common:time.minutesShort', { count: mins });
    }
    
    // Less than a day ago
    if (diffMs < 86400000) {
      const hours = Math.floor(diffMs / 3600000);
      return i18n.t('common:time.hoursShort', { count: hours });
    }
    
    // Show date
    return date.toLocaleDateString(i18n.language);
  }, []);

  return {
    // State
    signals: state.signals,
    signalsByGroup: state.signalsByGroup,
    groupNames,
    loading: state.loading,
    error: state.error,
    lastUpdated: state.lastUpdated,
    
    // Computed
    hasSignals,
    enabledSignals,
    activeCount,
    
    // Actions
    refresh: fetchSignals,
    updateSignalValue,
    updateMultipleSignals,
    
    // Formatters
    formatSignalValue,
    getSignalStatus,
    formatTimestamp
  };
}

export default usePLCSignals;
