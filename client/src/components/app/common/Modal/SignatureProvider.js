// client/src/components/app/common/Modal/SignatureProvider.js
// Asks the person to sign an action with their password (and their two-factor code when
// they use one). The server requires this on a few actions that change records others rely
// on: checklist templates, help request reasons, training waivers. One dialog for the app:
//
//   const sign = useSignature();
//   const signature = await sign({ title: t('...'), description: t('...'), rule: 'signChangeovers' });
//   if (!signature) return;                       // they cancelled
//   await api.things.save({ ...data, ...signature });

// 1. React and React hooks
import React, { createContext, useCallback, useContext, useRef, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';

// 6. Custom hooks
import { usePlantSettings } from '../../context/PlantSettingsContext';

// 8. Components
import ElectronicSignatureModal from './ElectronicSignatureModal';

const SignatureContext = createContext(async () => null);

export function SignatureProvider({ children }) {
  const [request, setRequest] = useState(null);
  const resolver = useRef(null);

  // A plant can say an action is not signed (Plant Settings > Rules): with `rule` naming
  // that rule, sign() then answers at once with nothing to add, and no dialog is shown
  const { rules } = usePlantSettings();
  const sign = useCallback(({ rule, ...options } = {}) => {
    if (rule && rules?.[rule] === false) return Promise.resolve({});
    return new Promise((resolve) => {
      resolver.current?.(null);
      resolver.current = resolve;
      setRequest(options);
    });
  }, [rules]);

  const answer = useCallback((signature) => {
    resolver.current?.(signature);
    resolver.current = null;
    setRequest(null);
  }, []);

  return (
    <SignatureContext.Provider value={sign}>
      {children}
      {request && (
        <ElectronicSignatureModal
          isOpen
          onClose={() => answer(null)}
          onConfirm={answer}
          {...request}
        />
      )}
    </SignatureContext.Provider>
  );
}

SignatureProvider.propTypes = {
  children: PropTypes.node
};

/** A function that asks for the signature and resolves to its fields, or null if cancelled */
export const useSignature = () => useContext(SignatureContext);

export default SignatureProvider;
