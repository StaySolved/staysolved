// client/src/components/app/common/Filter/SearchableFilterSelect.js
// Searchable dropdown for filter bars - combines dropdown look with type-to-filter
// Styled to match FilterSelect appearance

import React, { useState, useEffect, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import i18n from '../../../../i18n';

// Container with relative positioning for dropdown
const SelectContainer = styled.div`
  position: relative;
  min-width: 150px;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    min-width: unset;
  }
`;

// Input styled to look like FilterSelect
const SelectInput = styled.input`
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[8]} ${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  cursor: pointer;
  
  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
    cursor: text;
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    cursor: not-allowed;
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
  }
`;

// Chevron icon on the right - clickable to toggle dropdown
const ChevronIcon = styled.div`
  position: absolute;
  right: ${({ theme }) => theme.spacing[2]};
  top: 50%;
  transform: translateY(-50%) ${({ $isOpen }) => $isOpen ? 'rotate(180deg)' : 'rotate(0)'};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
  transition: transform 0.2s ease;
  display: flex;
  align-items: center;
  padding: ${({ theme }) => theme.spacing[1]};

  &:hover {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
`;

// Dropdown list
const DropdownList = styled.ul`
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  z-index: 9999;
  margin: ${({ theme }) => theme.spacing[1]} 0 0 0;
  padding: 0;
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  box-shadow: ${({ theme }) => theme.shadows.lg};
  max-height: 250px;
  overflow-y: auto;
  list-style: none;
`;

// Dropdown item
const DropdownItem = styled.li`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme, $isSelected }) => $isSelected ? theme.colors.primary.text : theme.colors.neutral.text.primary};
  background-color: ${({ theme, $isSelected }) => $isSelected ? `${theme.colors.primary.main}10` : 'transparent'};
  font-weight: ${({ $isSelected, theme }) => $isSelected ? theme.typography.fontWeights.medium : 'normal'};
  transition: background-color 0.15s ease;

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }

  &:first-child {
    border-radius: ${({ theme }) => `${theme.borderRadius.md} ${theme.borderRadius.md} 0 0`};
  }

  &:last-child {
    border-radius: ${({ theme }) => `0 0 ${theme.borderRadius.md} ${theme.borderRadius.md}`};
  }
`;

// No matches message
const NoMatchesItem = styled.li`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-style: italic;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  cursor: default;
`;

/**
 * SearchableFilterSelect - Searchable dropdown for filter bars
 * Looks like a regular select but allows typing to filter options
 * 
 * @param {string} value - Currently selected value
 * @param {function} onChange - Callback when value changes (receives value string)
 * @param {Array} options - Array of options: either strings or { value, label } objects
 * @param {string} placeholder - Placeholder text when no value selected
 * @param {boolean} disabled - Whether the select is disabled
 * @param {string} allLabel - Label for the "All" option (default: "All")
 * @param {string} allValue - Value for the "All" option (default: "")
 * @param {boolean} showAllOption - Whether to show an "All" option (default: true)
 */
const SearchableFilterSelect = ({
  value = '',
  onChange,
  options = [],
  placeholder = i18n.t('common:searchableFilterSelect.select'),
  disabled = false,
  allLabel = i18n.t('common:searchableFilterSelect.all'),
  allValue = '',
  showAllOption = true,
  id,
  'aria-label': ariaLabel
}) => {
  const { t } = useTranslation('common');
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  // Normalize options to { value, label } format
  const normalizedOptions = options.map(opt => 
    typeof opt === 'string' ? { value: opt, label: opt } : opt
  );

  // Add "All" option at the beginning if enabled
  const allOptions = showAllOption 
    ? [{ value: allValue, label: allLabel }, ...normalizedOptions]
    : normalizedOptions;

  // Filter options based on search term
  const filteredOptions = searchTerm
    ? allOptions.filter(opt => 
        opt.label.toLowerCase().includes(searchTerm.toLowerCase())
      )
    : allOptions;

  // Get display value - show label of selected option or search term
  const selectedOption = allOptions.find(opt => opt.value === value);
  const displayValue = isOpen ? searchTerm : (selectedOption?.label || '');

  // Handle click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
        setSearchTerm('');
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle input focus
  const handleFocus = useCallback(() => {
    setIsOpen(true);
    setSearchTerm('');
  }, []);

  // Handle input change (typing to filter)
  const handleInputChange = useCallback((e) => {
    setSearchTerm(e.target.value);
    if (!isOpen) setIsOpen(true);
  }, [isOpen]);

  // Handle option selection
  const handleSelect = useCallback((optionValue) => {
    onChange({ target: { value: optionValue } }); // Mimic native select event
    setIsOpen(false);
    setSearchTerm('');
    inputRef.current?.blur();
  }, [onChange]);

  // Handle chevron click to toggle dropdown
  const handleChevronClick = useCallback((e) => {
    e.stopPropagation();
    if (isOpen) {
      setIsOpen(false);
      setSearchTerm('');
      inputRef.current?.blur();
    } else {
      setIsOpen(true);
      inputRef.current?.focus();
    }
  }, [isOpen]);

  // Handle keyboard navigation
  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      setSearchTerm('');
      inputRef.current?.blur();
    } else if (e.key === 'Enter' && filteredOptions.length > 0) {
      e.preventDefault();
      handleSelect(filteredOptions[0].value);
    }
  }, [filteredOptions, handleSelect]);

  return (
    <SelectContainer ref={containerRef}>
      <SelectInput
        ref={inputRef}
        id={id}
        aria-label={ariaLabel}
        type="text"
        value={displayValue}
        onChange={handleInputChange}
        onFocus={handleFocus}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
      />
      <ChevronIcon $isOpen={isOpen} onClick={handleChevronClick}>
        <ChevronDown size={16} />
      </ChevronIcon>
      
      {isOpen && !disabled && (
        <DropdownList>
          {filteredOptions.length > 0 ? (
            filteredOptions.map((opt, index) => (
              <DropdownItem
                key={opt.value || `option-${index}`}
                onClick={() => handleSelect(opt.value)}
                $isSelected={opt.value === value}
              >
                {opt.label}
              </DropdownItem>
            ))
          ) : (
            <NoMatchesItem>{t('searchableFilterSelect.noMatchingOptions')}</NoMatchesItem>
          )}
        </DropdownList>
      )}
    </SelectContainer>
  );
};

SearchableFilterSelect.propTypes = {
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  options: PropTypes.arrayOf(
    PropTypes.oneOfType([
      PropTypes.string,
      PropTypes.shape({
        value: PropTypes.string.isRequired,
        label: PropTypes.string.isRequired
      })
    ])
  ),
  placeholder: PropTypes.string,
  disabled: PropTypes.bool,
  allLabel: PropTypes.string,
  allValue: PropTypes.string,
  showAllOption: PropTypes.bool,
  /** For a label's htmlFor */
  id: PropTypes.string,
  'aria-label': PropTypes.string
};

export default SearchableFilterSelect;
