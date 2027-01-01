// client/src/hooks/useFieldChoices.js
// What a "person" field and a "thing" field offer: the plant's people and what is in its
// tree. Loaded only when the fields in hand ask for one of them.
//   const { people, things } = useFieldChoices(fields);
// Anyone signed in reads both (names only): whoever fills a form picks from them.

import { useEffect, useState } from 'react';

import { api } from '../utils/apiClient';

export function useFieldChoices(fields) {
  const needsPeople = (fields || []).some(field => field.type === 'person' && !field.retired);
  const needsThings = (fields || []).some(field => field.type === 'thing' && !field.retired);
  const [people, setPeople] = useState(null);
  const [things, setThings] = useState(null);

  useEffect(() => {
    if (!needsPeople || people) return undefined;
    let cancelled = false;
    api.forms.people()
      .then((res) => { if (!cancelled) setPeople(res?.data?.people || []); })
      .catch(() => { if (!cancelled) setPeople([]); });
    return () => { cancelled = true; };
  }, [needsPeople, people]);

  useEffect(() => {
    if (!needsThings || things) return undefined;
    let cancelled = false;
    api.forms.things()
      .then((res) => { if (!cancelled) setThings(res?.data?.things || []); })
      .catch(() => { if (!cancelled) setThings([]); });
    return () => { cancelled = true; };
  }, [needsThings, things]);

  return { people: people || [], things: things || [] };
}
