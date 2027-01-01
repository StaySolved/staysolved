// client/src/hooks/useCrews.js
// The plant's crews, for a form that puts a person in one or a screen that names them.
//   const crews = useCrews();   // [] until they arrive, and for a plant that has none
// A person who may not read them gets none, and the form offers shifts alone.
//   const on = useCrewsOn(date, shift);   // the crews the patterns put on that shift that day

import { useEffect, useState } from 'react';

import { api } from '../utils/apiClient';

export function useCrews() {
  const [crews, setCrews] = useState([]);
  useEffect(() => {
    let alive = true;
    api.crews.getAll()
      .then((res) => { if (alive) setCrews(res.data?.crews || []); })
      .catch(() => { if (alive) setCrews([]); });
    return () => { alive = false; };
  }, []);
  return crews;
}

/**
 * The crews the plant's patterns put on a shift on a day: [] while it loads, for a plant
 * with no crews, and where the day or the shift is not said.
 * @param {string} date - YYYY-MM-DD, the day the shift started
 * @param {string} shift - the shift's key
 */
export function useCrewsOn(date, shift) {
  const [crews, setCrews] = useState([]);
  useEffect(() => {
    if (!date || !shift) { setCrews([]); return undefined; }
    let alive = true;
    api.crews.on(date, shift)
      .then((res) => { if (alive) setCrews(res.data?.crews || []); })
      .catch(() => { if (alive) setCrews([]); });
    return () => { alive = false; };
  }, [date, shift]);
  return crews;
}
