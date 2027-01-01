// client/src/components/app/ComplianceReporting/hooks/useAccessReviews.js
// The Access Reviews tab: a review cycle (start one, decide on each person, sign it off)
// and the accounts worth a second look (dormant, or holding a lot of permissions).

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
export function useAccessReviews({ active, setLoading, setError }) {
  const { showNotification } = useNotifications();

  const [reviewDashboard, setReviewDashboard] = useState({});
  const [reviewList, setReviewList] = useState([]);
  const [reviewPagination, setReviewPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [dormantAccounts, setDormantAccounts] = useState([]);
  const [excessivePrivileges, setExcessivePrivileges] = useState([]);
  const [showInitiateForm, setShowInitiateForm] = useState(false);
  const [initiateForm, setInitiateForm] = useState({ reviewPeriod: '', dueDate: '' });
  const [reviewDecision, setReviewDecision] = useState({});
  const [showSignatureModal, setShowSignatureModal] = useState(null);

  const fetchAccessReviews = useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const [dashRes, listRes, dormantRes, excessRes] = await Promise.all([
        api.accessReviews.dashboard(),
        api.accessReviews.list({ page, limit: 50 }),
        api.accessReviews.dormantAccounts(),
        api.accessReviews.excessivePrivileges()
      ]);
      const dd = dashRes.data?.data || dashRes.data;
      const ld = listRes.data?.data || listRes.data;
      const dorm = dormantRes.data?.data || dormantRes.data;
      const exc = excessRes.data?.data || excessRes.data;
      setReviewDashboard(dd);
      setReviewList(ld.reviews || []);
      setReviewPagination(ld.pagination || { page: 1, pages: 1, total: 0 });
      setDormantAccounts(dorm.accounts || []);
      setExcessivePrivileges(exc.accounts || []);
    } catch (err) {
      setError(errorMessage(err, 'compliance:errors.loadReviews'));
    } finally {
      setLoading(false);
    }
  }, [setLoading, setError]);

  useEffect(() => {
    if (active) fetchAccessReviews();
  }, [active, fetchAccessReviews]);

  // Access review decision
  const handleReviewDecision = async (reviewId, decision, notes) => {
    try {
      await api.accessReviews.update(reviewId, { decision, reviewerNotes: notes });
      showNotification({ type: 'success', message: i18n.t('compliance:reviews.decided', { decision: i18n.t(`compliance:reviews.decisions.${decision}`) }) });
      setReviewDecision({});
      fetchAccessReviews();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:reviews.decideFailed') });
    }
  };

  const handleSignReview = async (reviewId, signatureData) => {
    try {
      await api.accessReviews.sign(reviewId, signatureData);
      showNotification({ type: 'success', message: i18n.t('compliance:reviews.signed') });
      setShowSignatureModal(null);
      fetchAccessReviews();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:reviews.signFailed') });
    }
  };

  const handleInitiateReview = async () => {
    if (!initiateForm.reviewPeriod || !initiateForm.dueDate) {
      showNotification({ type: 'warning', message: i18n.t('compliance:reviews.needPeriod') });
      return;
    }
    try {
      await api.accessReviews.initiate(initiateForm);
      showNotification({ type: 'success', message: i18n.t('compliance:reviews.started') });
      setShowInitiateForm(false);
      setInitiateForm({ reviewPeriod: '', dueDate: '' });
      fetchAccessReviews();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:reviews.startFailed') });
    }
  };

  return {
    reviewDashboard,
    reviewList,
    reviewPagination,
    dormantAccounts,
    excessivePrivileges,
    fetchAccessReviews,

    // Starting a review cycle
    showInitiateForm,
    setShowInitiateForm,
    initiateForm,
    setInitiateForm,
    handleInitiateReview,

    // Deciding on a review in its row, then signing it
    reviewDecision,
    setReviewDecision,
    handleReviewDecision,
    showSignatureModal,
    setShowSignatureModal,
    handleSignReview
  };
}

export default useAccessReviews;
