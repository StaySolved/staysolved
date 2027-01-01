// client/src/components/app/TrainingManagement/TrainingPageComponents.js
// Shared styled components for Training Management pages (TrainingList, RoleTrainingConfig, OnboardingTemplates).
// Only the training-specific table wrapper and action bar: form components come from common.

import styled from 'styled-components';
import { Table, Th, Td } from '../common';

// ==================== TABLE COMPONENTS ====================

export const TableWrapper = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  overflow: hidden;
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

export const StyledTable = styled(Table)`
  margin-bottom: 0;
`;

export const StyledTh = styled(Th)`
  white-space: nowrap;
  text-align: ${({ $align }) => $align || 'left'};
`;

export const StyledTd = styled(Td)`
  vertical-align: middle;
  text-align: ${({ $align }) => $align || 'left'};
`;

// ==================== ACTION BAR ====================

export const ActionBar = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;
