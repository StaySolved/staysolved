// client/src/components/hooks/useDeleteModal.js
// Shared hook for delete confirmation modal pattern
// (TrainingList, RoleTrainingConfig, OnboardingTemplates)

import { useState, useCallback } from 'react';

/**
 * Hook for managing a delete confirmation modal with async delete handler.
 *
 * @param {Object} options
 * @param {Function} options.onDelete - Async function that performs the delete. Receives the item.
 * @param {Function} [options.onSuccess] - Called after successful delete with the item.
 * @param {Function} [options.onError] - Called on delete error with the error.
 * @returns {Object} Modal state and handlers
 *
 * @example
 * const { deleteTarget, isDeleting, openDelete, closeDelete, confirmDelete } = useDeleteModal({
 *   onDelete: (item) => api.training.delete(item._id),
 *   onSuccess: () => { fetchData(); setSuccess('Deleted'); },
 *   onError: (err) => setError(err.message)
 * });
 */
export function useDeleteModal({ onDelete, onSuccess, onError }) {
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const openDelete = useCallback((item) => {
    setDeleteTarget(item);
  }, []);

  const closeDelete = useCallback(() => {
    setDeleteTarget(null);
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await onDelete(deleteTarget);
      setDeleteTarget(null);
      onSuccess?.(deleteTarget);
    } catch (err) {
      onError?.(err);
    } finally {
      setIsDeleting(false);
    }
  }, [deleteTarget, onDelete, onSuccess, onError]);

  return {
    deleteTarget,
    isDeleting,
    isOpen: deleteTarget !== null,
    openDelete,
    closeDelete,
    confirmDelete
  };
}
