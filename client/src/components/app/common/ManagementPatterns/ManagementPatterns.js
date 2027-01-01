// common/ManagementPatterns/ManagementPatterns.js
// Shared styled components for management pages (Problem, Resolution, Role, UserRole, User)
// Extracted to eliminate ~50+ duplicate definitions across these modules.

import styled from 'styled-components';
import { Search } from 'lucide-react';
import Button from '../Button/Button';
import Input from '../Input/Input';
import TextArea from '../Input/TextArea';
import { Table } from '../Table/Table';
import { CardContent } from '../Card/Card';

// ============= SEARCH PATTERNS =============

export const MgmtSearchContainer = styled.div`
  position: relative;
  flex: 1;
  min-width: 200px;
`;

export const MgmtSearchIcon = styled(Search)`
  position: absolute;
  left: ${({ theme }) => theme.spacing[3]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  pointer-events: none;
`;

export const MgmtSearchInput = styled(Input)`
  width: 100%;
  height: 40px;
  padding-left: ${({ theme }) => theme.spacing[10]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

// ============= TABLE PATTERNS =============

export const MgmtResponsiveTable = styled(Table)`
  width: 100%;

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    display: block;

    thead {
      display: none;
    }

    tbody {
      display: block;
    }

    tr {
      display: block;
      margin-bottom: ${({ theme }) => theme.spacing[3]};
      border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
      border-radius: ${({ theme }) => theme.borderRadius.base};
      padding: ${({ theme }) => theme.spacing[3]};
      background-color: ${({ theme }) => theme.colors.neutral.background.light};
    }

    td {
      display: block;
      text-align: left;
      padding: ${({ theme }) => theme.spacing[2]} 0;
      border: none;
      font-size: ${({ theme }) => theme.typography.fontSizes.sm};

      &:before {
        content: attr(data-label) ': ';
        font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
        color: ${({ theme }) => theme.colors.neutral.text.secondary};
        display: inline-block;
        min-width: 80px;
      }

      &:last-child {
        margin-top: ${({ theme }) => theme.spacing[3]};
        padding-top: ${({ theme }) => theme.spacing[3]};
        border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

        &:before {
          display: none;
        }
      }
    }
  }
`;

export const MgmtTableContainer = styled.div`
  overflow-x: auto;
  margin: 0 -${({ theme }) => theme.spacing[4]};
  padding: 0 ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin: 0 -${({ theme }) => theme.spacing[3]};
    padding: 0 ${({ theme }) => theme.spacing[3]};
  }
`;

export const MgmtActionButton = styled(Button)`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  height: 36px;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  width: 100%;
  justify-content: center;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: auto;
    justify-content: flex-start;
  }
`;

export const MgmtActionButtonsGroup = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    flex-direction: column;
    width: 100%;
  }
`;

// ============= CARD / BUTTON PATTERNS =============

export const MgmtCardBody = styled(CardContent)`
  padding: ${({ theme }) => theme.spacing[4]};
  margin-bottom: 0;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

export const MgmtStyledButton = styled(Button)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  height: 40px;

  width: 100%;
  justify-content: center;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: auto;
    justify-content: flex-start;
  }
`;

// ============= FORM PATTERNS =============

export const MgmtStyledInput = styled(Input)`
  height: 44px;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
  }
`;

export const MgmtStyledTextArea = styled(TextArea)`
  min-height: 120px;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  padding: ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 3px ${({ theme }) => theme.colors.primary.main}20;
  }
`;

export const MgmtHelpText = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin: ${({ theme }) => theme.spacing[1]} 0 0 0;
`;

// ============= SECTION PATTERNS =============

export const MgmtSectionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  padding-bottom: ${({ theme }) => theme.spacing[3]};
  border-bottom: 2px solid ${({ theme }) => theme.colors.primary.main};
`;

export const MgmtSectionTitle = styled.h3`
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0;
`;

// ============= BULK IMPORT PATTERNS =============

export const MgmtBulkImportSection = styled.div`
  margin-top: ${({ theme }) => theme.spacing[4]};
  padding-top: ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

export const MgmtToggleButton = styled(MgmtStyledButton)`
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};

  &:hover:not(:disabled) {
    background-color: ${({ theme }) => theme.colors.neutral.background.dark};
  }

  svg:last-child {
    transition: transform ${({ theme }) => theme.transitions.fast};
    transform: ${({ $isOpen }) => $isOpen ? 'rotate(180deg)' : 'rotate(0deg)'};
  }
`;

// ============= QUALITY BADGE =============

export const MgmtQualityBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ theme }) => theme.colors.status.warning.light};
  color: ${({ theme }) => theme.colors.status.warning.dark};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

// ============= CHECKBOX PATTERNS =============

export const MgmtCheckboxGroup = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

export const MgmtCheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
  }
`;

export const MgmtCheckbox = styled.input`
  width: 18px;
  height: 18px;
  cursor: pointer;
  accent-color: ${({ theme }) => theme.colors.primary.main};
`;
