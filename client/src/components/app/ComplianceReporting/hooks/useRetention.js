// client/src/components/app/ComplianceReporting/hooks/useRetention.js
// The Retention tab: how long each kind of record is kept, adding and changing a policy
// (each change is signed), and the encryption status shown under the table.

import { useState, useEffect, useCallback } from 'react';

import { api } from '../../../../utils/apiClient';
import i18n from '../../../../i18n';
import { errorMessage } from '../../../../i18n/errors';

import { useNotifications } from '../../../../hooks/useNotifications';

/**
 * @param {Object} options
 * @param {boolean} options.active - the tab is open (it loads when opened)
 * @param {Function} options.setLoading - the page's loading flag
 * @param {Function} options.setError - the page's error line
 */
export function useRetention({ active, setLoading, setError }) {
  const { showNotification } = useNotifications();

  const [retentionStatus, setRetentionStatus] = useState({ policies: [], summary: {} });
  const [editingPolicyId, setEditingPolicyId] = useState(null);
  const [editForm, setEditForm] = useState({ retentionYears: '', regulatoryBasis: '', description: '' });
  // A change to a retention policy waiting for its electronic signature: { run(signature) }
  const [policySignature, setPolicySignature] = useState(null);
  // The "add policy" row: null while closed
  const [newPolicy, setNewPolicy] = useState(null);
  const [recordTypes, setRecordTypes] = useState([]);

  // Encryption status (sub-section of Retention)
  const [encryptionStatus, setEncryptionStatus] = useState(null);

  const fetchRetentionStatus = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.compliance.retentionStatus();
      const data = response.data?.data || response.data;
      setRetentionStatus(data);
    } catch (err) {
      setError(errorMessage(err, 'compliance:errors.loadRetention'));
    } finally {
      setLoading(false);
    }
  }, [setLoading, setError]);

  const fetchEncryptionStatus = useCallback(async () => {
    try {
      const response = await api.compliance.encryptionStatus();
      const data = response.data?.data || response.data;
      setEncryptionStatus(data.encryption || data);
    } catch {
      // Non-critical — don't block the retention tab
    }
  }, []);

  useEffect(() => {
    if (active) {
      fetchRetentionStatus();
      fetchEncryptionStatus();
    }
  }, [active, fetchRetentionStatus, fetchEncryptionStatus]);

  const handleReviewPolicy = async (policyId) => {
    try {
      await api.compliance.reviewRetentionPolicy(policyId);
      showNotification({ type: 'success', message: i18n.t('compliance:retention.reviewed') });
      fetchRetentionStatus();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:retention.reviewFailed') });
    }
  };

  const handleStartEdit = (policy) => {
    setEditingPolicyId(policy.policyId || policy._id);
    setEditForm({
      retentionYears: policy.retentionYears,
      regulatoryBasis: policy.regulatoryBasis || '',
      description: policy.description || ''
    });
  };

  // Changing or adding a policy needs an electronic signature: the server always asked for
  // one and this page never did, so every save was refused
  const handleSaveEdit = () => {
    setPolicySignature({
      run: async (signature) => {
        await api.compliance.updateRetentionPolicy(editingPolicyId, { ...editForm, ...signature });
        showNotification({ type: 'success', message: i18n.t('compliance:retention.updated') });
        setEditingPolicyId(null);
      }
    });
  };

  const handleStartNewPolicy = async () => {
    try {
      const res = await api.compliance.retentionRecordTypes();
      const types = res.data?.recordTypes || [];
      setRecordTypes(types);
      setNewPolicy({ modelName: types[0]?.modelName || '', retentionYears: 3, regulatoryBasis: '' });
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:retention.kindsFailed') });
    }
  };

  const handleSaveNewPolicy = () => {
    if (!newPolicy?.modelName || !newPolicy.retentionYears) {
      showNotification({ type: 'warning', message: i18n.t('compliance:retention.pickFirst') });
      return;
    }
    setPolicySignature({
      run: async (signature) => {
        await api.compliance.createRetentionPolicy({ ...newPolicy, ...signature });
        showNotification({ type: 'success', message: i18n.t('compliance:retention.added') });
        setNewPolicy(null);
      }
    });
  };

  const handleSignPolicy = async (signature) => {
    try {
      await policySignature.run(signature);
      setPolicySignature(null);
      fetchRetentionStatus();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:retention.saveFailed') });
    }
  };

  const handleCancelEdit = () => {
    setEditingPolicyId(null);
    setEditForm({ retentionYears: '', regulatoryBasis: '', description: '' });
  };

  return {
    retentionStatus,
    encryptionStatus,

    // Changing a policy in its row
    editingPolicyId,
    editForm,
    setEditForm,
    handleStartEdit,
    handleSaveEdit,
    handleCancelEdit,
    handleReviewPolicy,

    // The "add policy" row
    newPolicy,
    setNewPolicy,
    recordTypes,
    handleStartNewPolicy,
    handleSaveNewPolicy,

    // The signature a change waits for
    policySignature,
    setPolicySignature,
    handleSignPolicy
  };
}

export default useRetention;
