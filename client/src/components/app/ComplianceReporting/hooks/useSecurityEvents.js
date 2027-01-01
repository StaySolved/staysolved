// client/src/components/app/ComplianceReporting/hooks/useSecurityEvents.js
// The Security Events tab: the events with their filters and pages, acknowledging one,
// and the CSV export.

import { useState, useEffect, useCallback } from 'react';

import { api } from '../../../../utils/apiClient';
import i18n from '../../../../i18n';
import { errorMessage } from '../../../../i18n/errors';
import { saveCsvFile } from '../../../../utils/csv';
import { plantToday } from '../../../../i18n/format';

import { useNotifications } from '../../../../hooks/useNotifications';

/**
 * @param {Object} options
 * @param {boolean} options.active - the tab is open (it loads when opened)
 * @param {Function} options.setLoading - the page's loading flag
 * @param {Function} options.setError - the page's error line
 */
export function useSecurityEvents({ active, setLoading, setError }) {
  const { showNotification } = useNotifications();

  const [securityEvents, setSecurityEvents] = useState([]);
  const [securityPagination, setSecurityPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [securitySummary, setSecuritySummary] = useState({});
  const [securityFilters, setSecurityFilters] = useState({ eventType: '', severity: '', acknowledged: '' });
  const [acknowledgingEvent, setAcknowledgingEvent] = useState(null);
  const [acknowledgingResolution, setAcknowledgingResolution] = useState('');

  const fetchSecurityEvents = useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 50 };
      if (securityFilters.eventType) params.eventType = securityFilters.eventType;
      if (securityFilters.severity) params.severity = securityFilters.severity;
      if (securityFilters.acknowledged !== '') params.acknowledged = securityFilters.acknowledged;
      const [eventsRes, summaryRes] = await Promise.all([
        api.securityEvents.list(params),
        api.securityEvents.summary()
      ]);
      const ed = eventsRes.data?.data || eventsRes.data;
      const sd = summaryRes.data?.data || summaryRes.data;
      setSecurityEvents(ed.events || []);
      setSecurityPagination(ed.pagination || { page: 1, pages: 1, total: 0 });
      setSecuritySummary(sd);
    } catch (err) {
      setError(errorMessage(err, 'compliance:errors.loadSecurity'));
    } finally {
      setLoading(false);
    }
  }, [securityFilters, setLoading, setError]);

  useEffect(() => {
    if (active) fetchSecurityEvents();
  }, [active, fetchSecurityEvents]);

  const handleAcknowledgeEvent = async (eventId, resolution) => {
    try {
      await api.securityEvents.acknowledge(eventId, { resolution });
      showNotification({ type: 'success', message: i18n.t('compliance:security.acknowledged') });
      fetchSecurityEvents();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:security.acknowledgeFailed') });
    }
  };

  const handleExportSecurityEvents = async () => {
    try {
      const response = await api.securityEvents.export({
        format: 'csv',
        ...(securityFilters.eventType && { eventType: securityFilters.eventType }),
        ...(securityFilters.severity && { severity: securityFilters.severity }),
        ...(securityFilters.acknowledged !== '' && { acknowledged: securityFilters.acknowledged })
      });
      const data = response.data;
      if (typeof data === 'string') saveCsvFile(`security-events-${plantToday()}.csv`, data);
      showNotification({ type: 'success', message: i18n.t('compliance:security.exported') });
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:security.exportFailed') });
    }
  };

  return {
    securityEvents,
    securityPagination,
    securitySummary,
    securityFilters,
    setSecurityFilters,
    fetchSecurityEvents,
    handleExportSecurityEvents,

    // Acknowledging an event in its row
    acknowledgingEvent,
    setAcknowledgingEvent,
    acknowledgingResolution,
    setAcknowledgingResolution,
    handleAcknowledgeEvent
  };
}

export default useSecurityEvents;
