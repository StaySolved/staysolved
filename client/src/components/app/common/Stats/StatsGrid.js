// client/src/components/app/common/Stats/StatsGrid.js - STANDARDIZED STATS COMPONENTS

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';

// Standardized Stats Grid Container
export const StatsContainer = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: repeat(4, 1fr);
  }
`;

// Standardized Stat Card Component
export const StatCard = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding: ${({ theme }) => theme.spacing[3]};
  transition: all ${({ theme }) => theme.transitions.base};
  min-width: 0;
  overflow: hidden;
`;

export const StatInfo = styled.div`
  min-width: 0;
  overflow: hidden;
`;

export const StatTitle = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin: 0 0 ${({ theme }) => theme.spacing[1]} 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export const StatValue = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: ${({ theme, $variant }) => {
    switch ($variant) {
      case 'info': 
      case 'blue': return '#3B82F6';
      case 'warning': 
      case 'orange': 
      case 'yellow': return '#F59E0B';
      case 'error': 
      case 'red': return '#EF4444';
      case 'success': 
      case 'green': return '#10B981';
      case 'purple': return '#8B5CF6';
      default: return theme.colors.neutral.text.primary;
    }
  }};
`;

export const StatSubtitle = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  margin: ${({ theme }) => theme.spacing[1]} 0 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

// Reusable StatCard Component - simple title/value display
export const StatCardComponent = ({ title, value, variant = 'blue', subtitle, ...props }) => {
  return (
    <StatCard {...props}>
      <StatInfo>
        <StatTitle>{title}</StatTitle>
        <StatValue $variant={variant}>{value}</StatValue>
        {subtitle && (
          <StatSubtitle>{subtitle}</StatSubtitle>
        )}
      </StatInfo>
    </StatCard>
  );
};

// Complete StatsGrid component for easy use
export const StatsGrid = ({ children, ...props }) => {
  return (
    <StatsContainer {...props}>
      {children}
    </StatsContainer>
  );
};

StatCardComponent.propTypes = {
  title: PropTypes.node,
  value: PropTypes.node,
  variant: PropTypes.string,
  subtitle: PropTypes.node
};

StatsGrid.propTypes = {
  children: PropTypes.node
};

export default StatsGrid;
