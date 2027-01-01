// client/src/components/app/context/LanguageContext.js
// Which language each person sees. Signed in: their own language, else the
// plant's default. Before sign-in: the browser's language. On the demo the accounts are
// shared by every visitor, so a pick is kept in this browser only, never on the account.
// Picking a language shows it at once and saves it to the person's account.

// 1. React and React hooks
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import {
  LANGUAGES, DEFAULT_LANGUAGE, applyLanguage, browserLanguage, storedLanguage, storeLanguage
} from '../../../i18n';

// 6. Custom hooks
import { usePlantSettings } from './PlantSettingsContext';

const LanguageContext = createContext({
  language: DEFAULT_LANGUAGE,
  languages: LANGUAGES,
  canChoose: LANGUAGES.length > 1,
  saveFailed: false,
  chooseLanguage: () => {}
});

/** What this person should see, before any pick made in this session */
function wantedLanguage({ user, demoMode, defaultLanguage }) {
  if (!user) return storedLanguage() || browserLanguage() || DEFAULT_LANGUAGE;
  if (demoMode) return storedLanguage() || defaultLanguage;
  return user.language || defaultLanguage;
}

export const LanguageProvider = ({ user, children }) => {
  const { demoMode, defaultLanguage } = usePlantSettings();
  const [state, setState] = useState({ language: DEFAULT_LANGUAGE, picked: null, saveFailed: false });

  // A different person, or their language coming back from the server, replaces a pick
  const userId = user?.id;
  const userLanguage = user?.language;
  useEffect(() => {
    setState(prev => ({ ...prev, picked: null, saveFailed: false }));
  }, [userId, userLanguage]);

  const wanted = state.picked || wantedLanguage({ user, demoMode, defaultLanguage });

  useEffect(() => {
    let current = true;
    applyLanguage(wanted).then((language) => {
      if (current) setState(prev => (prev.language === language ? prev : { ...prev, language }));
    });
    return () => { current = false; };
  }, [wanted]);

  const chooseLanguage = useCallback(async (code) => {
    setState(prev => ({ ...prev, picked: code, saveFailed: false }));
    if (!user || demoMode) {
      storeLanguage(code);
      return;
    }
    try {
      await api.users.setMyLanguage(code);
    } catch (err) {
      setState(prev => ({ ...prev, saveFailed: true }));
    }
  }, [user, demoMode]);

  const value = useMemo(() => ({
    language: state.language,
    languages: LANGUAGES,
    canChoose: LANGUAGES.length > 1,
    saveFailed: state.saveFailed,
    chooseLanguage
  }), [state.language, state.saveFailed, chooseLanguage]);

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
};

LanguageProvider.propTypes = {
  user: PropTypes.shape({ id: PropTypes.string, language: PropTypes.string }),
  children: PropTypes.node.isRequired
};

/** { language, languages: [{ code, name, beta }], canChoose, saveFailed, chooseLanguage(code) } */
export const useLanguage = () => useContext(LanguageContext);

export default LanguageContext;
