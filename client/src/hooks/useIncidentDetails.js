// hooks/useIncidentDetails.js

import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../utils/apiClient';
import { handleApiError } from '../utils/apiUtils';
import { hasPermission } from '../utils/permissions';

export function useIncidentDetails(incidentId) {
  const { t } = useTranslation('safety');
  // Core state
  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  
  // UI state
  const [activeTab, setActiveTab] = useState('overview');
  const [submitting, setSubmitting] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  
  // Form visibility
  const [showInvestigationForm, setShowInvestigationForm] = useState(false);
  const [showActionForm, setShowActionForm] = useState(false);
  const [showCloseConfirmation, setShowCloseConfirmation] = useState(false);
  
  // Form data
  const [investigationData, setInvestigationData] = useState({
    rootCause: '',
    findings: '',
    recommendations: ''
  });
  
  const [actionData, setActionData] = useState({
    type: '',
    description: '',
    assignedTo: '',
    targetDate: '',
    notes: ''
  });

  // Fetch incident details
  const fetchIncident = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      
      const response = await api.safety.incidents.getById(incidentId);
      
      // Handle nested response structure
      const incidentData = response.data?.incident || response.incident;
      if (!incidentData) {
        throw new Error('Invalid response structure');
      }
      
      setIncident(incidentData);
      
    } catch (err) {
      handleApiError(err, setError);
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  // Initial fetch
  useEffect(() => {
    if (incidentId) {
      fetchIncident();
    }
  }, [incidentId, fetchIncident]);

  // Clear messages after delay
  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(''), 5000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  // Submit investigation
  const submitInvestigation = useCallback(async () => {
    try {
      setSubmitting(true);
      setError('');
      
      await api.safety.incidents.addInvestigation(incidentId, investigationData);
      
      setSuccess(t('useIncidentDetails.investigationAddedSuccessfully'));
      setShowInvestigationForm(false);
      setInvestigationData({ rootCause: '', findings: '', recommendations: '' });
      
      await fetchIncident();
      
    } catch (err) {
      handleApiError(err, setError);
    } finally {
      setSubmitting(false);
    }
  }, [incidentId, investigationData, fetchIncident, t]);

  // Submit corrective action
  const submitAction = useCallback(async () => {
    try {
      setSubmitting(true);
      setError('');
      
      // Map to server field names
      const actionPayload = {
        action: actionData.description, // Server expects 'action' not 'description'
        type: actionData.type,
        assignedTo: actionData.assignedTo,
        targetDate: actionData.targetDate,
        notes: actionData.notes
      };
      
      await api.safety.incidents.addAction(incidentId, actionPayload);
      
      setSuccess(t('useIncidentDetails.correctiveActionAddedSuccessfully'));
      setShowActionForm(false);
      setActionData({
        type: '',
        description: '',
        assignedTo: '',
        targetDate: '',
        notes: ''
      });
      
      await fetchIncident();
      
    } catch (err) {
      handleApiError(err, setError);
    } finally {
      setSubmitting(false);
    }
  }, [incidentId, actionData, fetchIncident, t]);

  // Update action status
  const updateActionStatus = useCallback(async (actionId, newStatus) => {
    try {
      await api.safety.incidents.updateAction(incidentId, actionId, { status: newStatus });
      setSuccess(t('useIncidentDetails.actionStatusUpdated'));
      await fetchIncident();
    } catch (err) {
      handleApiError(err, setError);
    }
  }, [incidentId, fetchIncident, t]);

  // Close incident
  const closeIncident = useCallback(async () => {
    try {
      setSubmitting(true);
      setError('');
      
      await api.safety.incidents.close(incidentId);
      
      setSuccess(t('useIncidentDetails.incidentClosedSuccessfully'));
      setShowCloseConfirmation(false);
      
      await fetchIncident();
      
    } catch (err) {
      // The reason (actions still to verify) shows on the page, not behind the question
      setShowCloseConfirmation(false);
      handleApiError(err, setError);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  }, [incidentId, fetchIncident, t]);

  // Share incident
  const shareIncident = useCallback(() => {
    const shareUrl = `${window.location.origin}/safety/incidents/${incidentId}`;
    
    if (navigator.share) {
      navigator.share({
        title: t('useIncidentDetails.safetyIncident', { incidentNumber: incident?.incidentNumber }),
        text: t('useIncidentDetails.viewSafetyIncidentDetails'),
        url: shareUrl
      }).catch(err => console.log('Error sharing:', err));
    } else {
      navigator.clipboard.writeText(shareUrl);
      setSuccess(t('useIncidentDetails.linkCopiedToClipboard'));
    }
  }, [incidentId, incident, t]);

  // Download report (simplified for now)
  const downloadReport = useCallback(() => {
    window.print();
  }, []);

  // Business logic helpers
  const requiresEscalation = useCallback(() => {
    if (!incident) return false;
    
    const conditions = [
      incident.injuryDetails?.lostWorkDays > 0,
      incident.daysOpen > 30 && incident.status !== 'closed'
    ];
    
    return conditions.some(condition => condition === true);
  }, [incident]);

  const canManageIncident = useCallback((user) => {
    // hasPermission also lets a Super Admin through
    return hasPermission(user, 'MANAGE_SAFETY_INCIDENTS');
  }, []);

  return {
    // Data
    incident,
    loading,
    error,
    success,
    
    // UI State
    activeTab,
    setActiveTab,
    submitting,
    selectedPhoto,
    setSelectedPhoto,
    
    // Forms
    showInvestigationForm,
    setShowInvestigationForm,
    showActionForm,
    setShowActionForm,
    showCloseConfirmation,
    setShowCloseConfirmation,
    investigationData,
    setInvestigationData,
    actionData,
    setActionData,
    
    // Actions
    submitInvestigation,
    submitAction,
    updateActionStatus,
    closeIncident,
    shareIncident,
    downloadReport,
    refreshIncident: fetchIncident,
    
    // Helpers
    requiresEscalation,
    canManageIncident
  };
}