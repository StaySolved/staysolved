// client/src/components/app/common/Issues/IssueComponents.js

import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';

export const IssuesList = styled.ul`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[3]};
  padding: 0;
  margin: 0;
  list-style-type: none;
`;

export const IssueItem = styled.li`
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  padding: ${({ theme }) => theme.spacing[4]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border-left: 5px solid ${({ theme, $status }) => {
    switch ($status) {
      case 'open': return theme.colors.status.error;
      case 'in_progress': return theme.colors.status.warning;
      case 'paused': return theme.colors.status.info;
      case 'long_term_action': return theme.colors.status.info;
      case 'resolved': return theme.colors.status.success;
      default: return theme.colors.neutral.border.main;
    }
  }};
  overflow: hidden;
  min-width: 0;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }

  /* The issue someone tapped on the board, picked out when the window opens */
  ${({ $focused, theme }) => $focused && `
    outline: 3px solid ${theme.colors.secondary.main};
    outline-offset: 2px;
  `}
`;

export const IssueHeader = styled.div`
  position: relative;
  min-width: 0;
`;

export const IssueContent = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[2]};
  min-width: 0;
  width: 100%;
`;

export const IssueActions = styled.div`
  position: absolute;
  top: 0;
  right: 0;
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  align-items: flex-start;
  flex-shrink: 0;
`;

export const IssueActionButton = styled.button`
  background: none;
  border: none;
  color: ${({ theme, $variant }) => {
    switch ($variant) {
      case 'edit': return theme.colors.primary.text;
      case 'delete': return theme.colors.status.error;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
  padding: ${({ theme }) => theme.spacing[1]};
  cursor: pointer;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: all ${({ theme }) => theme.transitions.base};
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  /* 44px square, 8px apart, so Edit and Delete aren't confused with gloves */
  min-width: 44px;
  min-height: 44px;

  &:focus-visible {
    ${mixins.focusRing}
  }

  &:hover {
    background-color: ${({ theme, $variant }) => {
      switch ($variant) {
        case 'edit': return theme.colors.primary.main + '15';
        case 'delete': return theme.colors.status.error + '15';
        default: return theme.colors.neutral.text.secondary + '15';
      }
    }};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

export const IssueDescription = styled.p`
  margin: 0;
  /* Clear of Edit and Delete (two 44px buttons) in the top right corner */
  padding-right: ${({ theme }) => `calc(2 * 44px + ${theme.spacing[2]})`};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  word-wrap: break-word;
  overflow-wrap: break-word;
`;

export const IssueComments = styled.div`
  padding-top: ${({ theme }) => theme.spacing[2]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
`;

export const CommentsHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

export const CommentsText = styled.p`
  margin: 0;
  /* A part number or an address has no spaces to break at; without this it ran off the card */
  overflow-wrap: anywhere;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

export const AttachmentsSection = styled.div`
  padding-top: ${({ theme }) => theme.spacing[2]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
`;

export const AttachmentsHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

export const AttachmentsList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;

export const AttachmentItem = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  text-decoration: none;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  transition: all ${({ theme }) => theme.transitions.base};
  cursor: pointer;

  &:hover {
    background-color: ${({ theme }) => theme.colors.primary.main}10;
    border-color: ${({ theme }) => theme.colors.primary.main};
    color: ${({ theme }) => theme.colors.primary.text};
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

export const EditHistory = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light || theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
`;

export const EditHistoryHeader = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

export const IssueStatus = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme, $status }) => {
    switch ($status) {
      case 'open': return theme.colors.status.error;
      case 'in_progress': return theme.colors.status.warning;
      case 'paused': return theme.colors.status.info;
      case 'long_term_action': return theme.colors.status.info;
      case 'resolved': return theme.colors.status.success;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
`;

export const ResolutionDetails = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[1]};
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[2]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};

  p {
    margin: 0;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  strong {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    text-transform: uppercase;
    letter-spacing: 0.5px;
    font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  }
`;

export const ResolutionList = styled.ul`
  margin: 0;
  padding-left: 0;
  list-style: none;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  line-height: 1.4;

  li {
    margin-bottom: ${({ theme }) => theme.spacing[1]};

    &:last-child {
      margin-bottom: 0;
    }
  }
`;

export const IssueAuditTrail = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[2]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light || theme.colors.neutral.border.main};
`;

export const AuditEntry = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  min-width: 0;
`;

export const UserName = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

export const TimeStamp = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  margin-left: auto;
  white-space: nowrap;
  flex-shrink: 0;
`;

export const EmptyState = styled.p`
  text-align: center;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  padding: ${({ theme }) => theme.spacing[4]};
  margin: 0;
`;

const IssueComponents = {
  IssuesList,
  IssueItem,
  IssueHeader,
  IssueContent,
  IssueActions,
  IssueActionButton,
  IssueDescription,
  IssueComments,
  CommentsHeader,
  CommentsText,
  AttachmentsSection,
  AttachmentsHeader,
  AttachmentsList,
  AttachmentItem,
  EditHistory,
  EditHistoryHeader,
  IssueStatus,
  ResolutionDetails,
  ResolutionList,
  IssueAuditTrail,
  AuditEntry,
  UserName,
  TimeStamp,
  EmptyState
};

export default IssueComponents;
