// client/src/components/app/common/Input/Input.js

import styled from 'styled-components';

export const Input = styled.input`
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  line-height: ${({ theme }) => theme.typography.lineHeights.normal};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme, $hasError }) => 
    $hasError ? theme.colors.status.error : theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  transition: all ${({ theme }) => theme.transitions.base};

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.dark};
    cursor: not-allowed;
    opacity: 0.6;
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
  }
`;

export const Select = styled.select`
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  padding-right: ${({ theme }) => theme.spacing[10]}; /* Space for custom arrow */
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  line-height: ${({ theme }) => theme.typography.lineHeights.normal};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%236b7280' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='m6 8 4 4 4-4'/%3e%3c/svg%3e");
  background-position: right ${({ theme }) => theme.spacing[3]} center;
  background-repeat: no-repeat;
  background-size: 16px 12px;
  border: 1px solid ${({ theme, $hasError }) => 
    $hasError ? theme.colors.status.error : theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  transition: all ${({ theme }) => theme.transitions.base};
  cursor: pointer;
  appearance: none; /* Remove default browser styling */
  -webkit-appearance: none;
  -moz-appearance: none;

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
    background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%233b82f6' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='m6 8 4 4 4-4'/%3e%3c/svg%3e");
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.dark};
    cursor: not-allowed;
    opacity: 0.6;
    background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%9ca3af' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='m6 8 4 4 4-4'/%3e%3c/svg%3e");
  }

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.neutral.border.dark};
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
    padding-right: ${({ theme }) => theme.spacing[12]};
    background-position: right ${({ theme }) => theme.spacing[4]} center;
  }

  /* Style the options */
  option {
    padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
    background-color: ${({ theme }) => theme.colors.neutral.background.light};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    
    &:hover {
      background-color: ${({ theme }) => theme.colors.primary.main}10;
    }
    
    &:checked {
      background-color: ${({ theme }) => theme.colors.primary.main};
      color: ${({ theme }) => theme.colors.neutral.white};
    }
  }
`;

export default Input;