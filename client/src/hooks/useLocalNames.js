// client/src/hooks/useLocalNames.js
// Names of the plant's things in the person's language.
//   const localName = useLocalName();      localName(line, 'name')
//   const problemName = useProblemName();  problemName(issue.description)
//   const { rootCauseName, actionName } = useResolutionNames();  by the keys issues store
// Issues store their problem as the plant's name, so problemName looks it up in the
// problems list (shared cache) for the person's language.

// 1. React and React hooks
import { useCallback, useEffect, useMemo, useState } from 'react';

// 5. API and utilities
import { api } from '../utils/apiClient';
import { getRootCauseLabel, getActionTakenLabel } from '../components/app/config/issueConstants';
import { localName as pickName } from '../i18n/names';

// 6. Custom hooks
import { useLanguage } from '../components/app/context/LanguageContext';
import { useProblemsCache } from './useProblemsCache';

export function useLocalName() {
  const { language } = useLanguage();
  return useCallback((item, field) => pickName(item, field, language), [language]);
}

export function useProblemName() {
  const { language } = useLanguage();
  // Deactivated problems too: their issues still show
  const { allProblems } = useProblemsCache();
  const byName = useMemo(() => new Map(allProblems.map(p => [p.problemName, p])), [allProblems]);
  return useCallback(name => byName.get(name)?.names?.[language] || name, [byName, language]);
}

/**
 * Root cause and action names by the keys resolved issues store, in the person's language;
 * the key written as words until the lists load or when one is missing.
 */
export function useResolutionNames() {
  const { language } = useLanguage();
  const [lists, setLists] = useState({ rootCauses: new Map(), actions: new Map() });

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.resolution.rootCauses.getAll(), api.resolution.actionsTaken.getAll()])
      .then(([causes, actions]) => {
        if (cancelled) return;
        const byKey = list => new Map((list || []).map(x => [x.key, x]));
        setLists({
          rootCauses: byKey(causes.data?.rootCauses || causes.rootCauses),
          actions: byKey(actions.data?.actionsTaken || actions.actionsTaken)
        });
      })
      .catch(() => {}); // the keys written as words still read
    return () => { cancelled = true; };
  }, []);

  const rootCauseName = useCallback(
    key => pickName(lists.rootCauses.get(key), 'label', language) || getRootCauseLabel(key),
    [lists, language]
  );
  const actionName = useCallback(
    key => pickName(lists.actions.get(key), 'label', language) || getActionTakenLabel(key),
    [lists, language]
  );
  return { rootCauseName, actionName };
}
