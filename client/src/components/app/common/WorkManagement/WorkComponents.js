// client/src/components/app/common/WorkManagement/WorkComponents.js

import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';

export const WorkManagementSection = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  padding: ${({ theme }) => theme.spacing[4]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

export const WorkManagementHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

export const WorkersBadge = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  background-color: ${({ theme }) => theme.colors.neutral.border.main};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

export const WorkersDisplay = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[2]};
`;

export const WorkerItem = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border-left: 3px solid ${({ theme, $workStatus }) => {
    switch ($workStatus) {
      case 'working': return theme.colors.status.success;
      case 'waiting_materials': return theme.colors.status.warning;
      case 'safety_hold': return theme.colors.status.error;
      case 'waiting_production': return theme.colors.status.info;
      default: return theme.colors.neutral.border.main;
    }
  }};
`;

export const WorkerInfo = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[1]};
  flex: 1;
`;

export const WorkerName = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

export const WorkerStatus = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme, $workStatus }) => {
    switch ($workStatus) {
      case 'working': return theme.colors.status.success;
      case 'waiting_materials': return theme.colors.status.warning;
      case 'safety_hold': return theme.colors.status.error;
      case 'waiting_production': return theme.colors.status.info;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  text-transform: uppercase;
`;

export const WorkerTime = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

export const WorkControlsContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
  align-items: center;
`;

export const WorkButton = styled.button`
  ${mixins.flexCenter};
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border: 1px solid ${({ theme, $variant }) => {
    switch ($variant) {
      case 'primary': return theme.colors.primary.main;
      case 'success': return theme.colors.status.success;
      case 'warning': return theme.colors.status.warning;
      case 'danger': return theme.colors.status.error;
      case 'info': return theme.colors.status.info;
      default: return theme.colors.neutral.border.main;
    }
  }};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme, $variant, $active }) => {
    if ($active) {
      switch ($variant) {
        case 'primary': return theme.colors.primary.main;
        case 'success': return theme.colors.status.success;
        case 'warning': return theme.colors.status.warning;
        case 'danger': return theme.colors.status.error;
        case 'info': return theme.colors.status.info;
        default: return theme.colors.neutral.background.main;
      }
    }
    return theme.colors.neutral.background.light;
  }};
  color: ${({ theme, $variant, $active }) => {
    if ($active) return theme.colors.neutral.white;
    switch ($variant) {
      case 'primary': return theme.colors.primary.text;
      case 'success': return theme.colors.status.success;
      case 'warning': return theme.colors.status.warning;
      case 'danger': return theme.colors.status.error;
      case 'info': return theme.colors.status.info;
      default: return theme.colors.neutral.text.primary;
    }
  }};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover:not(:disabled) {
    background-color: ${({ theme, $variant, $active }) => {
      if ($active) {
        switch ($variant) {
          case 'primary': return theme.colors.primary.dark;
          case 'success': return theme.colors.status.success + 'dd';
          case 'warning': return theme.colors.status.warning + 'dd';
          case 'danger': return theme.colors.status.error + 'dd';
          case 'info': return theme.colors.status.info + 'dd';
          default: return theme.colors.neutral.background.main;
        }
      }
      switch ($variant) {
        case 'primary': return theme.colors.primary.main + '15';
        case 'success': return theme.colors.status.success + '15';
        case 'warning': return theme.colors.status.warning + '15';
        case 'danger': return theme.colors.status.error + '15';
        case 'info': return theme.colors.status.info + '15';
        default: return theme.colors.neutral.background.main;
      }
    }};
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

export const StatusSelect = styled.select`
  padding: ${({ theme }) => theme.spacing[2]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  min-width: 140px;

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

export const PauseStatusDisplay = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme, $reason }) => {
    switch ($reason) {
      case 'waiting_materials': return theme.colors.status.warning + '15';
      case 'safety_review': return theme.colors.status.error + '15';
      case 'waiting_production': return theme.colors.status.info + '15';
      default: return theme.colors.neutral.background.main;
    }
  }};
  border: 1px solid ${({ theme, $reason }) => {
    switch ($reason) {
      case 'waiting_materials': return theme.colors.status.warning;
      case 'safety_review': return theme.colors.status.error;
      case 'waiting_production': return theme.colors.status.info;
      default: return theme.colors.neutral.border.main;
    }
  }};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

export const PauseIcon = styled.div`
  color: ${({ theme, $reason }) => {
    switch ($reason) {
      case 'waiting_materials': return theme.colors.status.warning;
      case 'safety_review': return theme.colors.status.error;
      case 'waiting_production': return theme.colors.status.info;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
`;

export const PauseInfo = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[1]};
`;

export const PauseReason = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

export const PauseTime = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const WorkComponents = {
  WorkManagementSection,
  WorkManagementHeader,
  WorkersBadge,
  WorkersDisplay,
  WorkerItem,
  WorkerInfo,
  WorkerName,
  WorkerStatus,
  WorkerTime,
  WorkControlsContainer,
  WorkButton,
  StatusSelect,
  PauseStatusDisplay,
  PauseIcon,
  PauseInfo,
  PauseReason,
  PauseTime
};

export default WorkComponents;
