// client/src/hooks/useShiftReportData.js
// Custom hook for managing shift report data, filtering, and analytics

import { useState, useEffect, useCallback, useMemo } from 'react';
import i18n from '../i18n';
import { errorMessage as errorMessageFor } from '../i18n/errors';
import { localName } from '../i18n/names';
import { api } from '../utils/apiClient';
import { 
  getCurrentESTDate,
  formatInESTDateOnly,
  getShiftForTime,
  lastFinishedShift,
  formatUTCForESTDateInput
} from '../utils/timezone/timezoneUtils';
import { usePlantTerms } from '../components/app/context/PlantSettingsContext';
import { plantDayOffset } from '../i18n/format';
import { useAddressFilters } from './useAddressFilters';

const DAY_MS = 24 * 60 * 60 * 1000;
// The trend chart's days (see generateTrendData)
const TREND_DAYS = 14;

/**
 * The span of report times to ask the server for: the chosen dates and the trend's last
 * 14 days, with a day's margin on each side for the plant's timezone. The page still
 * filters by plant date and shift itself; this only keeps it from downloading every issue
 * the plant ever logged.
 */
function reportRange({ date, endDate, dateView }) {
  const last = dateView === 'range' ? endDate : date;
  const now = Date.now();
  const from = Math.min(new Date(`${date}T00:00:00Z`).getTime(), now - TREND_DAYS * DAY_MS) - DAY_MS;
  const to = Math.max(new Date(`${last}T00:00:00Z`).getTime(), now) + 2 * DAY_MS;
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}

// The hook's name for each filter, and the address's
const ADDRESS_KEY = { shift: 'shift', selectedLine: 'line', date: 'date', endDate: 'to', dateView: 'view' };

/**
 * Custom hook that manages shift report data, filtering, and trend generation
 * Follows the pattern established by useDashboardData
 */
export function useShiftReportData() {
  const terms = usePlantTerms();
  // The filters live in the page's address (useAddressFilters), so useViews keeps and names
  // them. It opens on the shift that just ended, what the next shift needs
  // first: that shift and its day are said by no address, so a view kept or saved on
  // them opens on the shift that has just ended when it is opened.
  const opensOn = useMemo(() => {
    const last = lastFinishedShift();
    return { shift: last?.shift || 'all', line: 'all', date: last?.date || getCurrentESTDate(), to: '', view: 'single' };
  }, []);
  const { filters, setFilters } = useAddressFilters(opensOn);
  const filterState = useMemo(() => ({
    shift: filters.shift,
    selectedLine: filters.line,
    date: filters.date,
    endDate: filters.to || filters.date,
    dateView: filters.view
  }), [filters]);

  // Consolidated data state
  const [dataState, setDataState] = useState({
    lines: [],
    issues: [],
    loading: true,
    error: null
  });

  // Trend data (separate as it's derived)
  const [trendData, setTrendData] = useState([]);

  // Filter state updater
  const updateFilter = useCallback((key, value) => {
    setFilters({ [ADDRESS_KEY[key]]: value });
  }, [setFilters]);

  // Reset filters: every shift of today
  const resetFilters = useCallback(() => {
    setFilters({ shift: 'all', line: '', date: getCurrentESTDate(), to: '', view: '' });
  }, [setFilters]);

  // Generate trend data from issues
  const generateTrendData = useCallback((issuesData) => {
    if (!issuesData || !issuesData.length) {
      setTrendData([]);
      return;
    }
    
    // The plant's last days, as each issue's shiftDate names them (the UTC day ran a day
    // ahead every evening in the Americas, so today's column was missing)
    const trendDays = TREND_DAYS;
    const dayLabels = [];
    
    for (let i = trendDays - 1; i >= 0; i--) {
      dayLabels.push(plantDayOffset(-i));
    }
    
    const trend = dayLabels.map(dayStr => {
      const dayIssues = issuesData.filter(issue => {
        const issueDateStr = formatInESTDateOnly(issue.createdAt).replace(/\//g, '-');
        const formattedDayStr = formatInESTDateOnly(dayStr + 'T00:00:00Z').replace(/\//g, '-');
        return issueDateStr === formattedDayStr;
      });
      
      const openCount = dayIssues.filter(issue => issue.status === 'open').length;
      const inProgressCount = dayIssues.filter(issue => issue.status === 'in_progress').length;
      const resolvedCount = dayIssues.filter(issue => issue.status === 'resolved').length;
      
      return {
        date: dayStr,
        open: openCount,
        in_progress: inProgressCount,
        resolved: resolvedCount,
        total: openCount + inProgressCount + resolvedCount
      };
    });
    
    setTrendData(trend);
  }, []);

  // Fetch shift data
  const fetchShiftData = useCallback(async () => {
    setDataState(prev => ({ ...prev, loading: true, error: null }));
    
    try {
      // Use fields=basic for fast loading - only need _id and lineName for filters
      // Issues are fetched separately via api.lines.getIssues()
      const linesResponse = await api.lines.getAll({ fields: 'basic' });
      const linesList = linesResponse.data.lines || [];
      
      // No lines yet: nothing to report, show the empty state instead of asking for issues
      if (linesList.length === 0) {
        setDataState({ lines: [], issues: [], loading: false, error: null });
        generateTrendData([]);
        return;
      }

      const lineIds = linesList.map(m => m._id).join(',');
      const response = await api.lines.getIssues(lineIds, reportRange(filterState));
      let issuesData = response.data.issues || [];

      // Ensure each issue has line data
      // The lines list carries each line's names in other languages
      const lineById = new Map(linesList.map(m => [String(m._id), m]));
      issuesData = issuesData.map(issue => ({
        ...issue,
        line: lineById.get(String(issue.line?._id || issue.line)) || issue.line || { name: i18n.t('reports:shiftReport.unknownLine') },
      }));

      setDataState({
        lines: linesList,
        issues: issuesData,
        loading: false,
        error: null
      });
      
      generateTrendData(issuesData);
      
    } catch (error) {
      const errorMessage = error ? errorMessageFor(error, 'reports:shiftReport.loadFailed') : i18n.t('reports:shiftReport.loadFailed');
      setDataState(prev => ({
        ...prev,
        loading: false,
        error: errorMessage
      }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch when the dates change, not the other filters
  }, [generateTrendData, filterState.date, filterState.endDate, filterState.dateView]);

  // Initial data load
  useEffect(() => {
    fetchShiftData();
  }, [fetchShiftData]);

  // Filtered and sorted issues
  const filteredIssues = useMemo(() => {
    if (!dataState.issues.length) return [];
    
    const { shift, selectedLine, date, endDate, dateView } = filterState;
    
    const filtered = dataState.issues.filter(issue => {
      // Line filter
      if (selectedLine !== 'all') {
        const lineId = issue.line?._id || issue.lineId;
        if (lineId !== selectedLine) {
          return false;
        }
      }
      
      // Date filter
      // The shift's own date (a night shift's small hours belong to the evening before),
      // stored when the issue was reported; older issues go by their report time
      const issueDateStr = issue.shiftDate || formatUTCForESTDateInput(issue.createdAt);
      
      if (dateView === 'single' && date !== issueDateStr) {
        return false;
      } else if (dateView === 'range') {
        if (issueDateStr < date || issueDateStr > endDate) {
          return false;
        }
      }

      // Shift filter
      if (shift === 'all') return true;
      
      const issueShift = issue.shiftKey || getShiftForTime(issue.createdAt);
      return shift === issueShift;
    });

    // Sort by line name, then by date
    return [...filtered].sort((a, b) => {
      const lineNameA = a.line?.name || i18n.t('reports:shiftReport.unknownLine');
      const lineNameB = b.line?.name || i18n.t('reports:shiftReport.unknownLine');
      
      if (lineNameA < lineNameB) return -1;
      if (lineNameA > lineNameB) return 1;
      
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }, [dataState.issues, filterState]);

  // Summary statistics
  const shiftSummary = useMemo(() => ({
    totalIssues: filteredIssues.length,
    resolvedIssues: filteredIssues.filter(issue => issue.status === 'resolved').length,
    openIssues: filteredIssues.filter(issue => issue.status === 'open').length,
    inProgressIssues: filteredIssues.filter(issue => issue.status === 'in_progress').length,
  }), [filteredIssues]);

  // Issues by line for chart
  const issuesByLine = useMemo(() => {
    if (!filteredIssues.length) return [];
    
    const lineMap = {};
    
    filteredIssues.forEach(issue => {
      const lineName = issue.line?.name || i18n.t('reports:shiftReport.unknownLine');
      if (!lineMap[lineName]) {
        lineMap[lineName] = { lineName, names: issue.line?.names, open: 0, in_progress: 0, resolved: 0, total: 0 };
      }
      
      lineMap[lineName][issue.status]++;
      lineMap[lineName].total++;
    });
    
    return Object.values(lineMap).sort((a, b) => b.total - a.total).slice(0, 10);
  }, [filteredIssues]);

  // Root cause distribution for chart
  const rootCauseDistribution = useMemo(() => {
    if (!filteredIssues.length) return [];
    
    const resolvedIssues = filteredIssues.filter(issue => 
      issue.status === 'resolved' && issue.resolution?.rootCause
    );
    
    const rootCauseCounts = {};
    
    resolvedIssues.forEach(issue => {
      const rootCause = issue.resolution.rootCause;
      if (!rootCauseCounts[rootCause]) {
        rootCauseCounts[rootCause] = 0;
      }
      rootCauseCounts[rootCause]++;
    });
    
    return Object.entries(rootCauseCounts).map(([cause, count]) => ({
      name: cause,
      value: count,
      id: cause
    }));
  }, [filteredIssues]);

  // Get selected line name
  const getSelectedLineName = useCallback(() => {
    if (filterState.selectedLine === 'all') return i18n.t('analytics:issues.allLines', { lines: terms.lines });
    const line = dataState.lines.find(m => m._id === filterState.selectedLine);
    return localName(line, 'name', i18n.language) || i18n.t('reports:shiftReport.unknownLine');
  }, [filterState.selectedLine, dataState.lines, terms]);

  return {
    // Filter state and actions
    filterState,
    updateFilter,
    resetFilters,
    
    // Data state
    lines: dataState.lines,
    issues: dataState.issues,
    loading: dataState.loading,
    error: dataState.error,
    
    // Derived data
    filteredIssues,
    shiftSummary,
    issuesByLine,
    rootCauseDistribution,
    trendData,
    
    // Actions
    refresh: fetchShiftData,
    
    // Helpers
    getSelectedLineName
  };
}
