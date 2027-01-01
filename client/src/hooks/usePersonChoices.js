// client/src/hooks/usePersonChoices.js
// What the form for a person offers: the plant's trades, its areas and lines, and its
// people (to report to, to stand in). Loaded once for the page that adds and changes people.
//   const { choices, reload } = usePersonChoices();
// A person who may not read them gets empty lists, and the form shows none of the fields.

import { useCallback, useEffect, useState } from 'react';

import { api } from '../utils/apiClient';

const NONE = { trades: [], areas: [], lines: [], people: [] };

export function usePersonChoices() {
  const [choices, setChoices] = useState(NONE);
  const reload = useCallback(async () => {
    try {
      const res = await api.users.choices();
      setChoices({ ...NONE, ...(res.data || {}) });
    } catch {
      setChoices(NONE);
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { choices, reload };
}
