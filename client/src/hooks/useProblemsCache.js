// client/src/hooks/useProblemsCache.js
// The plant's problem list, fetched once and shared (the report form, the edit window and
// the names of problems in the person's language all read it).
//
// `problems` are the ones offered for a new report. A deactivated problem is left out of
// them and stays in `allProblems`, so the issues it already has keep their translated name.

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { api } from '../utils/apiClient';

// Cache configuration
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

// Shared cache state (persists across hook instances)
let sharedCache = {
  data: null,
  timestamp: null,
  isLoading: false,
  loadingPromise: null
};

/**
 * Hook for fetching and caching predefined problems
 * 
 * @param {Object} options - Hook options
 * @param {string} options.searchTerm - Optional search term to filter problems
 * @returns {Object} Problems data and loading state
 */
export function useProblemsCache({ searchTerm = '' } = {}) {
  const [state, setState] = useState({
    problems: sharedCache.data || [],
    loading: !sharedCache.data,
    error: null
  });

  // Track if component is mounted to prevent state updates after unmount
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  // Fetch problems with caching logic
  const fetchProblems = useCallback(async () => {
    // Check if we have valid cached data
    const now = Date.now();
    const isCacheValid = sharedCache.data && 
      sharedCache.timestamp && 
      (now - sharedCache.timestamp) < CACHE_DURATION;

    if (isCacheValid) {
      console.log('📋 useProblemsCache: Using cached data');
      if (isMounted.current) {
        setState(prev => ({ 
          ...prev, 
          problems: sharedCache.data, 
          loading: false 
        }));
      }
      return;
    }

    // If already loading, wait for existing request
    if (sharedCache.isLoading && sharedCache.loadingPromise) {
      console.log('📋 useProblemsCache: Waiting for existing request');
      try {
        const problems = await sharedCache.loadingPromise;
        if (isMounted.current) {
          setState(prev => ({ ...prev, problems, loading: false }));
        }
      } catch (error) {
        if (isMounted.current) {
          setState(prev => ({ ...prev, loading: false, error: error.message }));
        }
      }
      return;
    }

    // Start new fetch
    console.log('📋 useProblemsCache: Fetching fresh data');
    sharedCache.isLoading = true;
    
    if (isMounted.current) {
      setState(prev => ({ ...prev, loading: true, error: null }));
    }

    // Create promise for other instances to wait on
    sharedCache.loadingPromise = (async () => {
      try {
        const response = await api.problems.getAll();
        const problems = response.data.problems || [];
        
        // Update shared cache
        sharedCache.data = problems;
        sharedCache.timestamp = Date.now();
        sharedCache.isLoading = false;
        sharedCache.loadingPromise = null;
        
        console.log('📋 useProblemsCache: Data cached successfully');
        return problems;
      } catch (error) {
        sharedCache.isLoading = false;
        sharedCache.loadingPromise = null;
        throw error;
      }
    })();

    try {
      const problems = await sharedCache.loadingPromise;
      if (isMounted.current) {
        setState({ problems, loading: false, error: null });
      }
    } catch (error) {
      console.error('Failed to fetch problems:', error);
      if (isMounted.current) {
        setState(prev => ({ 
          ...prev, 
          loading: false, 
          error: error.message || 'Failed to load problems'
        }));
      }
    }
  }, []);

  // Fetch on mount
  useEffect(() => {
    fetchProblems();
  }, [fetchProblems]);

  // The problems offered for a new report: a deactivated one is not
  const offered = useMemo(() => state.problems.filter(problem => problem.isActive !== false), [state.problems]);

  // Filter problems by search term
  const filteredProblems = useMemo(() => {
    if (!searchTerm) return offered;
    const lowerSearch = searchTerm.toLowerCase();
    // The plant's name or any of its names in other languages
    return offered.filter(problem =>
      [problem.problemName, ...Object.values(problem.names || {})].some(name => name.toLowerCase().includes(lowerSearch))
    );
  }, [offered, searchTerm]);

  // Force refresh function (clears cache)
  const refresh = useCallback(async () => {
    sharedCache.data = null;
    sharedCache.timestamp = null;
    await fetchProblems();
  }, [fetchProblems]);

  return {
    // Data
    problems: offered,
    allProblems: state.problems,
    filteredProblems,
    loading: state.loading,
    error: state.error,
    
    // Actions
    refresh
  };
}

/**
 * Utility function to clear the problems cache
 * Can be called from outside React components
 */
export function clearProblemsCache() {
  sharedCache.data = null;
  sharedCache.timestamp = null;
  sharedCache.isLoading = false;
  sharedCache.loadingPromise = null;
  console.log('📋 Problems cache cleared');
}

export default useProblemsCache;
