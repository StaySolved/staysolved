// client/src/components/app/common/Form/TagMultiSelect.js
// Reusable tag-based multi-select dropdown component
// Use for selecting multiple items with tag display (e.g., toolings, categories, tags)

import React, { useState, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { X, CheckCircle, ChevronDown } from 'lucide-react';
import { IconActionButton } from '../Button/Button';
import i18n from '../../../../i18n';

// ==================== STYLED COMPONENTS ====================

const MultiSelectContainer = styled.div`
  position: relative;
`;

const MultiSelectInput = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  min-height: 46px;
  padding: ${({ theme }) => theme.spacing[3]};
  padding-right: ${({ theme }) => theme.spacing[8]};
  border: 1px solid ${({ theme, $hasError }) => 
    $hasError ? theme.colors.status.error : theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme, $disabled }) => 
    $disabled ? theme.colors.neutral.background.main : theme.colors.neutral.background.light};
  cursor: ${({ $disabled }) => $disabled ? 'not-allowed' : 'pointer'};
  transition: border-color ${({ theme }) => theme.transitions.base},
              box-shadow ${({ theme }) => theme.transitions.base};
  
  &:focus-within {
    border-color: ${({ theme, $disabled }) => 
      $disabled ? theme.colors.neutral.border.main : theme.colors.primary.main};
    box-shadow: ${({ theme, $disabled }) => 
      $disabled ? 'none' : `0 0 0 2px ${theme.colors.primary.main}20`};
  }
`;

const ChevronIcon = styled.div`
  position: absolute;
  right: ${({ theme }) => theme.spacing[3]};
  top: 50%;
  transform: translateY(-50%) ${({ $isOpen }) => $isOpen ? 'rotate(180deg)' : 'rotate(0)'};
  transition: transform ${({ theme }) => theme.transitions.base};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  pointer-events: none;
`;

const SelectedTag = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ theme }) => theme.colors.primary.main}15;
  color: ${({ theme }) => theme.colors.primary.text};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  max-width: 100%;
  
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const Placeholder = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
`;

const DropdownMenu = styled.div`
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  z-index: ${({ theme }) => theme.zIndex.dropdown};
  margin-top: ${({ theme }) => theme.spacing[1]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.md};
  max-height: 200px;
  overflow-y: auto;
`;

const DropdownOption = styled.div`
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[3]}`};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background-color: ${({ theme, $isSelected }) => 
    $isSelected ? theme.colors.primary.main + '15' : 'transparent'};
  display: flex;
  align-items: center;
  justify-content: space-between;
  transition: background-color ${({ theme }) => theme.transitions.fast};
  
  &:hover {
    background-color: ${({ theme, $isSelected }) => 
      $isSelected ? theme.colors.primary.main + '20' : theme.colors.neutral.background.main};
  }
`;

const NoOptionsMessage = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  text-align: center;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

// ==================== COMPONENT ====================

/**
 * TagMultiSelect - A multi-select dropdown with tag-based display
 * 
 * @param {Array} options - Array of option objects
 * @param {Array} selectedValues - Array of selected values
 * @param {Function} onChange - Callback when selection changes, receives array of values
 * @param {string} placeholder - Placeholder text when nothing is selected
 * @param {boolean} disabled - Whether the component is disabled
 * @param {boolean} hasError - Whether to show error styling
 * @param {Function} getOptionLabel - Function to extract label from option (default: opt => opt.label)
 * @param {Function} getOptionValue - Function to extract value from option (default: opt => opt.value)
 * @param {string} noOptionsMessage - Message to show when no options available
 */
function TagMultiSelect({ 
  options = [], 
  selectedValues = [], 
  onChange, 
  placeholder = i18n.t('common:tagMultiSelect.selectOptions'), 
  disabled = false,
  hasError = false,
  getOptionLabel = (opt) => opt.label || opt.name || opt,
  getOptionValue = (opt) => opt.value || opt.id || opt,
  noOptionsMessage = i18n.t('common:tagMultiSelect.noOptionsAvailable')
}) {
  const { t } = useTranslation('common');
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close dropdown on escape key
  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      return () => document.removeEventListener('keydown', handleEscape);
    }
  }, [isOpen]);

  const handleToggle = () => {
    if (!disabled) {
      setIsOpen(!isOpen);
    }
  };

  const handleSelect = (option) => {
    const value = getOptionValue(option);
    if (selectedValues.includes(value)) {
      onChange(selectedValues.filter(v => v !== value));
    } else {
      onChange([...selectedValues, value]);
    }
  };

  const handleRemove = (e, value) => {
    e.stopPropagation();
    onChange(selectedValues.filter(v => v !== value));
  };

  // Get label for a selected value
  const getLabelForValue = (value) => {
    const option = options.find(opt => getOptionValue(opt) === value);
    return option ? getOptionLabel(option) : value;
  };

  return (
    <MultiSelectContainer ref={containerRef}>
      <MultiSelectInput 
        onClick={handleToggle} 
        $disabled={disabled}
        $hasError={hasError}
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        tabIndex={disabled ? -1 : 0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleToggle();
          }
        }}
      >
        {selectedValues.length === 0 ? (
          <Placeholder>{placeholder}</Placeholder>
        ) : (
          selectedValues.map(value => (
            <SelectedTag key={value}>
              <span>{getLabelForValue(value)}</span>
              {!disabled && (
                <IconActionButton
                  $variant="danger"
                  $size="sm"
                  type="button"
                  onClick={(e) => handleRemove(e, value)}
                  aria-label={t('tagMultiSelect.remove', { value: getLabelForValue(value) })}
                >
                  <X size={14} />
                </IconActionButton>
              )}
            </SelectedTag>
          ))
        )}
        <ChevronIcon $isOpen={isOpen}>
          <ChevronDown size={16} />
        </ChevronIcon>
      </MultiSelectInput>
      
      {isOpen && !disabled && (
        <DropdownMenu role="listbox">
          {options.length === 0 ? (
            <NoOptionsMessage>{noOptionsMessage}</NoOptionsMessage>
          ) : (
            options.map(option => {
              const value = getOptionValue(option);
              const isSelected = selectedValues.includes(value);
              return (
                <DropdownOption
                  key={value}
                  $isSelected={isSelected}
                  onClick={() => handleSelect(option)}
                  role="option"
                  aria-selected={isSelected}
                >
                  {getOptionLabel(option)}
                  {isSelected && <CheckCircle size={14} />}
                </DropdownOption>
              );
            })
          )}
        </DropdownMenu>
      )}
    </MultiSelectContainer>
  );
}

TagMultiSelect.propTypes = {
  options: PropTypes.array,
  selectedValues: PropTypes.array,
  onChange: PropTypes.func.isRequired,
  placeholder: PropTypes.string,
  disabled: PropTypes.bool,
  hasError: PropTypes.bool,
  getOptionLabel: PropTypes.func,
  getOptionValue: PropTypes.func,
  noOptionsMessage: PropTypes.string
};

export default TagMultiSelect;
