// client/src/components/app/Demo/useDemoSwitch.js
// Switch to another of the demo plant's people in one step: end this session, then sign
// in as them through the landing page's one-click sign-in (Login.js, demoLogin). With a
// next page they land there if their role can see it, otherwise on the board
// (ProtectedRoute, demoSwitch).

import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../utils/apiClient';
import { clearPermissionCache } from '../../../utils/permissions';
import { useDemoInfo } from '../../../hooks';

/** @returns {(role: string, next?: string) => Promise<void>} */
export function useDemoSwitch() {
  const navigate = useNavigate();
  const demo = useDemoInfo();
  return useCallback(async (role, next) => {
    const login = demo?.logins?.find(l => l.role === role);
    if (!login) return;
    clearPermissionCache();
    try {
      await api.auth.logout();
    } catch {
      // Signing in again replaces the session anyway
    }
    navigate('/login', { state: { demoLogin: { email: login.email, password: demo.password, ...(next && { next }) } } });
  }, [demo, navigate]);
}

export default useDemoSwitch;
