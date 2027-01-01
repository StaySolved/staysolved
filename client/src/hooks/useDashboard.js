// hooks/useDashboard.js

import { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../utils/apiClient';
import { handleApiError } from '../utils/apiUtils';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../components/app/common/Modal/ConfirmProvider';
import { plantToday, plantDayOffset } from '../i18n/format';

export function useDashboard() {
  const { t } = useTranslation('safety');
  const confirm = useConfirm();
  // State
  const [incidents, setIncidents] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  
  // Filters
  const [filters, setFilters] = useState({
    status: '',
    type: '',
    dateRange: '30'
  });
  
  // Pagination
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalItems: 0,
    itemsPerPage: 10
  });

  // Calculate date range
  const getDateRange = useCallback(() => {
    if (!filters.dateRange || filters.dateRange === 'all') {
      return {};
    }
    
    // The plant's calendar days
    const days = parseInt(filters.dateRange);
    return {
      startDate: plantDayOffset(-days),
      endDate: plantToday()
    };
  }, [filters.dateRange]);

  // Fetch analytics
  const fetchAnalytics = useCallback(async () => {
    try {
      setAnalyticsLoading(true);
      
      const dateRange = getDateRange();
      const response = await api.safety.getAnalytics(dateRange);
      
      const analyticsData = response.data?.analytics || response.analytics;
      setAnalytics(analyticsData);
      
    } catch (err) {
      // Analytics unavailable - dashboard should work without analytics
    } finally {
      setAnalyticsLoading(false);
    }
  }, [getDateRange]);

  // Fetch incidents
  const fetchIncidents = useCallback(async (page = 1) => {
    try {
      setLoading(true);
      setError('');

      const params = {
        page,
        limit: pagination.itemsPerPage,
        ...getDateRange()
      };

      // Add filters
      if (filters.status) params.status = filters.status;
      if (filters.type) params.incidentTypes = filters.type;
      if (searchTerm.trim()) params.q = searchTerm.trim();

      const response = await api.safety.incidents.getAll(params);
      
      const responseData = response.data || response;
      const incidentsData = responseData.incidents || [];
      const paginationData = responseData.pagination || {};

      setIncidents(incidentsData);
      setPagination(prev => ({
        ...prev,
        currentPage: paginationData.currentPage || page,
        totalPages: paginationData.totalPages || 1,
        totalItems: paginationData.totalItems || incidentsData.length,
        itemsPerPage: paginationData.itemsPerPage || prev.itemsPerPage
      }));

    } catch (err) {
      handleApiError(err, setError);
    } finally {
      setLoading(false);
    }
  }, [filters, searchTerm, pagination.itemsPerPage, getDateRange]);

  // Load data on mount and filter changes
  useEffect(() => {
    fetchIncidents(1);
    fetchAnalytics();
  }, [filters.status, filters.type, filters.dateRange, fetchIncidents, fetchAnalytics]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchIncidents(1);
    }, 500);

    return () => clearTimeout(timer);
  }, [searchTerm, fetchIncidents]);

  // Update filter
  const updateFilter = useCallback((key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  }, []);

  // Export data
  const exportData = useCallback(async (format = 'csv') => {
    try {
      const params = {
        format,
        ...getDateRange()
      };
      
      if (filters.status) params.status = filters.status;
      if (filters.type) params.incidentTypes = filters.type;
      if (searchTerm.trim()) params.q = searchTerm.trim();

      // Through the API client, which signs the request as every other call does
      const response = await api.safety.incidents.export(params);
      const body = format === 'csv' ? response.data : JSON.stringify(response.data, null, 2);
      const blob = new Blob([body], { type: format === 'csv' ? 'text/csv' : 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `safety-incidents-${plantToday()}.${format}`;
      link.click();
      window.URL.revokeObjectURL(url);

    } catch (err) {
      handleApiError(err, setError);
    }
  }, [filters, searchTerm, getDateRange]);

  // Delete incident
  const deleteIncident = useCallback(async (incidentId) => {
    if (!(await confirm({ message: t('shared.deleteIncidentQuestion'), confirmText: t('common:actions.delete') }))) return;

    try {
      await api.safety.incidents.delete(incidentId);
      await fetchIncidents(pagination.currentPage);
      await fetchAnalytics();
    } catch (err) {
      handleApiError(err, setError);
    }
  }, [fetchIncidents, fetchAnalytics, pagination.currentPage, confirm, t]);

  // Calculate dashboard stats
  const stats = useMemo(() => {
    // Use analytics if available
    if (analytics?.totalStats?.[0]) {
      const totalStats = analytics.totalStats[0];
      return {
        total: totalStats.totalIncidents || 0,
        open: totalStats.openIncidents || 0,
        critical: analytics.requiresEscalation?.[0]?.count || 0,
        avgResolution: totalStats.avgResolutionTime ? 
          Math.round(totalStats.avgResolutionTime / (1000 * 60 * 60 * 24)) : 0
      };
    }
    
    // Fallback to client-side calculation
    return {
      total: pagination.totalItems,
      open: incidents.filter(i => i.status !== 'closed').length,
      critical: incidents.filter(i => 
        i.riskAssessment?.riskLevel === 'critical' || i.requiresEscalation
      ).length,
      avgResolution: 0
    };
  }, [analytics, incidents, pagination.totalItems]);

  // Chart data transformations
  const chartData = useMemo(() => {
    if (!analytics) return null;

    return {
      monthlyTrend: analytics.trends || [],
      typeDistribution: analytics.byType || [],
      byStatus: analytics.byStatus || []
    };
  }, [analytics]);

  return {
    // Data
    incidents,
    analytics: chartData,
    stats,
    loading,
    analyticsLoading,
    error,
    
    // Filters
    filters,
    searchTerm,
    setSearchTerm,
    updateFilter,
    
    // Pagination
    pagination,
    changePage: (page) => fetchIncidents(page),
    
    // Actions
    exportData,
    deleteIncident,
    refresh: () => {
      fetchIncidents(pagination.currentPage);
      fetchAnalytics();
    }
  };
}