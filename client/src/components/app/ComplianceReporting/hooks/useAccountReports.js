// client/src/components/app/ComplianceReporting/hooks/useAccountReports.js
// Three read-only reports about accounts, one tab each: who has access, whose password
// is expiring, and who signed in when.

import { useState, useEffect, useCallback } from 'react';

import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';

/**
 * @param {Object} options
 * @param {string} options.activeTab - the open tab ('access', 'passwords' or 'logins' loads its report)
 * @param {Function} options.setLoading - the page's loading flag
 * @param {Function} options.setError - the page's error line
 */
export function useAccountReports({ activeTab, setLoading, setError }) {
  const [userAccessData, setUserAccessData] = useState([]);
  const [passwordData, setPasswordData] = useState({ users: [], summary: {} });
  const [loginHistory, setLoginHistory] = useState([]);
  const [loginPagination, setLoginPagination] = useState({ page: 1, pages: 1, total: 0 });

  const fetchUserAccess = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.compliance.userAccessReport();
      const data = response.data?.data || response.data;
      setUserAccessData(data.users || []);
    } catch (err) {
      setError(errorMessage(err, 'compliance:errors.loadAccess'));
    } finally {
      setLoading(false);
    }
  }, [setLoading, setError]);

  const fetchPasswordExpiry = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.compliance.passwordExpiryReport();
      const data = response.data?.data || response.data;
      setPasswordData(data);
    } catch (err) {
      setError(errorMessage(err, 'compliance:errors.loadPasswords'));
    } finally {
      setLoading(false);
    }
  }, [setLoading, setError]);

  const fetchLoginHistory = useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const response = await api.compliance.loginHistory({ page, limit: 50 });
      const data = response.data?.data || response.data;
      setLoginHistory(data.logs || []);
      setLoginPagination(data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      setError(errorMessage(err, 'compliance:errors.loadSignIns'));
    } finally {
      setLoading(false);
    }
  }, [setLoading, setError]);

  useEffect(() => {
    switch (activeTab) {
      case 'access': fetchUserAccess(); break;
      case 'passwords': fetchPasswordExpiry(); break;
      case 'logins': fetchLoginHistory(); break;
      default: break;
    }
  }, [activeTab, fetchUserAccess, fetchPasswordExpiry, fetchLoginHistory]);

  return {
    userAccessData,
    passwordData,
    loginHistory,
    loginPagination,
    fetchLoginHistory
  };
}

export default useAccountReports;
