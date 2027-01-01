// client/src/components/app/LineDetailsModal/components/AccentSection.js
// A block inside an issue marked by a coloured line down its left side (affected
// products, recurrences).

import styled from 'styled-components';

const accentColor = ({ $variant, theme }) =>
  $variant === 'warning' ? theme.colors.status.warning : theme.colors.primary.main;

export const AccentSection = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding-left: ${({ theme }) => theme.spacing[3]};
  border-left: 3px solid ${accentColor};
`;

export const AccentSectionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${accentColor};
`;
