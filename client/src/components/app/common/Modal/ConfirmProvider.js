// client/src/components/app/common/Modal/ConfirmProvider.js
// Asks "are you sure?" in the app's own dialog instead of the browser's (window.confirm
// can't be translated or styled, isn't read well by screen readers, and some kiosk
// browsers block it). One dialog for the whole app:
//
//   const confirm = useConfirm();
//   if (!(await confirm({ message: t('...'), variant: 'danger', confirmText: t('...') }))) return;

// 1. React and React hooks
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';

// 8. Components
import ConfirmationModal from './ConfirmationModal';

const ConfirmContext = createContext(async () => false);

export function ConfirmProvider({ children }) {
  const [options, setOptions] = useState(null);
  const resolver = useRef(null);

  const confirm = useCallback((next = {}) => new Promise((resolve) => {
    // A second question while one is open answers the first with "no"
    resolver.current?.(false);
    resolver.current = resolve;
    setOptions(next);
  }), []);

  const answer = useCallback((value) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  }, []);

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <ConfirmationModal
        isOpen={Boolean(options)}
        onClose={() => answer(false)}
        onConfirm={() => answer(true)}
        variant="danger"
        {...(options || {})}
      />
    </ConfirmContext.Provider>
  );
}

ConfirmProvider.propTypes = {
  children: PropTypes.node
};

/** A function that asks the question and resolves to true (confirmed) or false */
export const useConfirm = () => useContext(ConfirmContext);

export default ConfirmProvider;
