// client/src/components/app/ResolutionManagement/hooks/useProblemList.js
// The plant's problem list: load it, add or edit a problem, import many, deactivate or
// activate one, delete one.
//
// Deactivating a problem takes it off the report form; it stays in this list, greyed, and
// its issues keep their history. Activating it brings the same problem back. Deleting is
// for a problem nothing was ever reported against: the server refuses it otherwise.

import { useState, useCallback, useMemo } from 'react';

import { useTranslation } from 'react-i18next';

import { api, ApiError } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';
import { useApiCall } from '../../../../utils/apiUtils';
import validationRules from '../../../../utils/validationRules';

import { clearProblemsCache } from '../../../../hooks';

import { useConfirm } from '../../common';

import { bulkLines } from '../utils/bulkLines';

const EMPTY_PROBLEM = { name: '', isQualityRelated: false, names: {} };

/**
 * @param {Object} options
 * @param {boolean} options.enabled - false when the person may not manage problems
 * @param {Object} options.feedback - the page's messages: clear(), error(text), success(text)
 */
export function useProblemList({ enabled, feedback }) {
  const { t } = useTranslation('setup');
  const confirm = useConfirm();

  // 1. State
  const { data, loading, refetch } = useApiCall(enabled ? '/problems' : null);
  const [form, setForm] = useState(EMPTY_PROBLEM);
  // The problem being edited; null while the form adds a new one
  const [editing, setEditing] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bulk, setBulk] = useState({ text: '', open: false, importing: false });

  // 2. Memoized values
  const items = useMemo(() => data?.data?.problems || [], [data]);
  const activeCount = useMemo(() => items.filter(problem => problem.isActive).length, [items]);

  const addedThisMonth = useMemo(() => {
    const now = new Date();
    return items.filter((problem) => {
      const created = new Date(problem.createdAt);
      return created.getMonth() === now.getMonth() && created.getFullYear() === now.getFullYear();
    }).length;
  }, [items]);

  // 3. Callbacks
  const failure = (err, fallback) => {
    if (err.status === 429) return t('resolutionManagement.tooManyRequestsPleaseTry');
    // The server's own words (in the person's language where the error has a code)
    return err instanceof ApiError ? errorMessage(err, `setup:${fallback}`) : t(fallback);
  };

  // The line window keeps the problem list (and its names) app-wide: drop that copy too
  const reload = useCallback(() => {
    refetch();
    clearProblemsCache();
  }, [refetch]);

  const setField = useCallback((field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
  }, []);

  const setBulkText = useCallback(text => setBulk(prev => ({ ...prev, text })), []);
  const toggleBulk = useCallback(() => setBulk(prev => ({ ...prev, open: !prev.open })), []);

  const resetForm = useCallback(() => {
    setForm(EMPTY_PROBLEM);
    setEditing(null);
  }, []);

  const startEdit = useCallback((problem) => {
    setEditing(problem);
    setForm({
      name: problem.problemName,
      isQualityRelated: problem.isQualityRelated || false,
      names: problem.names || {}
    });
    feedback.clear();
  }, [feedback]);

  const cancelEdit = useCallback(() => {
    resetForm();
    feedback.clear();
  }, [resetForm, feedback]);

  const submit = async (e) => {
    e.preventDefault();
    feedback.clear();

    const validationError = validationRules.problemDescription(form.name);
    if (validationError) {
      feedback.error(validationError);
      return;
    }

    const problem = {
      problemName: form.name.trim(),
      isQualityRelated: form.isQualityRelated,
      names: form.names
    };

    setIsSubmitting(true);
    try {
      if (editing) {
        await api.problems.update(editing._id, problem);
        feedback.success(t('resolutionManagement.problemUpdatedSuccessfully'));
      } else {
        await api.problems.create(problem);
        feedback.success(t('resolutionManagement.problemAddedSuccessfully'));
      }
      resetForm();
      reload();
    } catch (err) {
      feedback.error(failure(err, 'resolutionManagement.errorSavingProblem'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const bulkImport = async (e) => {
    e.preventDefault();
    feedback.clear();

    const problems = bulkLines(bulk.text);
    if (problems.length === 0) {
      feedback.error(t('resolutionManagement.pleaseEnterAtLeastOne'));
      return;
    }

    setBulk(prev => ({ ...prev, importing: true }));
    try {
      const response = await api.problems.bulkCreate({ problems });
      feedback.success(response.message || t('resolutionManagement.problemsAddedSuccessfully', { created: response.data?.created || 0 }));
      setBulk({ text: '', open: false, importing: false });
      reload();
    } catch (err) {
      feedback.error(failure(err, 'resolutionManagement.errorImportingProblems'));
      setBulk(prev => ({ ...prev, importing: false }));
    }
  };

  const remove = async (problem) => {
    const confirmed = await confirm({
      title: t('resolutionManagement.deleteProblem'),
      message: t('resolutionManagement.areYouSureYouWant'),
      itemName: problem.problemName,
      warningMessage: t('resolutionManagement.deleteWarning'),
      variant: 'danger',
      confirmText: t('resolutionManagement.delete')
    });
    if (!confirmed) return;

    feedback.clear();
    try {
      await api.problems.delete(problem._id);
      feedback.success(t('resolutionManagement.problemDeletedSuccessfully'));
      reload();
    } catch (err) {
      feedback.error(failure(err, 'resolutionManagement.errorDeletingProblem'));
    }
  };

  const toggleActive = async (problem) => {
    feedback.clear();
    try {
      await api.problems.update(problem._id, { isActive: !problem.isActive });
      reload();
      feedback.success(t(problem.isActive ? 'resolutionManagement.problemDeactivated' : 'resolutionManagement.problemActivated'));
    } catch (err) {
      feedback.error(failure(err, 'resolutionManagement.errorUpdatingStatus'));
    }
  };

  // 6. Return values
  return {
    // Data
    items,
    loading: enabled && loading,
    activeCount,
    addedThisMonth,

    // The form (adds, or edits when `editing` is set)
    form,
    setField,
    editing,
    startEdit,
    cancelEdit,
    submit,
    isSubmitting,

    // Bulk import
    bulk,
    setBulkText,
    toggleBulk,
    bulkImport,

    // Row actions
    remove,
    toggleActive,

    refetch
  };
}

export default useProblemList;
