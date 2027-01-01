// client/src/hooks/useTimelineData.js
// Custom hook for managing production line timeline data and filtering

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import i18n from '../i18n';
import { errorMessage } from '../i18n/errors';
import { api } from '../utils/apiClient';
import { getCurrentESTDate } from '../utils/timezone/timezoneUtils';
import { useAddressFilters } from './useAddressFilters';

// (notes: a note on the line with no call)
// (purchases: what was bought for the line or something on it, once it arrived)
export const ALL_EVENT_TYPES = ['issues', 'changeovers', 'parameters', 'quality', 'workNotes', 'notes', 'purchases'];

// The filters as the timeline's address holds them (useAddressFilters): a link from Issue
// Analytics or the tour carries them, and useViews keeps and names them. No dates is today.
const ADDRESS_DEFAULTS = { line: '', from: '', to: '', shift: 'all', types: '', actor: '', search: '' };
// The hook's name for each filter, and the address's
const ADDRESS_KEY = { lineId: 'line', startDate: 'from', endDate: 'to', shift: 'shift', actor: 'actor', search: 'search' };

/**
 * The timeline's filters live in the page's address; only the page of results is its own.
 */
export function useTimelineData() {
  const { filters, setFilters } = useAddressFilters(ADDRESS_DEFAULTS);
  const [page, setPage] = useState(1);
  const today = getCurrentESTDate();
  const filterState = useMemo(() => ({
    lineId: filters.line,
    startDate: filters.from || today,
    endDate: filters.to || today,
    shift: filters.shift,
    eventTypes: new Set(filters.types ? filters.types.split(',').filter(type => ALL_EVENT_TYPES.includes(type)) : ALL_EVENT_TYPES),
    actor: filters.actor,
    search: filters.search,
    page
  }), [filters, today, page]);

  const [dataState, setDataState] = useState({
    events: [],
    summary: { issues: 0, changeovers: 0, parameters: 0, quality: 0, workNotes: 0, total: 0 },
    pagination: { page: 1, limit: 50, total: 0, totalPages: 0 },
    line: null,
    loading: false,
    error: null
  });

  const [lines, setLines] = useState([]);
  const [linesLoading, setLinesLoading] = useState(true);
  const searchDebounceRef = useRef(null);

  // One filter changed: into the address (a date of today says none), back to the first page
  const updateFilter = useCallback((key, value) => {
    if (key === 'page') { setPage(value); return; }
    const dated = (key === 'startDate' || key === 'endDate') && value === getCurrentESTDate() ? '' : value;
    setFilters({ [ADDRESS_KEY[key]]: dated });
    setPage(1);
  }, [setFilters]);

  // Toggle an event type on/off (all of them says none)
  const toggleEventType = useCallback((type) => {
    const next = new Set(filterState.eventTypes);
    if (next.has(type)) next.delete(type); else next.add(type);
    setFilters({ types: next.size === ALL_EVENT_TYPES.length ? '' : [...next].sort().join(',') });
    setPage(1);
  }, [filterState.eventTypes, setFilters]);

  // Reset filters
  const resetFilters = useCallback(() => {
    // (keeps the line)
    setFilters({ from: '', to: '', shift: '', types: '', actor: '', search: '' });
    setPage(1);
  }, [setFilters]);

  // Fetch line list on mount
  useEffect(() => {
    const fetchLines = async () => {
      try {
        const response = await api.lines.getAll({ fields: 'basic' });
        setLines(response.data.lines || []);
      } catch (err) {
        console.error('Failed to fetch machines:', err);
      } finally {
        setLinesLoading(false);
      }
    };
    fetchLines();
  }, []);

  // Fetch timeline data when filters change
  const fetchTimeline = useCallback(async () => {
    if (!filterState.lineId) {
      setDataState(prev => ({
        ...prev,
        events: [],
        summary: { issues: 0, changeovers: 0, parameters: 0, quality: 0, workNotes: 0, total: 0 },
        pagination: { page: 1, limit: 50, total: 0, totalPages: 0 },
        line: null,
        loading: false,
        error: null
      }));
      return;
    }

    setDataState(prev => ({ ...prev, loading: true, error: null }));

    try {
      const params = {
        lineId: filterState.lineId,
        startDate: filterState.startDate,
        endDate: filterState.endDate,
        page: filterState.page,
        limit: 50
      };

      if (filterState.shift !== 'all') params.shift = filterState.shift;
      if (filterState.eventTypes.size < ALL_EVENT_TYPES.length) {
        params.eventTypes = Array.from(filterState.eventTypes).join(',');
      }
      if (filterState.actor) params.actor = filterState.actor;
      if (filterState.search.trim()) params.search = filterState.search.trim();

      const response = await api.timeline.getEvents(params);
      const data = response.data;

      setDataState({
        events: data.events || [],
        summary: data.summary || { issues: 0, changeovers: 0, parameters: 0, quality: 0, workNotes: 0, total: 0 },
        pagination: data.pagination || { page: 1, limit: 50, total: 0, totalPages: 0 },
        line: data.line || null,
        loading: false,
        error: null
      });
    } catch (err) {
      setDataState(prev => ({
        ...prev,
        loading: false,
        error: err ? errorMessage(err, 'reports:timeline.loadFailed') : i18n.t('reports:timeline.loadFailed')
      }));
    }
  }, [filterState.lineId, filterState.startDate, filterState.endDate, filterState.shift, filterState.eventTypes, filterState.actor, filterState.search, filterState.page]);

  // Debounce search, immediate for other filters
  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    if (filterState.search !== '') {
      searchDebounceRef.current = setTimeout(fetchTimeline, 300);
    } else {
      fetchTimeline();
    }

    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
    // fetchTimeline already depends on filterState.search via useCallback deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchTimeline]);

  return {
    filterState,
    updateFilter,
    toggleEventType,
    resetFilters,
    lines,
    linesLoading,
    events: dataState.events,
    summary: dataState.summary,
    pagination: dataState.pagination,
    line: dataState.line,
    loading: dataState.loading,
    error: dataState.error
  };
}
