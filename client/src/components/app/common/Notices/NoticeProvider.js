// client/src/components/app/common/Notices/NoticeProvider.js
// "Saved", "Deleted", "That failed: ...": the short line a screen shows after an action,
// drawn over whatever page or window is open. One stack for the whole app:
//
//   const { showNotification } = useNotifications();
//   showNotification({ type: 'success', message });   // info | success | warning | error
//
// The hook once kept these in a list nothing drew, so about a hundred messages
// across twenty screens were never seen. (What the plant's rules tell a person is a
// different thing: hooks/useNotices.js.)

// 1. React and React hooks
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { AlertTriangle, CheckCircle, Info, X, XCircle } from 'lucide-react';

// How long a notice stays unless the caller says otherwise. A failure stays until it is
// closed: it may be the only sign that something was not saved.
const STAY_MS = { info: 4000, success: 4000, warning: 8000, error: 0 };
// More than this at once and the oldest goes
const MOST_SHOWN = 4;

const ICONS = { info: Info, success: CheckCircle, warning: AlertTriangle, error: XCircle };

const statusColor = ({ theme, $type }) => theme.colors.status[$type] || theme.colors.status.info;

const Stack = styled.div`
  position: fixed;
  z-index: ${({ theme }) => theme.zIndex.tooltip};
  left: ${({ theme }) => theme.spacing[4]};
  right: ${({ theme }) => theme.spacing[4]};
  bottom: ${({ theme }) => theme.spacing[4]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  pointer-events: none;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    left: auto;
    width: 380px;
  }

  @media print {
    display: none;
  }
`;

const Notice = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-left: 4px solid ${statusColor};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.lg};
  font-family: ${({ theme }) => theme.typography.fontFamily.body};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  line-height: 1.4;
  pointer-events: auto;

  > svg {
    flex-shrink: 0;
    margin-top: 2px;
    color: ${statusColor};
  }
`;

const NoticeText = styled.p`
  flex: 1;
  margin: 0;
  overflow-wrap: anywhere;
`;

const CloseNotice = styled.button`
  flex-shrink: 0;
  display: inline-flex;
  padding: ${({ theme }) => theme.spacing[1]};
  margin: -${({ theme }) => theme.spacing[1]};
  border: none;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: transparent;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary.main};
    outline-offset: 1px;
  }
`;

const noop = () => {};
const NoticeContext = createContext({
  showNotification: () => null,
  dismissNotification: noop,
  clearAllNotifications: noop
});

let nextId = 1;

export function NoticeProvider({ children }) {
  const { t } = useTranslation('common');
  const [notices, setNotices] = useState([]);
  const timers = useRef(new Map());

  const dismissNotification = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setNotices(prev => prev.filter(notice => notice.id !== id));
  }, []);

  const showNotification = useCallback(({ type = 'info', message, duration, persistent = false } = {}) => {
    if (!message) return null;
    const id = nextId++;
    const stay = persistent ? 0 : (duration ?? STAY_MS[type] ?? STAY_MS.info);

    setNotices(prev => [...prev, { id, type, message }].slice(-MOST_SHOWN));
    if (stay > 0) timers.current.set(id, setTimeout(() => dismissNotification(id), stay));
    return id;
  }, [dismissNotification]);

  const clearAllNotifications = useCallback(() => {
    timers.current.forEach(timer => clearTimeout(timer));
    timers.current.clear();
    setNotices([]);
  }, []);

  // No timer outlives the app
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(timer => clearTimeout(timer));
  }, []);

  // The three functions never change, so a screen that shows a notice is not drawn again
  // each time one appears
  const actions = useMemo(
    () => ({ showNotification, dismissNotification, clearAllNotifications }),
    [showNotification, dismissNotification, clearAllNotifications]
  );

  return (
    <NoticeContext.Provider value={actions}>
      {children}
      <Stack>
        {notices.map((notice) => {
          const Icon = ICONS[notice.type] || Info;
          return (
            // A failure interrupts a screen reader; anything else waits its turn
            <Notice key={notice.id} $type={notice.type} role={notice.type === 'error' ? 'alert' : 'status'}>
              <Icon size={18} aria-hidden="true" />
              <NoticeText>{notice.message}</NoticeText>
              <CloseNotice
                type="button"
                onClick={() => dismissNotification(notice.id)}
                aria-label={t('notices.close')}
                title={t('notices.close')}
              >
                <X size={16} aria-hidden="true" />
              </CloseNotice>
            </Notice>
          );
        })}
      </Stack>
    </NoticeContext.Provider>
  );
}

NoticeProvider.propTypes = {
  children: PropTypes.node
};

/** { showNotification({ type, message, duration, persistent }), dismissNotification(id), clearAllNotifications() } */
export const useNotifications = () => useContext(NoticeContext);

export default NoticeProvider;
