// client/src/components/app/ComplianceReporting/components/complianceStyles.js
// The pieces the compliance tabs share: filter rows, the summary cards above a table,
// status badges and section headings.

import styled from 'styled-components';

import { Input, Select, Badge } from '../../common';
import LabelledGroup from '../../common/Form/LabelledGroup';

export const FilterRow = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  flex-wrap: wrap;
  align-items: flex-end;
`;

export const FilterGroup = styled(LabelledGroup)`
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

export const FilterLabel = styled.label`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

export const SmallInput = styled(Input)`
  height: 36px;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  min-width: 140px;
`;

export const SmallSelect = styled(Select)`
  height: 36px;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  min-width: 120px;
`;

export const SummaryCards = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

export const SummaryCard = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  text-align: center;
`;

export const SummaryValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme, $color }) => $color || theme.colors.neutral.text.primary};
`;

export const SummaryLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: 4px;
`;

export const EmptyRow = styled.td`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[4]} !important;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

export const RetentionStatusBadge = styled(Badge)`
  font-size: 11px;
  padding: 2px 8px;
  background: ${({ theme, $status }) => {
    switch ($status) {
      case 'past_retention': return theme.colors.status.error + '20';
      case 'approaching_expiry': return theme.colors.status.warning + '20';
      case 'healthy': return theme.colors.status.success + '20';
      default: return theme.colors.neutral.background;
    }
  }};
  color: ${({ theme, $status }) => {
    switch ($status) {
      case 'past_retention': return theme.colors.status.error;
      case 'approaching_expiry': return theme.colors.status.warning;
      case 'healthy': return theme.colors.status.success;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
`;

export const ActionButtonGroup = styled.div`
  display: flex;
  gap: 4px;
`;

export const SectionTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: ${({ theme }) => theme.spacing[4]} 0 ${({ theme }) => theme.spacing[2]};
`;

export const SubSection = styled.div`
  margin-top: ${({ theme }) => theme.spacing[4]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;
