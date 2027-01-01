// client/src/hooks/useIncidentTypes.js
// The plant's kinds of safety incident (its list "incident_types", the server's
// config/lists.js). Each counts as one of the seven the app knows (components/app/config/
// safetyConstants.js), which decide what the form asks and the icon it shows, so a plant's
// own "Slip or trip" that counts as an injury asks who was hurt.
//   const types = useIncidentTypes();
//   types.entries        what is offered now: [{ key, name, means, icon, description, detailsKey }]
//   types.nameOf(key)    its name in the person's language (the app's own word where the list has not arrived)
//   types.meansOf(key)   which of the seven it counts as
//   types.meanings(keys) the same for a list of keys
//   types.iconOf(key)    the icon of what it counts as

import { useCallback, useMemo } from 'react';
import { HelpCircle } from 'lucide-react';

import { useList } from './useList';
import { INCIDENT_TYPES } from '../components/app/config/safetyConstants';

export function useIncidentTypes() {
  const list = useList('incident_types');
  const meansOf = useCallback(key => list.meansOf(key) || (INCIDENT_TYPES[key] ? key : null), [list]);
  const nameOf = useCallback((key) => {
    const named = list.nameOf(key);
    return named && named !== key ? named : (INCIDENT_TYPES[key]?.label || String(key || '').replace(/_/g, ' '));
  }, [list]);
  const meanings = useCallback(keys => (keys || []).map(meansOf).filter(Boolean), [meansOf]);
  const iconOf = useCallback(key => INCIDENT_TYPES[meansOf(key)]?.icon || HelpCircle, [meansOf]);
  // (before the list arrives, the seven the app knows)
  const entries = useMemo(() => (list.entries.length ? list.entries : Object.keys(INCIDENT_TYPES).map(key => ({ key, means: key })))
    .map(entry => ({
      key: entry.key,
      name: nameOf(entry.key),
      means: entry.means || entry.key,
      icon: INCIDENT_TYPES[entry.means || entry.key]?.icon || HelpCircle,
      description: INCIDENT_TYPES[entry.means || entry.key]?.description || '',
      detailsKey: INCIDENT_TYPES[entry.means || entry.key]?.detailsKey || null
    })), [list.entries, nameOf]);
  return { entries, nameOf, meansOf, meanings, iconOf };
}

export default useIncidentTypes;
