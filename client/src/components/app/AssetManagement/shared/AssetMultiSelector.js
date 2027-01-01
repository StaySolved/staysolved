// client/src/components/app/AssetManagement/shared/AssetMultiSelector.js
// Reusable multi-selector component for asset entity relationships

import React, { useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import { X, Search } from 'lucide-react';
import {
  MultiSelector,
  SelectedItems,
  SelectionChip,
  EmptySelection,
  SelectorSearchContainer,
  SelectorSearchIcon,
  SelectorSearchInput,
  OptionsList,
  OptionItem
} from './AssetManagementComponents';
import i18n from '../../../../i18n';

/**
 * A shared multi-selector with search, chip display, and checkbox list.
 *
 * @param {Object} props
 * @param {Array} props.items - All available items to select from
 * @param {Array<string>} props.selectedIds - Currently selected item IDs
 * @param {Function} props.onToggle - (id) => void - Toggle an item
 * @param {Function} props.onRemove - (id) => void - Remove an item
 * @param {string} props.displayField - Field name for display text (e.g. 'name')
 * @param {string} props.idField - Field name for ID (default '_id')
 * @param {string} props.searchPlaceholder - Placeholder for search input
 * @param {string} props.emptyText - Text when nothing is selected
 * @param {string} props.noMatchText - Text when search has no matches
 * @param {string} props.noItemsText - Text when no items exist
 * @param {boolean} props.disabled - Disable interaction
 * @param {string} props.searchValue - Controlled search value
 * @param {Function} props.onSearchChange - (value) => void
 */
function AssetMultiSelector({
  items,
  selectedIds,
  onToggle,
  onRemove,
  displayField,
  idField = '_id',
  searchPlaceholder = i18n.t('assets:assetMultiSelector.search'),
  emptyText = i18n.t('assets:assetMultiSelector.noItemsSelected'),
  noMatchText = i18n.t('assets:assetMultiSelector.noItemsMatchYourSearch'),
  noItemsText = i18n.t('assets:assetMultiSelector.noItemsAvailable'),
  disabled = false,
  searchValue,
  onSearchChange
}) {
  const filteredItems = useMemo(() => {
    const sorted = [...items].sort((a, b) =>
      (a[displayField] || '').localeCompare(b[displayField] || '')
    );
    if (!searchValue?.trim()) return sorted;
    return sorted.filter(item =>
      (item[displayField] || '').toLowerCase().includes(searchValue.toLowerCase())
    );
  }, [items, searchValue, displayField]);

  const selectedObjects = useMemo(() => {
    return selectedIds
      .map(id => items.find(item => item[idField] === id))
      .filter(Boolean)
      .sort((a, b) => (a[displayField] || '').localeCompare(b[displayField] || ''));
  }, [selectedIds, items, idField, displayField]);

  const handleSearchInput = useCallback((e) => {
    onSearchChange(e.target.value);
  }, [onSearchChange]);

  return (
    <MultiSelector>
      <SelectedItems>
        {selectedObjects.length > 0 ? (
          selectedObjects.map(item => (
            <SelectionChip key={item[idField]}>
              {item[displayField]}
              <button
                type="button"
                className="remove-button"
                onClick={() => onRemove(item[idField])}
                disabled={disabled}
              >
                <X size={12} />
              </button>
            </SelectionChip>
          ))
        ) : (
          <EmptySelection>{emptyText}</EmptySelection>
        )}
      </SelectedItems>

      <SelectorSearchContainer>
        <SelectorSearchIcon>
          <Search size={20} />
        </SelectorSearchIcon>
        <SelectorSearchInput
          type="text"
          aria-label={searchPlaceholder}
          placeholder={searchPlaceholder}
          value={searchValue}
          onChange={handleSearchInput}
          disabled={disabled}
        />
      </SelectorSearchContainer>

      <OptionsList>
        {filteredItems.length > 0 ? (
          filteredItems.map(item => (
            <OptionItem key={item[idField]}>
              <input
                type="checkbox"
                checked={selectedIds.includes(item[idField])}
                onChange={() => onToggle(item[idField])}
                disabled={disabled}
              />
              {item[displayField]}
            </OptionItem>
          ))
        ) : (
          <EmptySelection style={{ padding: '1rem', textAlign: 'center' }}>
            {searchValue ? noMatchText : noItemsText}
          </EmptySelection>
        )}
      </OptionsList>
    </MultiSelector>
  );
}

AssetMultiSelector.propTypes = {
  items: PropTypes.arrayOf(PropTypes.object).isRequired,
  selectedIds: PropTypes.arrayOf(PropTypes.string).isRequired,
  onToggle: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  displayField: PropTypes.string.isRequired,
  idField: PropTypes.string,
  searchPlaceholder: PropTypes.string,
  emptyText: PropTypes.string,
  noMatchText: PropTypes.string,
  noItemsText: PropTypes.string,
  disabled: PropTypes.bool,
  searchValue: PropTypes.string,
  onSearchChange: PropTypes.func.isRequired
};

export default React.memo(AssetMultiSelector);
