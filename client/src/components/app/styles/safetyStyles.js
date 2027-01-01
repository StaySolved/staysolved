// styles/safetyStyles.js - ALIGNED WITH DASHBOARD STANDARDS

import styled from 'styled-components';

// Severity Badge - Dynamic styled component using theme
export const SeverityBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  text-transform: uppercase;
  letter-spacing: 0.05em;
  
  background-color: ${({ $severity, theme }) => {
    switch ($severity) {
      case 'low': return `${theme.colors.status.success}20`;
      case 'medium': return `${theme.colors.status.warning}20`;
      case 'high': return `${theme.colors.status.error}20`;
      case 'critical': return `${theme.colors.status.error}30`;
      default: return `${theme.colors.neutral.text.disabled}20`;
    }
  }};
  
  color: ${({ $severity, theme }) => {
    switch ($severity) {
      case 'low': return theme.colors.status.success;
      case 'medium': return theme.colors.status.warning;
      case 'high': return theme.colors.status.error;
      case 'critical': return theme.colors.status.error;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
`;

// Status Indicator - Dynamic styled component using theme
export const StatusIndicator = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  
  background-color: ${({ $status, theme }) => {
    switch ($status) {
      case 'reported': return `${theme.colors.primary.main}20`;
      case 'under_investigation': return '#8B5CF620';
      case 'action_required': return `${theme.colors.status.warning}20`;
      case 'monitored': return `${theme.colors.status.info}20`;
      case 'closed': return `${theme.colors.status.success}20`;
      default: return `${theme.colors.neutral.text.disabled}20`;
    }
  }};
  
  color: ${({ $status, theme }) => {
    switch ($status) {
      case 'reported': return theme.colors.primary.text;
      case 'under_investigation': return '#8B5CF6';
      case 'action_required': return theme.colors.status.warning;
      case 'monitored': return theme.colors.status.info;
      case 'closed': return theme.colors.status.success;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
`;

// Chart Container - Responsive container for analytics charts
export const ChartContainer = styled.div`
  position: relative;
  height: ${({ $height }) => $height || '300px'};
  width: 100%;
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[4]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    height: ${({ $mobileHeight }) => $mobileHeight || '250px'};
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

// Safety-specific utility styled components
export const SafetyCard = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding: ${({ theme }) => theme.spacing[4]};
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    box-shadow: ${({ theme }) => theme.shadows.md};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

export const SafetyIconWrapper = styled.div`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[2]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ $variant, theme }) => {
    switch ($variant) {
      case 'error': return `${theme.colors.status.error}20`;
      case 'warning': return `${theme.colors.status.warning}20`;
      case 'success': return `${theme.colors.status.success}20`;
      case 'info': return `${theme.colors.status.info}20`;
      default: return `${theme.colors.neutral.text.disabled}20`;
    }
  }};
  
  color: ${({ $variant, theme }) => {
    switch ($variant) {
      case 'error': return theme.colors.status.error;
      case 'warning': return theme.colors.status.warning;
      case 'success': return theme.colors.status.success;
      case 'info': return theme.colors.status.info;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
`;

// Priority Level Indicator
export const PriorityIndicator = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  
  background-color: ${({ $priority, theme }) => {
    switch ($priority) {
      case 'critical': return `${theme.colors.status.error}15`;
      case 'high': return `${theme.colors.status.error}10`;
      case 'medium': return `${theme.colors.status.warning}15`;
      case 'low': return `${theme.colors.status.success}15`;
      default: return `${theme.colors.neutral.text.disabled}15`;
    }
  }};
  
  color: ${({ $priority, theme }) => {
    switch ($priority) {
      case 'critical': return theme.colors.status.error;
      case 'high': return theme.colors.status.error;
      case 'medium': return theme.colors.status.warning;
      case 'low': return theme.colors.status.success;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
  
  border-left: 3px solid ${({ $priority, theme }) => {
    switch ($priority) {
      case 'critical': return theme.colors.status.error;
      case 'high': return theme.colors.status.error;
      case 'medium': return theme.colors.status.warning;
      case 'low': return theme.colors.status.success;
      default: return theme.colors.neutral.text.disabled;
    }
  }};
`;