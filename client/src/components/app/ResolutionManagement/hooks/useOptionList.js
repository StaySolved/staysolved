// client/src/components/app/ResolutionManagement/hooks/useOptionList.js
// Everything one option list needs (root causes, actions taken or long-term reasons):
// the list itself, the "add" form, the bulk import box and the row actions. Which list
// it is comes from config/optionLists.js.
//
// Deactivating an option stops it being offered when an issue is resolved or deferred; it
// stays in this list, greyed, and can be activated again. Deleting removes it, and the
// server refuses that for an option issues already use (their history needs its name).

import { useState, useCallback, useMemo } from 'react';

import { useTranslation } from 'react-i18next';

import { ApiError } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';
import { useApiCall } from '../../../../utils/apiUtils';

import { useConfirm } from '../../common';

import { bulkOptions, keyFor } from '../utils/bulkLines';

const EMPTY_OPTION = { key: '', label: '', description: '', names: {} };

/**
 * @param {Object} list - one of the lists in config/optionLists.js
 * @param {Object} options
 * @param {boolean} options.enabled - false when the person may not manage these lists
 * @param {Object} options.feedback - the page's messages: clear(), error(text), success(text)
 */
export function useOptionList(list, { enabled, feedback }) {
  const { t } = useTranslation('setup');
  const confirm = useConfirm();
  const { words } = list;

  // 1. State
  const { data, loading, refetch } = useApiCall(enabled ? list.endpoint : null);
  const [form, setForm] = useState(EMPTY_OPTION);
  const [bulk, setBulk] = useState({ text: '', open: false });
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The row whose names in other languages are being edited
  const [namesItem, setNamesItem] = useState(null);

  // 2. Memoized values
  const items = useMemo(
    () => data?.data?.[list.field] || data?.[list.field] || [],
    [data, list.field]
  );
  const activeCount = useMemo(() => items.filter(item => item.isActive).length, [items]);

  // 3. Callbacks
  // The server's own words (in the person's language where the error has a code)
  const failure = (err, fallback) => (err instanceof ApiError ? errorMessage(err, `setup:${fallback}`) : t(fallback));

  // The key follows the label as it is typed
  const setLabel = useCallback((label) => {
    setForm(prev => ({ ...prev, label, key: keyFor(label) }));
  }, []);

  const setField = useCallback((field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
  }, []);

  const setBulkText = useCallback(text => setBulk(prev => ({ ...prev, text })), []);
  const toggleBulk = useCallback(() => setBulk(prev => ({ ...prev, open: !prev.open })), []);

  const submit = async (e) => {
    e.preventDefault();
    feedback.clear();

    if (!form.key.trim() || !form.label.trim()) {
      feedback.error(t('resolutionManagement.keyAndLabelAreRequired'));
      return;
    }

    setIsSubmitting(true);
    try {
      await list.api.create({
        key: form.key.trim(),
        label: form.label.trim(),
        description: form.description.trim(),
        names: form.names
      });
      feedback.success(t(words.added));
      setForm(EMPTY_OPTION);
      refetch();
    } catch (err) {
      feedback.error(failure(err, words.addFailed));
    } finally {
      setIsSubmitting(false);
    }
  };

  const bulkImport = async (e) => {
    e.preventDefault();
    feedback.clear();

    if (!bulk.text.trim()) {
      feedback.error(t(words.bulkEmpty));
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await list.api.bulkCreate({ [list.field]: bulkOptions(bulk.text) });
      feedback.success(response.message || t(words.bulkAdded, { created: response.data?.created || 0 }));
      setBulk({ text: '', open: false });
      refetch();
    } catch (err) {
      feedback.error(failure(err, words.bulkFailed));
    } finally {
      setIsSubmitting(false);
    }
  };

  const remove = async (item) => {
    const confirmed = await confirm({
      title: t(words.deleteTitle),
      message: t(words.deleteMessage),
      itemName: item.label,
      warningMessage: t('resolutionManagement.deleteWarning'),
      variant: 'danger',
      confirmText: t('resolutionManagement.delete')
    });
    if (!confirmed) return;

    feedback.clear();
    try {
      await list.api.delete(item._id);
      feedback.success(t(words.deleted));
      refetch();
    } catch (err) {
      feedback.error(failure(err, words.deleteFailed));
    }
  };

  const toggleActive = async (item) => {
    feedback.clear();
    try {
      await list.api.update(item._id, { isActive: !item.isActive });
      refetch();
      feedback.success(t(item.isActive ? 'resolutionManagement.optionDeactivated' : 'resolutionManagement.optionActivated'));
    } catch (err) {
      feedback.error(failure(err, 'resolutionManagement.errorUpdatingStatus'));
    }
  };

  const saveNames = async (names) => {
    await list.api.update(namesItem._id, { names });
    refetch();
  };

  // 6. Return values
  return {
    // Which list this is
    key: list.key,
    icon: list.icon,
    fieldId: list.fieldId,
    bulkId: list.bulkId,
    words,

    // Data
    items,
    loading: enabled && loading,
    activeCount,
    inactiveCount: items.length - activeCount,

    // The "add" form
    form,
    setLabel,
    setField,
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
    namesItem,
    editNames: setNamesItem,
    saveNames,

    refetch
  };
}

export default useOptionList;
