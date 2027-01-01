// hooks/useIncidentList.js

import { useState, useEffect, useCallback } from 'react';
import { api } from '../utils/apiClient';
import { handleApiError } from '../utils/apiUtils';


export function useIncidentList() {
  // State
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  
  // Filters
  const [filters, setFilters] = useState({
    status: 'all',
    type: 'all',
    startDate: '',
    endDate: ''
  });
  
  // Pagination
  const [pagination, setPagination] = useState({
    page: 1,
    itemsPerPage: 10,
    totalPages: 1,
    totalItems: 0,
    hasNextPage: false,
    hasPrevPage: false
  });

  // Fetch incidents
  const fetchIncidents = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      
      const params = {
        page: pagination.page,
        limit: pagination.itemsPerPage
      };
      
      // Add filters only if not 'all'
      if (filters.status !== 'all') params.status = filters.status;
      if (filters.type !== 'all') params.incidentTypes = filters.type;
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;
      
      const response = await api.safety.incidents.getAll(params);
      
      // Set incidents with escalation status
      const incidentsData = response.data.incidents || [];
      
      // Client-side risk level filtering (since server doesn't support it)
      let filteredIncidents = incidentsData;
      if (filters.riskLevel !== 'all') {
        filteredIncidents = incidentsData.filter(incident => 
          incident.riskAssessment?.riskLevel === filters.riskLevel
        );
      }
      
      setIncidents(filteredIncidents);
      
      // Update pagination from server response
      const paginationData = response.data.pagination;
      if (paginationData) {
        setPagination(prev => ({
          ...prev,
          totalPages: paginationData.totalPages,
          totalItems: paginationData.totalItems,
          hasNextPage: paginationData.hasNextPage,
          hasPrevPage: paginationData.hasPrevPage
        }));
      }
      
    } catch (err) {
      handleApiError(err, setError);
    } finally {
      setLoading(false);
    }
  }, [filters, pagination.page, pagination.itemsPerPage]);

  // Fetch on mount and when dependencies change
  useEffect(() => {
    fetchIncidents();
  }, [fetchIncidents]);

  // Update filter
  const updateFilter = useCallback((filterName, value) => {
    setFilters(prev => ({ ...prev, [filterName]: value }));
    setPagination(prev => ({ ...prev, page: 1 })); // Reset to first page
  }, []);

  // Clear all filters
  const clearFilters = useCallback(() => {
    setFilters({
      status: 'all',
      type: 'all',
      startDate: '',
      endDate: ''
    });
    setPagination(prev => ({ ...prev, page: 1 }));
  }, []);

  // Change page
  const changePage = useCallback((newPage) => {
    if (newPage >= 1 && newPage <= pagination.totalPages) {
      setPagination(prev => ({ ...prev, page: newPage }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [pagination.totalPages]);

  // Export incidents
  const exportIncidents = useCallback(async (format = 'csv') => {
    try {
      setExporting(true);
      setError('');
      
      const params = { format };
      
      // Add current filters
      if (filters.status !== 'all') params.status = filters.status;
      if (filters.type !== 'all') params.incidentTypes = filters.type;
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;
      
      const response = await api.safety.incidents.export(params);
      
      // Create and download file
      const timestamp = new Date().getTime();
      const extension = format === 'csv' ? 'csv' : 'json';
      const mimeType = format === 'csv' ? 'text/csv' : 'application/json';
      
      const data = format === 'csv' 
        ? response.data 
        : JSON.stringify(response.data, null, 2);
      
      const blob = new Blob([data], { type: mimeType });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `safety-incidents-${timestamp}.${extension}`;
      document.body.appendChild(link);
      link.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(link);
      
    } catch (err) {
      handleApiError(err, setError);
    } finally {
      setExporting(false);
    }
  }, [filters]);

  // Check if any filters are active
  const hasActiveFilters = filters.status !== 'all' || 
                          filters.type !== 'all' || 
                          filters.startDate || 
                          filters.endDate;

  return {
    // Data
    incidents,
    loading,
    error,
    exporting,
    
    // Filters
    filters,
    updateFilter,
    clearFilters,
    hasActiveFilters,
    
    // Pagination
    pagination,
    changePage,
    
    // Actions
    exportIncidents,
    refreshIncidents: fetchIncidents
  };
}