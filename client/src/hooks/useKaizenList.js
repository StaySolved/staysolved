// client/src/hooks/useKaizenList.js
// Custom hook for Kaizen list data management

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../utils/apiClient';
import { useAddressFilters } from './useAddressFilters';

// ============= CONSTANTS =============
// The filters live in the page's address (useAddressFilters), so useViews keeps and names them
const DEFAULT_FILTERS = {
  status: '',
  impactArea: '',
  sortBy: 'createdAt',
  sortOrder: 'desc'
};

const DEFAULT_PAGINATION = {
  currentPage: 1,
  totalPages: 1,
  totalKaizens: 0,
  limit: 10,
  hasNextPage: false,
  hasPrevPage: false
};

/**
 * Custom hook for managing Kaizen list data
 * Handles fetching, filtering, pagination, and local updates
 */
export function useKaizenList() {
  const { t } = useTranslation('improve');
  // ============= STATE =============
  const [state, setState] = useState({
    kaizens: [],
    loading: true,
    error: ''
  });

  const { filters, setFilters } = useAddressFilters(DEFAULT_FILTERS);
  const [counts, setCounts] = useState(null);
  // What the kaizens that are done saved, added up by unit: [{ unit, amount, count }]
  const [saved, setSaved] = useState([]);
  const [pagination, setPagination] = useState(DEFAULT_PAGINATION);

  // ============= FETCH KAIZENS =============
  const fetchKaizens = useCallback(async () => {
    try {
      setState(prev => ({ ...prev, loading: true, error: '' }));

      const params = {
        page: pagination.currentPage,
        limit: pagination.limit,
        sortBy: filters.sortBy,
        sortOrder: filters.sortOrder,
        ...(filters.status && { status: filters.status }),
        ...(filters.impactArea && { impactArea: filters.impactArea })
      };

      const response = await api.kaizen.getAll(params);

      // Handle different response structures
      const kaizenData = response.kaizens || response.data?.kaizens || [];
      const paginationData = response.pagination || response.data?.pagination || {};

      setState(prev => ({
        ...prev,
        kaizens: kaizenData,
        loading: false
      }));

      setPagination(prev => ({
        ...prev,
        ...paginationData
      }));

    } catch (err) {
      console.error('Error fetching kaizens:', err);
      setState(prev => ({
        ...prev,
        error: err.response?.data?.message || err.message || t('useKaizenList.failedToLoadSuggestionsPlease'),
        loading: false
      }));
    }
  }, [filters, pagination.currentPage, pagination.limit, t]);

  // The cards above the list count every suggestion in the plant, not just this page
  const fetchCounts = useCallback(async () => {
    try {
      const response = await api.kaizen.getStats();
      setCounts(response.stats || response.data?.stats || null);
      setSaved(response.saved || response.data?.saved || []);
    } catch (err) {
      // The cards fall back to counting the page on screen
    }
  }, []);

  // ============= EFFECTS =============
  useEffect(() => {
    fetchKaizens();
    fetchCounts();
  }, [fetchKaizens, fetchCounts]);

  // ============= FILTER HANDLERS =============
  const handleFilterChange = useCallback((name, value) => {
    setFilters({ [name]: value });
    setPagination(prev => ({ ...prev, currentPage: 1 }));
  }, [setFilters]);

  const clearFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    setPagination(prev => ({ ...prev, currentPage: 1 }));
  }, [setFilters]);

  // ============= PAGINATION HANDLERS =============
  const handlePageChange = useCallback((newPage) => {
    setPagination(prev => ({ ...prev, currentPage: newPage }));
  }, []);

  // ============= LOCAL UPDATE HANDLERS =============
  const handleKaizenUpdate = useCallback((updatedKaizen) => {
    setState(prev => ({
      ...prev,
      kaizens: prev.kaizens.map(kaizen =>
        kaizen._id === updatedKaizen._id ? updatedKaizen : kaizen
      )
    }));
    fetchCounts();
  }, [fetchCounts]);

  const handleKaizenDelete = useCallback((kaizenId) => {
    setState(prev => ({
      ...prev,
      kaizens: prev.kaizens.filter(kaizen => kaizen._id !== kaizenId)
    }));

    // Update total count
    setPagination(prev => ({
      ...prev,
      totalKaizens: Math.max(0, prev.totalKaizens - 1)
    }));
    fetchCounts();
  }, [fetchCounts]);

  // ============= COMPUTED VALUES =============
  const hasActiveFilters = useMemo(() => {
    return filters.status !== '' || filters.impactArea !== '';
  }, [filters.status, filters.impactArea]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.status) count++;
    if (filters.impactArea) count++;
    return count;
  }, [filters.status, filters.impactArea]);

  // Stats for the page header
  const stats = useMemo(() => {
    const statusCounts = state.kaizens.reduce((acc, kaizen) => {
      acc[kaizen.status] = (acc[kaizen.status] || 0) + 1;
      return acc;
    }, {});

    if (counts) {
      return {
        total: counts.totalSuggestions,
        pending: counts.pending,
        approved: counts.approved,
        inProgress: counts.inProgress,
        completed: counts.completed,
        rejected: counts.rejected
      };
    }

    return {
      total: pagination.totalKaizens,
      pending: statusCounts.pending || 0,
      approved: statusCounts.approved || 0,
      inProgress: statusCounts.in_progress || 0,
      completed: statusCounts.completed || 0,
      rejected: statusCounts.rejected || 0
    };
  }, [state.kaizens, pagination.totalKaizens, counts]);

  // ============= RETURN =============
  return {
    // Data
    kaizens: state.kaizens,
    loading: state.loading,
    error: state.error,

    // Filters
    filters,
    hasActiveFilters,
    activeFilterCount,
    handleFilterChange,
    clearFilters,

    // Pagination
    pagination,
    handlePageChange,

    // Stats
    stats,
    saved,

    // Actions
    refresh: fetchKaizens,
    handleKaizenUpdate,
    handleKaizenDelete
  };
}
