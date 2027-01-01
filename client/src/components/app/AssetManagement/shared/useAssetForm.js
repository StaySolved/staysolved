// client/src/components/app/AssetManagement/shared/useAssetForm.js
// Shared hook for asset CRUD form state (used by ToolingTab and ProductsTab)

import { useState, useReducer, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../../../utils/apiClient';

function createFormReducer(initialState) {
  return function formReducer(state, action) {
    switch (action.type) {
      case 'SET_FIELD': return { ...state, [action.field]: action.value };
      case 'RESET': return initialState;
      case 'SET_FORM': return { ...state, ...action.data };
      default: return state;
    }
  };
}

/**
 * Shared hook for asset CRUD form operations.
 *
 * @param {Object} options
 * @param {Object} options.initialFormState - Default form values
 * @param {Function} options.validateFn - (formState) => string|null error message
 * @param {Function} options.createFn - (formState) => Promise - API create call
 * @param {Function} options.updateFn - (editingEntity, formState) => Promise - API update call
 * @param {Function} options.refetch - Refetch list data
 * @param {Function} options.mapEntityToForm - (entity) => formData for SET_FORM dispatch
 * @param {string} options.entityLabel - Display label ('Tooling', 'Product')
 */
export function useAssetForm({
  initialFormState,
  validateFn,
  createFn,
  updateFn,
  refetch,
  mapEntityToForm,
  entityLabel
}) {
  const { t } = useTranslation('assets');
  const [formReducer] = useState(() => createFormReducer(initialFormState));
  const [formState, dispatch] = useReducer(formReducer, initialFormState);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingEntity, setEditingEntity] = useState(null);
  const [selectorSearch, setSelectorSearch] = useState('');

  const clearMessages = useCallback(() => {
    setError('');
    setSuccess('');
  }, []);

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();
    clearMessages();

    const validationError = validateFn(formState);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);

    try {
      if (editingEntity) {
        await updateFn(editingEntity, formState);
        setSuccess(t('useAssetForm.updatedSuccessfully', { entityLabel }));
        setEditingEntity(null);
      } else {
        await createFn(formState);
        setSuccess(t('useAssetForm.addedSuccessfully', { entityLabel }));
      }

      dispatch({ type: 'RESET' });
      setSelectorSearch('');
      refetch();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('useAssetForm.errorSaving', { value: entityLabel.toLowerCase() }));
    } finally {
      setIsSubmitting(false);
    }
  }, [formState, editingEntity, validateFn, createFn, updateFn, refetch, clearMessages, entityLabel, t]);

  const handleEdit = useCallback((entity) => {
    setEditingEntity(entity);
    dispatch({ type: 'SET_FORM', data: mapEntityToForm(entity) });
    setSelectorSearch('');
    clearMessages();
  }, [mapEntityToForm, clearMessages]);

  const handleCancelEdit = useCallback(() => {
    setEditingEntity(null);
    dispatch({ type: 'RESET' });
    setSelectorSearch('');
    clearMessages();
  }, [clearMessages]);

  return {
    formState,
    dispatch,
    error,
    setError,
    success,
    isSubmitting,
    editingEntity,
    selectorSearch,
    setSelectorSearch,
    clearMessages,
    handleSubmit,
    handleEdit,
    handleCancelEdit
  };
}
