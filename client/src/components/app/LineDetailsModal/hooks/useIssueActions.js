// client/src/components/app/LineDetailsModal/hooks/useIssueActions.js
// What the buttons on an issue do in the line window, and the smaller windows they open
// on top of it: resolve, defer, edit, the quality hold details, a photo, "are you sure?".

import { useState, useCallback } from 'react';

import { useTranslation } from 'react-i18next';

import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';
import validationRules from '../../../../utils/validationRules';
import { getUploadErrorMessage } from '../../../../utils/imageProcessing';

import { useProblemName } from '../../../../hooks';

/**
 * @param {Object} options
 * @param {Object} options.line - the line the window is open on
 * @param {Object} options.issuesHook - what useLineIssues returns
 * @param {Function} options.updateSubmitState - the window's submit state
 * @param {Function} options.onIssueUpdated - tells the board an issue changed
 * @param {Function} options.onDone - called with the words to show ("Fixed: ...")
 */
export function useIssueActions({ line, issuesHook, updateSubmitState, onIssueUpdated, onDone }) {
  const { t } = useTranslation('issues');
  const problemName = useProblemName();

  // 1. State
  const [modalState, setModalState] = useState({
    showResolutionModal: false,
    resolvingIssueId: null,
    resolutionError: null,
    // The resolved issue whose fix is being corrected, in the same form
    correctingIssue: null,
    showDeferModal: false,
    deferringIssue: null,
    showQualityHoldModal: false,
    qualityHoldIssue: null,
    qualityHoldSubmitting: false,
    showEditModal: false,
    editingIssue: null,
    viewingImage: null
  });

  // The "are you sure?" question on screen, if any
  const [confirmDialog, setConfirmDialog] = useState(null);

  const updateModalState = useCallback((updates) => {
    setModalState(prev => ({ ...prev, ...updates }));
  }, []);

  // ==================== STATUS ====================

  const changeStatus = useCallback(async (issueId, newStatus) => {
    if (newStatus === 'resolved') {
      updateModalState({ resolvingIssueId: issueId, showResolutionModal: true, resolutionError: null, correctingIssue: null });
      return;
    }

    try {
      await issuesHook.changeStatus(issueId, newStatus);
    } catch (error) {
      // Error handled by hook
    }
  }, [issuesHook, updateModalState]);

  // A call that asks for no fix is closed with one tap
  const closeCall = useCallback(async (issue) => {
    try {
      await issuesHook.closeCall(issue._id);
      onDone(t('call.closed', { what: issue.kind?.name || issue.description }));
    } catch (error) {
      // The hook shows why
    }
  }, [issuesHook, onDone, t]);

  // "Seen, coming" and "I'm off it"
  const seen = useCallback(async (issue) => {
    try { await issuesHook.markSeen(issue._id); } catch (error) { /* the hook shows why */ }
  }, [issuesHook]);
  const offIt = useCallback(async (issue, body) => {
    try {
      await issuesHook.offIt(issue._id, body);
      return true;
    } catch (error) {
      return false;
    }
  }, [issuesHook]);

  // A report sent on the wrong line: to the right one
  const move = useCallback(async (issue, toLine) => {
    try {
      await issuesHook.moveIssue(issue._id, toLine._id);
      onDone(t('move.done', { name: toLine.name }));
      return true;
    } catch (error) {
      return false;
    }
  }, [issuesHook, onDone, t]);

  // Stopped, running badly, or nothing said
  const setLineState = useCallback(async (issue, lineState) => {
    try { await issuesHook.setLineState(issue._id, lineState); } catch (error) { /* the hook shows why */ }
  }, [issuesHook]);

  const setUrgent = useCallback(async (issue, urgent) => {
    try {
      await issuesHook.setUrgent(issue._id, urgent);
    } catch (error) {
      // The hook shows why
    }
  }, [issuesHook]);

  const submitResolution = useCallback(async (resolutionData) => {
    updateModalState({ resolutionError: null });
    try {
      const correcting = modalState.correctingIssue;
      if (correcting) await issuesHook.correctFix(correcting._id, resolutionData);
      else await issuesHook.resolveIssue(modalState.resolvingIssueId, resolutionData);
      const resolved = issuesHook.issues.find(i => i._id === modalState.resolvingIssueId);
      updateModalState({ showResolutionModal: false, resolvingIssueId: null, correctingIssue: null });
      onDone(t(correcting ? 'correct.done' : 'resolve.done', { problem: problemName(resolved?.description) }));
      // "This fix makes it permanent" changed an earlier issue in this window too
      if (resolutionData.makesPermanent) issuesHook.fetchIssues();
    } catch (error) {
      // The hook puts the reason in the window's error line, which is behind this dialog:
      // a refused save ("already resolved by someone else") looked like nothing happened.
      updateModalState({ resolutionError: errorMessage(error, 'issues:errors.resolve') });
    }
  }, [issuesHook, modalState.resolvingIssueId, modalState.correctingIssue, updateModalState, problemName, onDone, t]);

  const closeResolution = useCallback(() => {
    updateModalState({ showResolutionModal: false, resolvingIssueId: null, resolutionError: null, correctingIssue: null });
  }, [updateModalState]);

  /** The temporary fix on a resolved issue is no longer temporary: ask, then say so */
  const madePermanent = useCallback((issue) => {
    setConfirmDialog({
      title: t('window.madePermanentTitle'),
      message: t('window.madePermanentMessage'),
      variant: 'info',
      confirmText: t('list.madePermanent'),
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          await issuesHook.markFixPermanent(issue._id);
          onDone(t('window.madePermanentDone', { problem: problemName(issue.description) }));
        } catch (error) {
          // Error handled by hook
        }
      }
    });
  }, [issuesHook, onDone, problemName, t]);

  /** A resolved issue's fix was recorded wrong: open the resolve form on it, filled in */
  const correctFix = useCallback((issue) => {
    updateModalState({ correctingIssue: issue, resolvingIssueId: issue._id, showResolutionModal: true, resolutionError: null });
  }, [updateModalState]);

  // ==================== DEFER ====================

  const defer = useCallback((issue) => {
    updateModalState({ deferringIssue: issue, showDeferModal: true });
  }, [updateModalState]);

  const submitDeferral = useCallback(async (deferralData) => {
    try {
      await issuesHook.deferIssue(modalState.deferringIssue._id, deferralData);
      updateModalState({ showDeferModal: false, deferringIssue: null });
    } catch (error) {
      // Error handled by hook
    }
  }, [issuesHook, modalState.deferringIssue, updateModalState]);

  const closeDeferral = useCallback(() => {
    updateModalState({ showDeferModal: false, deferringIssue: null });
  }, [updateModalState]);

  const resume = useCallback(async (issueId) => {
    try {
      await issuesHook.resumeIssue(issueId);
    } catch (error) {
      // Error handled by hook
    }
  }, [issuesHook]);

  const reopen = useCallback((issueId) => {
    setConfirmDialog({
      title: t('window.reopenTitle'),
      message: t('window.reopenMessage'),
      variant: 'warning',
      confirmText: t('window.reopen'),
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          await issuesHook.reopenDeferredIssue(issueId);
        } catch (error) {
          // Error handled by hook
        }
      }
    });
  }, [issuesHook, t]);

  // ==================== EDIT, DELETE, MERGE ====================

  const edit = useCallback((issue) => {
    updateModalState({ editingIssue: issue, showEditModal: true });
  }, [updateModalState]);

  const closeEdit = useCallback(() => {
    updateModalState({ showEditModal: false, editingIssue: null });
  }, [updateModalState]);

  // editFormData: { description, problemId, additionalComments, editReason }
  const submitEdit = useCallback(async (editFormData) => {
    if (!modalState.editingIssue) return;

    const errors = validationRules.lineIssueForm({
      ...editFormData,
      files: []
    });

    if (errors) {
      updateSubmitState({ error: Object.values(errors)[0] });
      return;
    }

    updateSubmitState({ isSubmitting: true, error: null });

    try {
      const formData = new FormData();
      formData.append('description', editFormData.description);
      // The problem by id: the server stores it, and the name only as a copy
      if (editFormData.problemId) formData.append('problemId', editFormData.problemId);
      formData.append('additionalComments', editFormData.additionalComments);
      formData.append('editReason', editFormData.editReason);

      await issuesHook.updateIssue(modalState.editingIssue._id, formData);
      updateModalState({ showEditModal: false, editingIssue: null });
    } catch (error) {
      updateSubmitState({ error: errorMessage(error, 'issues:window.updateFailed') });
    } finally {
      updateSubmitState({ isSubmitting: false });
    }
  }, [modalState.editingIssue, issuesHook, updateSubmitState, updateModalState]);

  const remove = useCallback((issue) => {
    setConfirmDialog({
      title: t('window.deleteTitle'),
      message: t('window.deleteMessage'),
      itemName: issue.description,
      variant: 'danger',
      confirmText: t('common:actions.delete'),
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          await issuesHook.deleteIssue(issue);
        } catch (error) {
          // Error handled by hook
        }
      }
    });
  }, [issuesHook, t]);

  // The same problem is open twice on this line: fold this report into the older one
  const merge = useCallback((issue, olderIssue) => {
    issuesHook.mergeDuplicate(issue._id, olderIssue._id)
      .catch(error => updateSubmitState({ error: getUploadErrorMessage(error) }));
  }, [issuesHook, updateSubmitState]);

  // ==================== QUALITY HOLD ====================

  const askQualityHold = useCallback((issue) => {
    updateModalState({ qualityHoldIssue: issue, showQualityHoldModal: true });
  }, [updateModalState]);

  const submitQualityHold = useCallback(async (holdData) => {
    if (!modalState.qualityHoldIssue?._id || !line?._id) {
      console.error('Missing issue or machine ID for quality hold submission');
      return;
    }

    updateModalState({ qualityHoldSubmitting: true });

    try {
      // Call the API to update quality hold information
      await api.quality.updateQualityHold(
        line._id,
        modalState.qualityHoldIssue._id,
        holdData
      );

      // Update local issue state to reflect the quality hold info
      if (onIssueUpdated) {
        onIssueUpdated({
          ...modalState.qualityHoldIssue,
          qualityHold: {
            ...modalState.qualityHoldIssue.qualityHold,
            ...holdData
          }
        });
      }

      updateModalState({
        showQualityHoldModal: false,
        qualityHoldIssue: null,
        qualityHoldSubmitting: false
      });
    } catch (error) {
      console.error('Failed to save quality hold info:', error);
      updateSubmitState({ error: errorMessage(error, 'issues:window.holdSaveFailed') });
      updateModalState({ qualityHoldSubmitting: false });
    }
  }, [updateModalState, updateSubmitState, modalState.qualityHoldIssue, line, onIssueUpdated]);

  const closeQualityHold = useCallback(() => {
    updateModalState({ showQualityHoldModal: false, qualityHoldIssue: null });
  }, [updateModalState]);

  // ==================== PHOTOS ====================

  const viewImage = useCallback((attachment) => {
    updateModalState({
      viewingImage: {
        url: attachment.url,
        name: attachment.originalName,
        size: attachment.size
      }
    });
  }, [updateModalState]);

  const closeImage = useCallback(() => {
    updateModalState({ viewingImage: null });
  }, [updateModalState]);

  // 6. Return values
  return {
    // Which smaller windows are open, and on what
    modal: modalState,
    confirmDialog,
    closeConfirm: () => setConfirmDialog(null),

    // The buttons on an issue
    changeStatus,
    closeCall,
    setUrgent,
    seen,
    offIt,
    setLineState,
    move,
    correctFix,
    madePermanent,
    defer,
    resume,
    reopen,
    edit,
    remove,
    merge,
    viewImage,
    refresh: issuesHook.fetchIssues,

    // The smaller windows
    submitResolution,
    closeResolution,
    submitDeferral,
    closeDeferral,
    submitEdit,
    closeEdit,
    askQualityHold,
    submitQualityHold,
    closeQualityHold,
    closeImage
  };
}

export default useIssueActions;
