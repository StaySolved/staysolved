// client/src/hooks/useKaizenLeaderboard.js
// Custom hook for Kaizen leaderboard data management

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../utils/apiClient';

// Refresh interval: 5 minutes
const REFRESH_INTERVAL = 5 * 60 * 1000;

/**
 * Custom hook for managing Kaizen leaderboard data
 * Handles fetching, auto-refresh, and computed statistics
 */
export function useKaizenLeaderboard() {
  const { t } = useTranslation('improve');
  // ============= STATE =============
  const [state, setState] = useState({
    contributors: [],
    loading: true,
    error: '',
    lastUpdate: null
  });

  // ============= FETCH LEADERBOARD =============
  const fetchLeaderboard = useCallback(async () => {
    try {
      setState(prev => ({ ...prev, loading: true, error: '' }));

      const response = await api.kaizen.getTopContributors();

      // Handle different response structures
      const contributorsData = response.contributors ||
        response.data?.contributors ||
        response.data ||
        [];

      setState(prev => ({
        ...prev,
        contributors: contributorsData,
        loading: false,
        lastUpdate: new Date()
      }));

    } catch (err) {
      console.error('Error fetching kaizen leaderboard:', err);
      setState(prev => ({
        ...prev,
        error: err.response?.data?.message ||
          err.message ||
          t('useKaizenLeaderboard.failedToLoadLeaderboardPlease'),
        loading: false
      }));
    }
  }, [t]);

  // ============= EFFECTS =============
  // Initial fetch and auto-refresh
  useEffect(() => {
    fetchLeaderboard();

    const interval = setInterval(fetchLeaderboard, REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchLeaderboard]);

  // ============= COMPUTED VALUES =============
  const topThree = useMemo(() => {
    return state.contributors.slice(0, 3);
  }, [state.contributors]);

  const remainingContributors = useMemo(() => {
    return state.contributors.slice(3);
  }, [state.contributors]);

  const hasEnoughForPodium = useMemo(() => {
    return state.contributors.length >= 3;
  }, [state.contributors.length]);

  const totalSuggestions = useMemo(() => {
    return state.contributors.reduce((sum, c) => sum + c.totalSuggestions, 0);
  }, [state.contributors]);

  const bestScore = useMemo(() => {
    if (state.contributors.length === 0) return 0;
    return state.contributors[0]?.totalScore || 0;
  }, [state.contributors]);

  const formattedLastUpdate = useMemo(() => {
    if (!state.lastUpdate) return null;
    return state.lastUpdate.toLocaleTimeString();
  }, [state.lastUpdate]);

  // ============= RETURN =============
  return {
    // Data
    contributors: state.contributors,
    topThree,
    remainingContributors,
    loading: state.loading,
    error: state.error,
    lastUpdate: state.lastUpdate,
    formattedLastUpdate,

    // Computed stats
    hasEnoughForPodium,
    totalSuggestions,
    bestScore,
    contributorCount: state.contributors.length,

    // Actions
    refresh: fetchLeaderboard
  };
}
