// client/src/components/app/AuditLog/hooks/useAuditLog.js
// The trail's data: a page of the log for the filters set, the choices the filters offer,
// and the export of a date range.

import { useState, useEffect, useCallback } from 'react';

import { useTranslation } from 'react-i18next';

import { api } from '../../../../utils/apiClient';
import { saveCsvFile } from '../../../../utils/csv';
import { errorMessage } from '../../../../i18n/errors';

import { useNotifications } from '../../../../hooks/useNotifications';

const NO_FILTERS = { action: '', category: '', search: '', startDate: '', endDate: '' };
const PAGE_SIZE = 50;

/** Only the filters that are set */
const setOnly = filters => Object.fromEntries(Object.entries(filters).filter(([, value]) => value));

export function useAuditLog() {
  const { t } = useTranslation('admin');
  const { showNotification } = useNotifications();

  const [state, setState] = useState({ logs: [], pagination: { page: 1, pages: 1, total: 0 }, loading: false, error: '' });
  const [choices, setChoices] = useState({ actions: [], categories: [] });
  // What the fields hold, and what the list was last asked for
  const [filters, setFilters] = useState(NO_FILTERS);
  const [applied, setApplied] = useState(NO_FILTERS);

  const load = useCallback(async (page, asked) => {
    setState(prev => ({ ...prev, loading: true, error: '' }));
    try {
      const response = await api.auditLog.list({ page, limit: PAGE_SIZE, ...setOnly(asked) });
      setState({ logs: response.data.logs, pagination: response.data.pagination, loading: false, error: '' });
    } catch (err) {
      setState(prev => ({ ...prev, loading: false, error: t('auditLog.loadFailed', { error: errorMessage(err) }) }));
    }
  }, [t]);

  useEffect(() => { load(1, applied); }, [load, applied]);

  useEffect(() => {
    let current = true;
    // The list still reads without them; the filters then offer nothing to pick
    api.auditLog.choices().then((response) => { if (current) setChoices(response.data); }).catch(() => {});
    return () => { current = false; };
  }, []);

  const updateFilter = useCallback((name, value) => setFilters(prev => ({ ...prev, [name]: value })), []);
  const applyFilters = useCallback(() => setApplied(filters), [filters]);
  const clearFilters = useCallback(() => { setFilters(NO_FILTERS); setApplied(NO_FILTERS); }, []);
  const goToPage = useCallback(page => load(page, applied), [load, applied]);

  const exportRange = useCallback(async () => {
    if (!filters.startDate || !filters.endDate) {
      showNotification({ type: 'warning', message: t('auditLog.exportNeedsDates') });
      return;
    }
    try {
      const { startDate, endDate, action, category } = filters;
      const response = await api.auditLog.export({ format: 'csv', ...setOnly({ startDate, endDate, action, category }) });
      if (typeof response.data === 'string') saveCsvFile(`audit-log-${startDate}-to-${endDate}.csv`, response.data);
      showNotification({ type: 'success', message: t('auditLog.exported') });
    } catch (err) {
      showNotification({ type: 'error', message: t('auditLog.exportFailed', { error: errorMessage(err) }) });
    }
  }, [filters, showNotification, t]);

  return {
    ...state,
    choices,
    filters,
    activeFilterCount: Object.keys(setOnly(applied)).length,
    updateFilter,
    applyFilters,
    clearFilters,
    goToPage,
    exportRange
  };
}

export default useAuditLog;
