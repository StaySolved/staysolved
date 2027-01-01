// client/src/components/app/common/Search/SearchableDropdown.js
// Extended SearchableSelect component with "Add New" functionality
// Based on PMAreaForm pattern, extracted for reuse

import React, { useState, useEffect, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Search, X, Plus } from 'lucide-react';
import { 
  SearchableSelect, 
  SearchInput as BaseSearchInput, 
  DropdownList, 
  DropdownItem 
} from './SearchableSelect';
import i18n from '../../../../i18n';

// Extended SearchInput with optional icon positioning
const SearchInput = styled(BaseSearchInput)`
  padding-right: ${({ theme, $hasIcon }) => $hasIcon ? theme.spacing[10] : theme.spacing[3]};
`;

// Clickable icon wrapper (extends the base non-clickable one)
const SearchIconWrapper = styled.div`
  position: absolute;
  right: ${({ theme }) => theme.spacing[3]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
  transition: color ${({ theme }) => theme.transitions.base};

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
  }
`;

// Character counter for inputs with maxLength
const CharCounter = styled.div`
  text-align: right;
  margin-top: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme, $isNearLimit }) => 
    $isNearLimit ? theme.colors.status.warning : theme.colors.neutral.text.secondary
  };
`;

// Label for the dropdown (optional)
const Label = styled.label`
  display: block;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

// "Add New" option at the bottom of dropdown
const AddNewItem = styled(DropdownItem)`
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  color: ${({ theme }) => theme.colors.primary.text};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};

  &:hover {
    background-color: ${({ theme }) => theme.colors.primary.main}10;
  }
`;

// No matches message
const NoMatchesItem = styled(DropdownItem)`
  font-style: italic;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  cursor: default;

  &:hover {
    background-color: transparent;
  }
`;

/**
 * SearchableDropdown - Enhanced dropdown with search, autocomplete, and "Add New" functionality
 * 
 * @param {string} value - Current selected/typed value
 * @param {function} onChange - Callback when value changes
 * @param {string[]} options - Array of dropdown options
 * @param {string} placeholder - Input placeholder text
 * @param {boolean} disabled - Whether input is disabled
 * @param {boolean} allowAddNew - Show "Add New" option for custom entries
 * @param {number} maxLength - Maximum character length
 * @param {string} label - Optional label above input
 * @param {string} id - Input id for accessibility
 * @param {boolean} required - Whether field is required
 * @param {function} onAddNew - Optional callback when adding new item (receives the new value)
 * @param {string} addNewLabel - Custom label for "Add New" option
 */
const SearchableDropdown = ({
  value = '',
  onChange,
  options = [],
  placeholder = i18n.t('common:searchableDropdown.searchOrType'),
  disabled = false,
  allowAddNew = true,
  maxLength,
  label,
  id,
  required = false,
  onAddNew,
  addNewLabel = i18n.t('common:searchableDropdown.addNewItem')
}) => {
  const { t } = useTranslation('common');
  const [searchTerm, setSearchTerm] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const dropdownRef = useRef(null);
  const inputRef = useRef(null);

  // Filter options based on search term
  const filteredOptions = options.filter(option =>
    option.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Calculate if near character limit
  const isNearLimit = maxLength && value.length > (maxLength * 0.8);

  // Handle click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
        setIsAddingNew(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle input change
  const handleInputChange = useCallback((e) => {
    const newValue = maxLength ? e.target.value.slice(0, maxLength) : e.target.value;
    
    if (isAddingNew) {
      setSearchTerm(newValue);
    } else {
      setSearchTerm(newValue);
      onChange(newValue);
    }
  }, [isAddingNew, maxLength, onChange]);

  // Handle option selection
  const handleOptionSelect = useCallback((option) => {
    onChange(option);
    setSearchTerm('');
    setIsDropdownOpen(false);
    setIsAddingNew(false);
  }, [onChange]);

  // Handle "Add New" click
  const handleAddNew = useCallback(() => {
    if (searchTerm.trim()) {
      // If there's a search term, add it directly
      onChange(searchTerm.trim());
      if (onAddNew) {
        onAddNew(searchTerm.trim());
      }
      setSearchTerm('');
      setIsAddingNew(false);
    } else {
      // If no search term, enter "adding new" mode
      setIsAddingNew(true);
    }
    setIsDropdownOpen(false);
  }, [searchTerm, onChange, onAddNew]);

  // Handle icon click (toggle dropdown or clear)
  const handleIconClick = useCallback(() => {
    if (isDropdownOpen) {
      setIsDropdownOpen(false);
      setSearchTerm('');
    } else {
      setIsDropdownOpen(true);
      inputRef.current?.focus();
    }
  }, [isDropdownOpen]);

  // Determine what to show in input
  const displayValue = isAddingNew ? searchTerm : (value || searchTerm);

  return (
    <SearchableSelect ref={dropdownRef}>
      {label && (
        <Label htmlFor={id}>
          {label}
          {required && <span style={{ color: '#ef4444', marginLeft: '4px' }}>*</span>}
        </Label>
      )}
      
      <SearchInput
        ref={inputRef}
        id={id}
        value={displayValue}
        onChange={handleInputChange}
        onFocus={() => setIsDropdownOpen(true)}
        placeholder={placeholder}
        disabled={disabled}
        maxLength={maxLength}
        required={required}
        $hasIcon
      />
      
      <SearchIconWrapper onClick={handleIconClick}>
        {isDropdownOpen ? <X size={18} /> : <Search size={18} />}
      </SearchIconWrapper>
      
      {maxLength && (
        <CharCounter $isNearLimit={isNearLimit}>
          {t('searchableDropdown.characters', { count: value.length, maxLength })}
        </CharCounter>
      )}
      
      {isDropdownOpen && !disabled && (
        <DropdownList>
          {filteredOptions.length > 0 ? (
            filteredOptions.map((option, index) => (
              <DropdownItem
                key={`${option}-${index}`}
                onClick={() => handleOptionSelect(option)}
              >
                {option}
              </DropdownItem>
            ))
          ) : (
            <NoMatchesItem>
              {t('searchableDropdown.noMatchingOptions')}
            </NoMatchesItem>
          )}
          
          {allowAddNew && (
            <AddNewItem onClick={handleAddNew}>
              <Plus size={16} />
              {searchTerm.trim() 
                ? `Add "${searchTerm.trim()}"` 
                : addNewLabel
              }
            </AddNewItem>
          )}
        </DropdownList>
      )}
    </SearchableSelect>
  );
};

SearchableDropdown.propTypes = {
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  options: PropTypes.arrayOf(PropTypes.string),
  placeholder: PropTypes.string,
  disabled: PropTypes.bool,
  allowAddNew: PropTypes.bool,
  maxLength: PropTypes.number,
  label: PropTypes.string,
  id: PropTypes.string,
  required: PropTypes.bool,
  onAddNew: PropTypes.func,
  addNewLabel: PropTypes.string
};

export default SearchableDropdown;
