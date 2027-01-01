// client/src/hooks/useLineIssues.js
// Hook for managing line issues - CRUD operations, status changes, real-time updates
// Used by LineDetailsModal

import { useState, useEffect, useCallback, useMemo } from 'react';
import { api, ApiError } from '../utils/apiClient';
import { belongsToFields } from '../components/app/BelongsToField';
import i18n from '../i18n';
import { errorMessage } from '../i18n/errors';
import websocketClient from '../utils/websocketClient';
import { mayWith } from '../utils/issuePermissions';

// Resolved issues the line window loads (active ones are always all loaded)
const RESOLVED_ISSUES_LOADED = 25;

/**
 * Initialize issues from line data (dashboard summary)
 * Creates safe defaults for fields the modal expects
 */
function initializeIssuesFromLine(line, fallbackIssues = []) {
  const initialIssues = [];
  
  // Check for open issues from dashboard summary
  if (line?.latestOpenIssue && line?.openIssuesCount > 0) {
    const safeOpenIssue = {
      ...line.latestOpenIssue,
      createdBy: line.latestOpenIssue.createdBy || { _id: 'unknown', name: i18n.t('issues:live.unknownUser') },
      resolvedBy: line.latestOpenIssue.resolvedBy || [],
      inProgressBy: line.latestOpenIssue.inProgressBy || [],
      attachments: line.latestOpenIssue.attachments || [],
      _isInitialData: true
    };
    initialIssues.push(safeOpenIssue);
  }
  
  // Check for in-progress issues
  if (line?.latestInProgressIssue && line?.inProgressIssuesCount > 0) {
    const safeInProgressIssue = {
      ...line.latestInProgressIssue,
      createdBy: line.latestInProgressIssue.createdBy || { _id: 'unknown', name: i18n.t('issues:live.unknownUser') },
      resolvedBy: line.latestInProgressIssue.resolvedBy || [],
      inProgressBy: line.latestInProgressIssue.inProgressBy || [],
      attachments: line.latestInProgressIssue.attachments || [],
      _isInitialData: true
    };
    // Avoid duplicates
    if (!initialIssues.some(issue => issue._id === safeInProgressIssue._id)) {
      initialIssues.push(safeInProgressIssue);
    }
  }
  
  return initialIssues.length > 0 ? initialIssues : fallbackIssues;
}

/**
 * Hook for managing line issues
 * 
 * @param {Object} options - Hook options
 * @param {Object} options.line - Line object with _id
 * @param {Object} options.user - Current user object
 * @param {Array} options.initialIssues - Initial issues from props
 * @param {Function} options.onIssueStatusChange - Callback when issue status changes
 * @param {Function} options.onIssueAdded - Callback when issue is added
 * @param {Function} options.onIssueUpdated - Callback when issue is updated
 * @param {Function} options.onIssueDeleted - Callback when issue is deleted
 * @returns {Object} Issues data, loading state, and action handlers
 */
export function useLineIssues({
  line,
  user,
  initialIssues = [],
  onIssueStatusChange = () => {},
  onIssueAdded = () => {},
  onIssueUpdated = () => {},
  onIssueDeleted = () => {}
}) {
  // State
  const [state, setState] = useState({
    issues: initializeIssuesFromLine(line, initialIssues),
    loading: false,
    error: null,
    // How often each problem was reported on the line, from the server: the window has only
    // the latest resolved issues, so it can't count them itself
    problemCounts: null,
    statusChangeLoading: {},
    deferLoading: {}
  });

  // Update state helper
  const updateState = useCallback((updates) => {
    setState(prev => ({ ...prev, ...updates }));
  }, []);

  // Update single issue in list
  const updateIssueInList = useCallback((issueId, updates) => {
    setState(prev => ({
      ...prev,
      issues: prev.issues.map(issue => 
        issue._id === issueId ? { ...issue, ...updates } : issue
      )
    }));
  }, []);

  // Changing or removing a report: one's own while it is not resolved, or anyone's where the
  // role allows it (utils/issuePermissions.js)
  const canUserEditIssue = useCallback(issue => mayWith(issue, user).edit, [user]);

  // ==================== DATA FETCHING ====================

  // Fetch full issues data
  const fetchIssues = useCallback(async () => {
    if (!line?._id) return;
    
    updateState({ loading: true, error: null });
    
    try {
      // Every active issue and the latest resolved ones (history shows the latest 10)
      const response = await api.lines.getIssuesByLine(line._id, { resolvedLimit: RESOLVED_ISSUES_LOADED });
      updateState({
        issues: response.data.issues || [],
        problemCounts: response.data.problemCounts || null,
        loading: false
      });
    } catch (error) {
      console.error('Failed to fetch machine issues:', error);
      updateState({ 
        error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.loadIssues'),
        loading: false 
      });
    }
  }, [line?._id, updateState]);

  // Fetch on mount and line change
  useEffect(() => {
    if (line?._id) {
      fetchIssues();
    }
  }, [line?._id, fetchIssues]);

  // Clear error when line becomes available
  useEffect(() => {
    if (line) {
      updateState({ error: null });
    }
  }, [line, updateState]);

  // ==================== REAL-TIME UPDATES ====================

  // WebSocket subscription for real-time updates
  useEffect(() => {
    if (!line) return;

    const handleRealTimeUpdate = (update) => {
      // Only process updates for this line
      if (update.data?.lineId !== line._id) return;

      switch (update.type) {
        case 'ISSUE_CREATED':
          // Don't add if this user created the issue (they already have it)
          if (update.data.issue.createdBy._id === user?.id) {
            break;
          }
          
          setState(prev => {
            const exists = prev.issues.some(issue => 
              issue._id === update.data.issue._id || 
              (issue.description === update.data.issue.description && 
               Math.abs(new Date(issue.createdAt) - new Date(update.data.issue.createdAt)) < 5000)
            );
            if (exists) {
              return prev;
            }
            return { ...prev, issues: [update.data.issue, ...prev.issues] };
          });
          break;

        case 'ISSUE_STATUS_UPDATED':
          updateIssueInList(update.data.issueId, {
            status: update.data.newStatus,
            ...(update.data.resolution && { resolution: update.data.resolution })
          });
          break;

        case 'ISSUE_DEFERRED':
        case 'ISSUE_RESUMED':
        case 'ISSUE_REOPENED':
          updateIssueInList(update.data.issueId, { status: update.data.newStatus });
          break;

        case 'ISSUE_DELETED':
          setState(prev => ({
            ...prev,
            issues: prev.issues.filter(issue => issue._id !== update.data.issueId)
          }));
          break;

        case 'ISSUE_UPDATED':
          updateIssueInList(update.data.issue._id, update.data.issue);
          break;

        case 'ISSUE_RESOLVED':
          updateIssueInList(update.data.issueId, {
            status: 'resolved',
            resolution: update.data.resolution,
            resolvedBy: update.data.resolvedBy,
            resolvedAt: update.data.resolvedAt
          });
          break;

        case 'WORK_NOTE_ADDED':
          // Refresh issue to get latest work notes count
          fetchIssues();
          break;

        case 'MONITORING_STARTED':
          updateIssueInList(update.data.issueId, {
            monitoring: { isMonitoring: true, ...update.data.monitoring }
          });
          break;

        case 'MONITORING_CONFIRMED':
          updateIssueInList(update.data.issueId, {
            monitoring: { isMonitoring: false }
          });
          break;

        case 'MONITORING_INEFFECTIVE':
          updateIssueInList(update.data.issueId, {
            monitoring: { isMonitoring: false }
          });
          break;

        case 'ISSUE_ANALYSIS_UPDATED':
          updateIssueInList(update.data.issueId, {
            aiAnalysis: update.data.aiAnalysis
          });
          break;

        case 'ISSUE_RECURRENCE_LOGGED':
        case 'ISSUE_RECURRENCE_REOPENED':
          // Refresh all issues to get the updated issue with new recurrence
          fetchIssues();
          break;

        default:
          break;
      }
    };

    websocketClient.on('realtime:update', handleRealTimeUpdate);
    return () => websocketClient.off('realtime:update', handleRealTimeUpdate);
  }, [line, user, updateIssueInList, fetchIssues]);

  // ==================== ISSUE ACTIONS ====================

  // Create new issue (or log recurrence if duplicate detected)
  const createIssue = useCallback(async (formData, clientKey = null) => {
    if (!line?._id) return null;

    try {
      const response = await api.lines.createIssue(line._id, formData, clientKey);
      const responseData = response.data;

      // Check if server logged this as a recurrence on an existing issue (or had this report already)
      if (responseData._isRecurrence || responseData._alreadyHad) {
        // Refresh the issue list to get updated existing issue with new recurrence
        fetchIssues();
        return { ...responseData, _isRecurrence: true };
      }

      // Normal new issue creation
      setState(prev => ({
        ...prev,
        issues: [responseData, ...prev.issues]
      }));


      onIssueAdded(responseData);
      return responseData;
    } catch (error) {
      throw error;
    }
  }, [line, onIssueAdded, fetchIssues]);

  // Update issue
  const updateIssue = useCallback(async (issueId, formData) => {
    if (!line?._id) return null;
    
    try {
      const response = await api.lines.updateIssue(line._id, issueId, formData);
      const updatedIssue = response.data;
      
      updateIssueInList(issueId, updatedIssue);
      
      
      onIssueUpdated(updatedIssue);
      return updatedIssue;
    } catch (error) {
      throw error;
    }
  }, [line, updateIssueInList, onIssueUpdated]);

  // Delete issue
  const deleteIssue = useCallback(async (issue) => {
    if (!line?._id) return;
    
    // Optimistic update
    setState(prev => ({
      ...prev,
      issues: prev.issues.filter(i => i._id !== issue._id)
    }));
    
    try {
      await api.lines.deleteIssue(line._id, issue._id);
      
      
      onIssueDeleted(issue._id);
    } catch (error) {
      // Revert on error
      setState(prev => ({
        ...prev,
        issues: [issue, ...prev.issues]
      }));
      throw error;
    }
  }, [line, onIssueDeleted]);

  // Change issue status
  const changeStatus = useCallback(async (issueId, newStatus, payload = {}) => {
    if (!issueId || state.statusChangeLoading[issueId] || !line?._id) return null;
    
    updateState({ 
      statusChangeLoading: { ...state.statusChangeLoading, [issueId]: true } 
    });
    
    // Optimistic update
    updateIssueInList(issueId, { status: newStatus, updating: true });
    
    try {
      const response = await api.lines.updateIssueStatus(
        line._id, 
        issueId, 
        { status: newStatus, ...payload }
      );
      const updatedIssue = response.data;
      
      updateIssueInList(issueId, { ...updatedIssue, updating: false });
      
      
      onIssueStatusChange(line._id, issueId, newStatus);
      updateState({ 
        statusChangeLoading: { ...state.statusChangeLoading, [issueId]: false },
        error: null
      });
      
      return updatedIssue;
    } catch (error) {
      // Revert optimistic update
      updateIssueInList(issueId, { updating: false });
      updateState({ 
        statusChangeLoading: { ...state.statusChangeLoading, [issueId]: false },
        error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.updateStatus')
      });
      throw error;
    }
  }, [line, state.statusChangeLoading, updateState, updateIssueInList, onIssueStatusChange]);

  // "Seen, coming", and "I'm off it": each answers with the issue as it is then
  const tell = useCallback(async (issueId, call) => {
    if (!issueId || !line?._id) return null;
    try {
      const response = await call(line._id, issueId);
      updateIssueInList(issueId, response.data);
      onIssueStatusChange(line._id, issueId, response.data?.status);
      return response.data;
    } catch (error) {
      updateState({ error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.updateStatus') });
      throw error;
    }
  }, [line, updateState, updateIssueInList, onIssueStatusChange]);
  // A report sent on the wrong line goes to the right one, and leaves this list
  const moveIssue = useCallback(async (issueId, toLineId) => {
    if (!issueId || !line?._id) return null;
    try {
      const response = await api.lines.moveIssue(line._id, issueId, toLineId);
      updateState({ issues: state.issues.filter(issue => issue._id !== issueId), error: null });
      onIssueStatusChange(line._id, issueId, 'moved');
      return response.data;
    } catch (error) {
      updateState({ error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.updateStatus') });
      throw error;
    }
  }, [line, state.issues, updateState, onIssueStatusChange]);
  const markSeen = useCallback(issueId => tell(issueId, api.lines.seenIssue), [tell]);
  const setLineState = useCallback((issueId, lineState) => tell(issueId, (lineId, id) => api.lines.setLineState(lineId, id, lineState)), [tell]);
  const offIt = useCallback((issueId, body) => tell(issueId, (lineId, id) => api.lines.offIssue(lineId, id, body)), [tell]);

  // Say a call is urgent, or that it is not
  const setUrgent = useCallback(async (issueId, urgent) => {
    if (!issueId || !line?._id) return null;
    try {
      const response = await api.lines.setUrgent(line._id, issueId, urgent);
      updateIssueInList(issueId, response.data);
      return response.data;
    } catch (error) {
      updateState({ error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.updateStatus') });
      throw error;
    }
  }, [line, updateState, updateIssueInList]);

  // Close a call of a kind that asks for no fix (waiting for material, need help)
  const closeCall = useCallback(async (issueId, note = '') => {
    if (!issueId || state.statusChangeLoading[issueId] || !line?._id) return null;
    updateState({ statusChangeLoading: { ...state.statusChangeLoading, [issueId]: true } });
    try {
      const response = await api.lines.closeCall(line._id, issueId, note ? { note } : {});
      updateIssueInList(issueId, response.data);
      onIssueStatusChange(line._id, issueId, 'resolved');
      updateState({ statusChangeLoading: { ...state.statusChangeLoading, [issueId]: false }, error: null });
      return response.data;
    } catch (error) {
      updateState({
        statusChangeLoading: { ...state.statusChangeLoading, [issueId]: false },
        error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.updateStatus')
      });
      throw error;
    }
  }, [line, state.statusChangeLoading, updateState, updateIssueInList, onIssueStatusChange]);

  // Resolve issue with resolution data
  const resolveIssue = useCallback(async (issueId, resolutionData) => {
    if (!issueId || !line?._id) return null;
    
    updateState({ 
      statusChangeLoading: { ...state.statusChangeLoading, [issueId]: true } 
    });
    
    try {
      let updatedIssue;
      const hasAttachments = resolutionData.attachments?.length > 0;
      
      if (hasAttachments) {
        const formData = new FormData();
        formData.append('status', 'resolved');
        formData.append('resolution[rootCause]', resolutionData.rootCause || '');

        resolutionData.actionsTaken.forEach((action, index) => {
          formData.append(`resolution[actionsTaken][${index}]`, action);
        });

        if (resolutionData.additionalComments) {
          formData.append('resolution[additionalComments]', resolutionData.additionalComments);
        }
        if (resolutionData.isTemporary) {
          formData.append('resolution[isTemporary]', 'true');
          if (resolutionData.temporaryNeeds) formData.append('resolution[temporaryNeeds]', resolutionData.temporaryNeeds);
        }
        if (resolutionData.makesPermanent) formData.append('makesPermanent', 'true');
        // What it belongs to (said with the fix)
        Object.entries(belongsToFields(resolutionData.belongsTo)).forEach(([key, value]) => formData.append(key, value));
        // The others who fixed it (a form with files sends the list as text)
        if (resolutionData.alsoFixedBy?.length) formData.append('alsoFixedBy', JSON.stringify(resolutionData.alsoFixedBy));

        // The plant's own fields on the resolve form (a form with files sends them as text)
        if (resolutionData.answers) formData.append('answers', JSON.stringify(resolutionData.answers));
        if (resolutionData.fillSeconds) formData.append('fillSeconds', String(resolutionData.fillSeconds));

        resolutionData.attachments.forEach(file => {
          formData.append('images', file);
        });

        const response = await api.lines.resolveIssueWithAttachments(line._id, issueId, formData);
        updatedIssue = response.data;
      } else {
        const payload = {
          status: 'resolved',
          resolution: {
            rootCause: resolutionData.rootCause || '',
            actionsTaken: resolutionData.actionsTaken || [],
            additionalComments: resolutionData.additionalComments,
            // A temporary fix, and what the proper one needs
            ...(resolutionData.isTemporary && { isTemporary: true, temporaryNeeds: resolutionData.temporaryNeeds || '' })
          },
          // This fix makes the temporary one that is in place permanent
          ...(resolutionData.makesPermanent && { makesPermanent: true }),
          // What it belongs to (said with the fix)
          ...belongsToFields(resolutionData.belongsTo),
          // The others who fixed it, beside the person recording the fix
          ...(resolutionData.alsoFixedBy?.length && { alsoFixedBy: resolutionData.alsoFixedBy }),
          // The plant's own fields on the resolve form
          ...(resolutionData.answers && { answers: resolutionData.answers }),
          ...(resolutionData.fillSeconds && { fillSeconds: resolutionData.fillSeconds })
        };

        const response = await api.lines.updateIssueStatus(line._id, issueId, payload);
        updatedIssue = response.data;
      }
      
      updateIssueInList(issueId, updatedIssue);
      
      
      onIssueStatusChange(line._id, issueId, 'resolved');
      updateState({ 
        statusChangeLoading: { ...state.statusChangeLoading, [issueId]: false },
        error: null 
      });
      
      return updatedIssue;
    } catch (error) {
      updateState({ 
        statusChangeLoading: { ...state.statusChangeLoading, [issueId]: false },
        error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.resolve')
      });
      throw error;
    }
  }, [line, state.statusChangeLoading, updateState, updateIssueInList, onIssueStatusChange]);

  // Correct a fix that was recorded wrong; the server keeps the version it replaces
  const correctFix = useCallback(async (issueId, { rootCause, actionsTaken, additionalComments, reason, belongsTo, answers, fillSeconds }) => {
    if (!issueId || !line?._id) return null;

    updateState({
      statusChangeLoading: { ...state.statusChangeLoading, [issueId]: true }
    });

    try {
      const response = await api.lines.correctFix(line._id, issueId, {
        resolution: { rootCause, actionsTaken, additionalComments },
        reason,
        ...belongsToFields(belongsTo),
        ...(answers && { answers }),
        ...(fillSeconds && { fillSeconds })
      });
      updateIssueInList(issueId, response.data);
      updateState({
        statusChangeLoading: { ...state.statusChangeLoading, [issueId]: false },
        error: null
      });
      return response.data;
    } catch (error) {
      updateState({
        statusChangeLoading: { ...state.statusChangeLoading, [issueId]: false },
        error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.correct')
      });
      throw error;
    }
  }, [line, state.statusChangeLoading, updateState, updateIssueInList]);

  // The temporary fix on a resolved issue has been made permanent
  const markFixPermanent = useCallback(async (issueId) => {
    if (!issueId || !line?._id) return null;
    updateState({ statusChangeLoading: { ...state.statusChangeLoading, [issueId]: true } });
    try {
      const response = await api.lines.markFixPermanent(line._id, issueId);
      updateIssueInList(issueId, response.data);
      updateState({ statusChangeLoading: { ...state.statusChangeLoading, [issueId]: false }, error: null });
      return response.data;
    } catch (error) {
      updateState({
        statusChangeLoading: { ...state.statusChangeLoading, [issueId]: false },
        error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.madePermanent')
      });
      throw error;
    }
  }, [line, state.statusChangeLoading, updateState, updateIssueInList]);

  // ==================== DEFER/LONG-TERM ACTION ====================

  const deferIssue = useCallback(async (issueId, deferralData) => {
    if (!line?._id) return null;
    
    updateState({ 
      deferLoading: { ...state.deferLoading, [issueId]: true } 
    });
    
    try {
      const response = await api.lines.deferIssue(line._id, issueId, deferralData);
      const updatedIssue = response.data;
      
      updateIssueInList(issueId, updatedIssue);
      
      
      onIssueStatusChange(line._id, issueId, 'long_term_action');
      updateState({ 
        deferLoading: { ...state.deferLoading, [issueId]: false },
        error: null 
      });
      
      return updatedIssue;
    } catch (error) {
      updateState({ 
        deferLoading: { ...state.deferLoading, [issueId]: false },
        error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.defer')
      });
      throw error;
    }
  }, [line, state.deferLoading, updateState, updateIssueInList, onIssueStatusChange]);

  const resumeIssue = useCallback(async (issueId) => {
    if (!line?._id) return null;
    
    updateState({ 
      deferLoading: { ...state.deferLoading, [issueId]: true } 
    });
    
    try {
      const response = await api.lines.resumeIssue(line._id, issueId);
      const updatedIssue = response.data;
      
      updateIssueInList(issueId, updatedIssue);
      
      
      onIssueStatusChange(line._id, issueId, 'in_progress');
      updateState({ 
        deferLoading: { ...state.deferLoading, [issueId]: false },
        error: null 
      });
      
      return updatedIssue;
    } catch (error) {
      updateState({ 
        deferLoading: { ...state.deferLoading, [issueId]: false },
        error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.resume')
      });
      throw error;
    }
  }, [line, state.deferLoading, updateState, updateIssueInList, onIssueStatusChange]);

  const reopenDeferredIssue = useCallback(async (issueId) => {
    if (!line?._id) return null;
    
    updateState({ 
      deferLoading: { ...state.deferLoading, [issueId]: true } 
    });
    
    try {
      const response = await api.lines.reopenDeferredIssue(line._id, issueId);
      const updatedIssue = response.data;
      
      updateIssueInList(issueId, updatedIssue);
      
      
      onIssueStatusChange(line._id, issueId, 'open');
      updateState({ 
        deferLoading: { ...state.deferLoading, [issueId]: false },
        error: null 
      });
      
      return updatedIssue;
    } catch (error) {
      updateState({ 
        deferLoading: { ...state.deferLoading, [issueId]: false },
        error: error instanceof ApiError ? errorMessage(error) : i18n.t('issues:errors.reopen')
      });
      throw error;
    }
  }, [line, state.deferLoading, updateState, updateIssueInList, onIssueStatusChange]);

  // ==================== COMPUTED VALUES ====================

  // Issue counts by status
  const issueCounts = useMemo(() => {
    const counts = {
      open: 0,
      inProgress: 0,
      longTermAction: 0,
      resolved: 0,
      active: 0
    };
    
    state.issues.forEach(issue => {
      if (issue.status === 'open') counts.open++;
      else if (issue.status === 'in_progress') counts.inProgress++;
      else if (issue.status === 'long_term_action') counts.longTermAction++;
      else if (issue.status === 'resolved') counts.resolved++;
      
      if (issue.status !== 'resolved') counts.active++;
    });
    
    return counts;
  }, [state.issues]);

  // Find an active issue matching the given description, station and tooling set
  // Used by the form to detect recurrence mode (client-side pre-detection, mirrors the server check)
  // The same problem already active on this line and station, whichever tooling is ticked:
  // a new report adds to it. The oldest, so repeats gather on one issue.
  /** Folds a duplicate into the issue it repeats; the duplicate leaves the list */
  const mergeDuplicate = useCallback(async (issueId, otherId) => {
    await api.lines.mergeDuplicateIssue(line._id, issueId, otherId);
    await fetchIssues();
  }, [line?._id, fetchIssues]);

  const findActiveMatchingIssue = useCallback((description, stationId = '') => {
    if (!description) return null;
    return [...state.issues]
      .filter(i => i.description === description
        && ['open', 'in_progress', 'long_term_action'].includes(i.status)
        && String(i.station?._id || i.station || '') === String(stationId || ''))
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))[0] || null;
  }, [state.issues]);

  // Clear error
  const clearError = useCallback(() => {
    updateState({ error: null });
  }, [updateState]);

  return {
    // Data
    issues: state.issues,
    problemCounts: state.problemCounts,
    loading: state.loading,
    error: state.error,
    statusChangeLoading: state.statusChangeLoading,
    deferLoading: state.deferLoading,
    issueCounts,
    
    // Permissions
    canUserEditIssue,
    
    // Actions
    fetchIssues,
    createIssue,
    updateIssue,
    deleteIssue,
    changeStatus,
    closeCall,
    setUrgent,
    markSeen,
    offIt,
    setLineState,
    moveIssue,
    resolveIssue,
    correctFix,
    markFixPermanent,
    deferIssue,
    resumeIssue,
    reopenDeferredIssue,
    findActiveMatchingIssue,
    mergeDuplicate,
    clearError
  };
}

export default useLineIssues;
