// client/src/hooks/useAddressFilters.js
// A page's filters kept in its address, so a link can carry them and useViews can keep and
// name them (the page opens the way the person left it). The address is the one place they
// live: a filter at its default is left out of it.

import { useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * @param {Object} defaults - each filter's key in the address and its value when it is not
 *   there: { line: '', range: '30', shift: '' }. Keep the object steady (a constant or useMemo).
 * @returns {{ filters: Object, setFilters: Function, setFilter: Function }}
 *   filters: every key of defaults, as the address says it or as its default
 *   setFilters({ key: value, ... }): changes several at once ('' or the default takes one out)
 */
export function useAddressFilters(defaults) {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(
    () => Object.fromEntries(Object.keys(defaults).map(key => [key, searchParams.get(key) || defaults[key]])),
    [searchParams, defaults]
  );

  const setFilters = useCallback((changes) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(changes).forEach(([key, value]) => {
        if (value === undefined || value === null || value === '' || value === defaults[key]) next.delete(key);
        else next.set(key, String(value));
      });
      next.sort();
      return next;
    }, { replace: true });
  }, [setSearchParams, defaults]);

  const setFilter = useCallback((key, value) => setFilters({ [key]: value }), [setFilters]);

  return { filters, setFilters, setFilter };
}

export default useAddressFilters;
