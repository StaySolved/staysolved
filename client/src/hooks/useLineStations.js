// client/src/hooks/useLineStations.js
// Stations for a line (assets under its Line in the asset tree), for the issue form.
// Returns an empty list when the line has no Line asset or the Line has no stations,
// so the form shows the station picker only when there is something to pick.

import { useState, useEffect } from 'react';
import { api } from '../utils/apiClient';

/**
 * @param {string} lineId
 * @returns {{ stations: Array<{ _id: string, name: string, assetType: string|null }>, loading: boolean }}
 */
export function useLineStations(lineId) {
  const [state, setState] = useState({ stations: [], loading: false });

  useEffect(() => {
    if (!lineId) return undefined;
    let cancelled = false;

    setState(prev => ({ ...prev, loading: true }));
    api.lines.getStations(lineId)
      .then((response) => {
        if (!cancelled) setState({ stations: response.data?.stations || [], loading: false });
      })
      .catch((err) => {
        // Stations are optional: on error the form simply hides the picker
        console.error('Failed to load stations:', err);
        if (!cancelled) setState({ stations: [], loading: false });
      });

    return () => { cancelled = true; };
  }, [lineId]);

  return state;
}

export default useLineStations;
