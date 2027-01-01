// client/src/components/app/AssetManagement/shared/useAssetList.js
// Shared hook for asset list sorting and filtering (used by ToolingTab and ProductsTab)

import { useState, useMemo, useCallback } from 'react';

/**
 * Shared hook for client-side sorting.
 *
 * @param {string} defaultField - Default sort field name
 * @param {string} [defaultDirection='asc'] - Default sort direction
 */
export function useAssetSort(defaultField, defaultDirection = 'asc') {
  const [sortField, setSortField] = useState(defaultField);
  const [sortDirection, setSortDirection] = useState(defaultDirection);

  const handleSort = useCallback((field) => {
    if (sortField === field) {
      setSortDirection(current => current === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  }, [sortField]);

  return { sortField, sortDirection, handleSort };
}

/**
 * Shared hook for client-side filtering.
 *
 * @param {Object} defaultFilters - Default filter values (e.g. { tooling: '', line: '' })
 */
export function useAssetFilter(defaultFilters) {
  const [filters, setFilters] = useState(defaultFilters);

  const handleFilterChange = useCallback((key) => (e) => {
    setFilters(prev => ({ ...prev, [key]: e.target.value }));
  }, []);

  const hasFilters = useMemo(
    () => Object.values(filters).some(v => Boolean(v)),
    [filters]
  );

  return { filters, handleFilterChange, hasFilters };
}

/**
 * Shared hook that combines sorting and filtering for an asset list.
 *
 * @param {Array} items - The full data array
 * @param {Object} options
 * @param {Array<Object>} options.filterFields - Filter config: [{ key, accessor }]
 *   key matches the filter state key, accessor is (item) => string
 * @param {Object} options.sortAccessors - Map of sortField => (item) => value
 * @param {Object} filters - Current filter state
 * @param {string} sortField - Current sort field
 * @param {string} sortDirection - Current sort direction
 */
export function useSortedAndFiltered(items, { filterFields, sortAccessors }, filters, sortField, sortDirection) {
  return useMemo(() => {
    let result = [...items];

    // Apply filters
    for (const { key, accessor } of filterFields) {
      if (filters[key]) {
        const search = filters[key].toLowerCase();
        result = result.filter(item => accessor(item).toLowerCase().includes(search));
      }
    }

    // Apply sorting
    if (sortField && sortAccessors[sortField]) {
      const accessor = sortAccessors[sortField];
      result.sort((a, b) => {
        const aValue = accessor(a);
        const bValue = accessor(b);
        if (typeof aValue === 'string') {
          return sortDirection === 'asc' ? aValue.localeCompare(bValue) : bValue.localeCompare(aValue);
        }
        return sortDirection === 'asc' ? aValue - bValue : bValue - aValue;
      });
    }

    return result;
  }, [items, filterFields, sortAccessors, filters, sortField, sortDirection]);
}
