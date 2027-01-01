// client/src/components/app/LineDashboard/components/LineCard.js

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { usePlantTerms, usePlantSettings, useLocalName, useProblemName } from '../../../../hooks';
import { mixins } from '../../../../styles/app/theme';

import { hasPermission } from '../../../../utils/permissions';
import { callKindIcon, isOtherCall } from '../../../../utils/callKinds';
import { runSays } from '../../../../utils/runs';
import { timeAgo, formatDay, formatDate } from '../../../../i18n/format';
import { useList } from '../../../../hooks/useList';
import { Sliders, BookOpen, Radio, Plus } from 'lucide-react';
import { 
  Card, 
  CardContent, 
  Button 
} from '../../common';
import { pressable } from '../../../../utils/pressable';

// Helper function to check if an issue needs quality follow-up
const needsQualityFollowUp = (issue) => {
  return issue?.isQualityRelated === true && 
         issue?.qualityHold?.holdInfoCompleted !== true;
};

// Status colors are now pulled from theme in the IssueItem component
// Mapping: open -> error, in_progress/paused -> warning, long_term_action -> info

// Line card with neutral background - only colors green when no issues
const LineCardStyled = styled(Card)`
  position: relative;
  background-color: ${({ theme }) => theme.colors.neutral.background.dark};  // Neutral gray for all cards
  border: 2px solid ${({ theme }) => theme.colors.primary.main};  // Navy blue border for visual separation
  cursor: pointer;
  overflow: hidden;
  min-height: 80px;
  height: 100%;
  
  /* Flexbox to align content at top */
  display: flex !important;
  flex-direction: column !important;
  justify-content: flex-start !important;
  align-items: stretch !important;
  
  /* Opacity based on priority level */
  opacity: ${({ $priorityLevel, $hasAnyIssues }) => {
    if (!$hasAnyIssues) return 0.85; // Green cards slightly dimmed
    switch ($priorityLevel) {
      case 'critical': return 1.0;
      case 'high': return 0.95;
      case 'medium': return 0.9;
      default: return 0.85;
    }
  }};
  
  &:hover {
    transform: translateY(-2px);
    box-shadow: ${({ theme }) => theme.shadows.md};
    opacity: 1.0;
  }

  &:active {
    transform: translateY(0);
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    min-height: 60px;
  }
`;

// Enhanced CardContent with line-specific layout
const LineCardContent = styled(CardContent)`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: 0; /* Override default CardContent margin */
  flex-shrink: 0; /* Don't shrink - stay at natural height */
`;

// Line name using theme typography - larger for wall display
const LineName = styled.h3`
  font-size: ${({ theme, $isWallDisplay }) =>
    $isWallDisplay ? `clamp(${theme.typography.fontSizes['2xl']}, 2.2vw, 3.5rem)` : theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0;
  line-height: 1.2;
  flex: 0 0 auto;
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

// The line's name opens its window: the one control for that on the card
const OpenButton = styled.button`
  display: block;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.secondary.main};
    outline-offset: 2px;
    border-radius: ${({ theme }) => theme.borderRadius.sm};
  }
`;

// Container for action buttons on the card header
const CardActionButtons = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  flex: 0 0 auto;
`;

// Icon button for card header actions (docs, signals, parameters)
// Icon only: its title is also its name for screen readers and touch
const CardIconButton = styled(Button).attrs(props => ({ 'aria-label': props['aria-label'] || props.title }))`
  ${mixins.flexCenter};
  padding: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  min-width: 28px;
  min-height: 28px;

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background};
    color: ${({ theme }) => theme.colors.primary.text};
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const VisuallyHidden = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
`;

// Issue preview container
const IssuePreview = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[2]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  /* Readable at arm's length on a mounted tablet, and across the floor on a wall display,
     where it grows with the screen */
  font-size: ${({ theme, $isWallDisplay }) =>
    $isWallDisplay ? `clamp(${theme.typography.fontSizes.base}, 1.4vw, 2rem)` : theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  line-height: 1.4;
`;

// One clear way to report a problem, big enough to tap on a tablet at the line
// "1 temporary fix in place": small, under the issues, so the board says it without shouting
const TemporaryFixCount = styled.p`
  margin: ${({ theme }) => `${theme.spacing[3]} 0 0`};
  font-size: ${({ theme, $isWallDisplay }) =>
    $isWallDisplay ? `clamp(${theme.typography.fontSizes.sm}, 1.1vw, 1.5rem)` : theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// What the line is making, under its name
const Making = styled.p`
  margin: 0;
  padding: ${({ theme }) => `0 ${theme.spacing[3]} ${theme.spacing[2]}`};
  font-size: ${({ theme, $isWallDisplay }) => ($isWallDisplay ? theme.typography.fontSizes.base : theme.typography.fontSizes.sm)};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  overflow-wrap: anywhere;
`;

const ReportButton = styled(Button)`
  width: 100%;
  min-height: 48px;
  margin-top: ${({ theme }) => theme.spacing[3]};
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
`;

// Issue description
const IssueDescription = styled.div`
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: ${({ $isWallDisplay }) => $isWallDisplay ? 3 : 2};
  -webkit-box-orient: vertical;
  word-wrap: break-word;
  overflow-wrap: break-word;
  font-size: ${({ theme, $isWallDisplay }) => 
    $isWallDisplay ? theme.typography.fontSizes.base : 'inherit'};
  font-weight: ${({ $isWallDisplay }) => $isWallDisplay ? '500' : '500'};
  color: ${({ theme }) => theme.colors.neutral.white};
`;

// Single issue item with status-based coloring from theme
const IssueItem = styled.div`
  position: relative; /* For positioning the Q badge */
  padding: ${({ theme, $isWallDisplay }) => 
    $isWallDisplay ? theme.spacing[3] : theme.spacing[2]};
  background-color: ${({ $status, theme }) => {
    switch ($status) {
      case 'open': return theme.colors.status.error;
      case 'in_progress':
      case 'paused': return theme.colors.status.warning;
      case 'long_term_action': return theme.colors.status.info;
      case 'resolved': return theme.colors.neutral.fill.main;
      default: return theme.colors.status.error;
    }
  }};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  margin-bottom: ${({ theme, $isWallDisplay }) => 
    $isWallDisplay ? theme.spacing[3] : theme.spacing[2]};
  
  &:last-child {
    margin-bottom: 0;
  }
`;

// Timestamp with appropriate text color based on status
const IssueTimestamp = styled.div`
  font-size: ${({ theme, $isWallDisplay }) =>
    $isWallDisplay ? `clamp(${theme.typography.fontSizes.sm}, 1.1vw, 1.5rem)` : theme.typography.fontSizes.sm};
  opacity: 0.9;
  margin-top: ${({ theme }) => theme.spacing[1]};
  color: ${({ $status, theme }) => {
    switch ($status) {
      case 'in_progress':
      case 'paused': return theme.colors.neutral.black;
      default: return theme.colors.neutral.white;
    }
  }};
`;

// Additional comments with appropriate text color
const AdditionalComments = styled.div`
  margin-top: 4px;
  /* A part number or an address has no spaces to break at; without this it ran off the card */
  overflow-wrap: anywhere;
  font-size: ${({ theme, $isWallDisplay }) =>
    $isWallDisplay ? `clamp(${theme.typography.fontSizes.sm}, 1.1vw, 1.5rem)` : theme.typography.fontSizes.sm};
  opacity: 0.9;
  color: ${({ $status, theme }) => {
    switch ($status) {
      case 'in_progress':
      case 'paused': return theme.colors.neutral.black;
      default: return theme.colors.neutral.white;
    }
  }};
`;

// Quality Follow-up Indicator Badge - bright bold "Q"
const QualityFollowUpBadge = styled.div`
  position: absolute;
  top: ${({ theme }) => theme.spacing[1]};
  right: ${({ theme }) => theme.spacing[1]};
  width: ${({ $isWallDisplay }) => $isWallDisplay ? '28px' : '22px'};
  height: ${({ $isWallDisplay }) => $isWallDisplay ? '28px' : '22px'};
  background-color: #7c3aed; /* Bright purple - stands out on all status colors */
  color: ${({ theme }) => theme.colors.neutral.white};
  font-weight: 900;
  font-size: ${({ $isWallDisplay }) => $isWallDisplay ? '16px' : '13px'};
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
  z-index: 10;
  cursor: help;
  
  /* Subtle pulse animation to draw attention */
  animation: qualityPulse 2s ease-in-out infinite;
  
  @keyframes qualityPulse {
    0%, 100% { 
      transform: scale(1); 
      box-shadow: 0 2px 4px rgba(124, 58, 237, 0.4);
    }
    50% { 
      transform: scale(1.05); 
      box-shadow: 0 2px 8px rgba(124, 58, 237, 0.6);
    }
  }
`;

// Changeover item styling (neutral)
const ChangeoverItem = styled.div`
  padding: ${({ theme, $isWallDisplay }) => 
    $isWallDisplay ? theme.spacing[3] : theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.primary.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  color: ${({ theme }) => theme.colors.neutral.white};
`;

const ChangeoverDescription = styled.div`
  font-weight: 500;
  color: ${({ theme }) => theme.colors.neutral.white};
`;

function LineCardComponent({
  line,
  onClick,
  onParameterToggle,
  onDocsToggle,
  onSignalsToggle,
  user,
  displayMode = 'normal'
}) {
  const isWallDisplay = displayMode === 'wall';
  const terms = usePlantTerms();
  const { t } = useTranslation('issues');
  // The line's and problems' names in the person's language
  const localName = useLocalName();
  // What a wait is for, in the plant's words
  const waitKinds = useList('wait_kinds');
  const problemName = useProblemName();
  const name = localName(line, 'name');
  const { isModuleOn } = usePlantSettings();
  const theme = useTheme();


  const hasOpenIssues = useMemo(() => {
    if (line.openIssuesCount !== undefined) {
      return line.openIssuesCount > 0;
    }
    return line.issues?.some(issue => issue.status === 'open') || false;
  }, [line.openIssuesCount, line.issues]);

  const hasInProgressIssues = useMemo(() => {
    if (line.inProgressIssuesCount !== undefined) {
      return line.inProgressIssuesCount > 0;
    }
    return line.issues?.some(issue => 
      issue.status === 'in_progress' || issue.status === 'paused'
    ) || false;
  }, [line.inProgressIssuesCount, line.issues]);

  const hasLongTermIssues = useMemo(() => {
    if (line.longTermIssuesCount !== undefined) {
      return line.longTermIssuesCount > 0;
    }
    return line.issues?.some(issue => issue.status === 'long_term_action') || false;
  }, [line.longTermIssuesCount, line.issues]);

  // Check if line has any issues at all
  const hasAnyIssues = hasOpenIssues || hasInProgressIssues || hasLongTermIssues;

  const openIssueInfo = useMemo(() => {
    if (line.openIssues && Array.isArray(line.openIssues)) {
      return {
        issues: line.openIssues,
        count: line.openIssuesCount || line.openIssues.length
      };
    }
    
    if (!line.issues || line.issues.length === 0) {
      return { issues: [], count: 0 };
    }

    const openIssues = line.issues
      .filter(issue => issue.status === 'open')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return {
      issues: openIssues,
      count: openIssues.length
    };
  }, [line.openIssues, line.openIssuesCount, line.issues]);

  const inProgressIssueInfo = useMemo(() => {
    if (line.inProgressIssues && Array.isArray(line.inProgressIssues)) {
      return {
        issues: line.inProgressIssues,
        count: line.inProgressIssuesCount || line.inProgressIssues.length
      };
    }
    
    if (!line.issues || line.issues.length === 0) {
      return { issues: [], count: 0 };
    }

    const inProgressIssues = line.issues
      .filter(issue => issue.status === 'in_progress' || issue.status === 'paused')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return {
      issues: inProgressIssues,
      count: inProgressIssues.length
    };
  }, [line.inProgressIssues, line.inProgressIssuesCount, line.issues]);

  const longTermIssueInfo = useMemo(() => {
    if (line.longTermIssues && Array.isArray(line.longTermIssues)) {
      return {
        issues: line.longTermIssues,
        count: line.longTermIssuesCount || line.longTermIssues.length
      };
    }
    
    if (!line.issues || line.issues.length === 0) {
      return { issues: [], count: 0 };
    }

    const longTermIssues = line.issues
      .filter(issue => issue.status === 'long_term_action')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return {
      issues: longTermIssues,
      count: longTermIssues.length
    };
  }, [line.longTermIssues, line.longTermIssuesCount, line.issues]);

  // The changeover in progress on the line, and what it goes to (the board's own answer)
  // One that names no tooling (a wash-down, a coil change) is said by its kind
  const changingTo = line.activeChangeover
    ? (line.activeChangeover.toToolings || []).map(tooling => localName(tooling, 'name')).join(', ') || line.activeChangeover.toTooling
    : '';
  const changeoverSays = () => {
    if (!line.activeChangeover) return '';
    if (changingTo) return t('board.changingTo', { what: changingTo });
    return t('board.kindInProgress', { kind: line.activeChangeover.kind ? localName(line.activeChangeover.kind, 'name') : t('board.aChangeover') });
  };

  const canViewParameters = useMemo(() => 
    user && hasPermission(user, 'VIEW_PARAMETERS'),
    [user]
  );

  // A call that is not a problem says its kind: an icon and a word, never a colour
  const titleOf = (issue) => {
    if (!isOtherCall(issue)) return problemName(issue.description);
    const KindIcon = callKindIcon(issue.kind);
    return <><KindIcon size={14} aria-hidden="true" /> {localName(issue.kind, 'name') || issue.description}</>;
  };
  // Urgent, and who it asks for, said after the time
  const marksOf = issue => [
    issue.lineState && t(`board.lineState.${issue.lineState}`),
    issue.urgent && t('board.urgent'),
    issue.seenBy?.length > 0 && t('board.seenBy', { names: issue.seenBy.join(', ') }),
    (issue.asksFor?.trade || issue.asksFor?.person) && t('board.asksFor', { who: issue.asksFor.trade ? localName({ name: issue.asksFor.trade, names: issue.asksFor.tradeNames }, 'name') : issue.asksFor.person })
  ].filter(Boolean).map(mark => ` · ${mark}`).join('');

  // A tap on one of the issues opens the window at that issue, not at the report form
  const openAt = issue => (event) => {
    event.stopPropagation();
    onClick(line, issue._id || null);
  };

  return (
    // A plain section named by its line, so screen readers read the problems inside it. A tap
    // anywhere on it still opens the window; keyboards use the line's name (a button) or
    // Report a problem
    <LineCardStyled
      as="article"
      onClick={() => onClick(line)}
      $hasAnyIssues={hasAnyIssues}
      $priorityLevel={line.priorityLevel}
      aria-labelledby={`line-${line._id}-name`}
      data-testid="line-card"
      data-tour="board-card"
    >
      <LineCardContent>
        <LineName $isWallDisplay={isWallDisplay} id={`line-${line._id}-name`}>
          <OpenButton
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClick(line);
            }}
            aria-label={t('board.viewDetails', { line: terms.lower.line, name })}
          >
            {name}
          </OpenButton>
        </LineName>
        
        {/* Hide action buttons in wall display mode */}
        {!isWallDisplay && (
          <CardActionButtons>
            {onDocsToggle && isModuleOn('documents') && (
              <CardIconButton
                $variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onDocsToggle?.(line);
                }}
                title={t('board.lineDocs', { line: terms.line })}
              >
                <BookOpen size={14} />
              </CardIconButton>
            )}
            {onSignalsToggle && isModuleOn('plc') && (
              <CardIconButton
                $variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onSignalsToggle?.(line);
                }}
                title={t('board.plcSignals')}
              >
                <Radio size={14} />
              </CardIconButton>
            )}
            {canViewParameters && isModuleOn('parameters') && (
              <CardIconButton
                $variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onParameterToggle?.(line._id);
                }}
                title={t('board.lineParameters', { line: terms.line })}
              >
                <Sliders size={14} />
              </CardIconButton>
            )}
          </CardActionButtons>
        )}
      </LineCardContent>

      {/* What the line is making (its run), where the plant has said */}
      {line.run && (
        <Making $isWallDisplay={isWallDisplay} data-testid="line-making">
          {t(line.run.trial ? 'board.makingTrial' : 'board.making', { what: runSays(line.run, localName) })}
        </Making>
      )}

      {/* Changeover Preview */}
      {line.activeChangeover && (
        <IssuePreview $isWallDisplay={isWallDisplay}>
          <ChangeoverItem $isWallDisplay={isWallDisplay}>
            <ChangeoverDescription $isWallDisplay={isWallDisplay} data-testid="line-changeover">
              {changeoverSays()}
            </ChangeoverDescription>
          </ChangeoverItem>
        </IssuePreview>
      )}

      {/* Open Issues Preview - Red */}
      {openIssueInfo.issues.length > 0 && (
        <IssuePreview $isWallDisplay={isWallDisplay}>
          {openIssueInfo.issues.map((issue, index) => (
            <IssueItem key={issue._id || index} $isWallDisplay={isWallDisplay} $status="open" {...pressable(openAt(issue))}>
              {/* Quality Follow-up Badge */}
              {needsQualityFollowUp(issue) && (
                <QualityFollowUpBadge 
                  $isWallDisplay={isWallDisplay}
                  title={t('board.qualityFollowUp')}
                >
                  <span aria-hidden="true">{t('board.qualityBadge')}</span>
                  <VisuallyHidden>{t('board.qualityFollowUp')}</VisuallyHidden>
                </QualityFollowUpBadge>
              )}
              <IssueDescription $isWallDisplay={isWallDisplay}>
                {titleOf(issue)}
              </IssueDescription>
              {issue.additionalComments && (
                <AdditionalComments $isWallDisplay={isWallDisplay} $status="open">
                  {issue.additionalComments}
                </AdditionalComments>
              )}
              <IssueTimestamp $isWallDisplay={isWallDisplay} $status="open">
                {t('board.reported', { time: timeAgo(issue.createdAt) })}
                {marksOf(issue)}
              </IssueTimestamp>
            </IssueItem>
          ))}
        </IssuePreview>
      )}

      {/* In Progress Issues Preview - Amber */}
      {inProgressIssueInfo.issues.length > 0 && (
        <IssuePreview $isWallDisplay={isWallDisplay}>
          {inProgressIssueInfo.issues.map((issue, index) => (
            <IssueItem key={issue._id || `in-progress-${index}`} $isWallDisplay={isWallDisplay} $status="in_progress" {...pressable(openAt(issue))}>
              {/* Quality Follow-up Badge */}
              {needsQualityFollowUp(issue) && (
                <QualityFollowUpBadge 
                  $isWallDisplay={isWallDisplay}
                  title={t('board.qualityFollowUp')}
                >
                  <span aria-hidden="true">{t('board.qualityBadge')}</span>
                  <VisuallyHidden>{t('board.qualityFollowUp')}</VisuallyHidden>
                </QualityFollowUpBadge>
              )}
              <IssueDescription $isWallDisplay={isWallDisplay} style={{ color: theme.colors.neutral.black }}>
                {titleOf(issue)}
              </IssueDescription>
              {issue.additionalComments && (
                <AdditionalComments $isWallDisplay={isWallDisplay} $status="in_progress">
                  {issue.additionalComments}
                </AdditionalComments>
              )}
              <IssueTimestamp $isWallDisplay={isWallDisplay} $status="in_progress">
                {t('board.started', { time: timeAgo(issue.inProgressAt || issue.createdAt) })}
                {/* Still amber: someone is on it, and work has stopped until something comes */}
                {issue.waitingForParts && ` · ${t('board.waitingFor', { kind: waitKinds.nameOf(issue.waitKind || 'parts') })}`}
                {issue.waitingForParts && issue.waitExpectedAt ? ` (${t(new Date(issue.waitExpectedAt) < new Date() ? 'board.waitLate' : 'board.waitDue', { time: formatDate(issue.waitExpectedAt, 'time') })})` : ''}
                {marksOf(issue)}
              </IssueTimestamp>
            </IssueItem>
          ))}
        </IssuePreview>
      )}

      {/* Long Term Action Issues Preview - Blue */}
      {longTermIssueInfo.issues.length > 0 && (
        <IssuePreview $isWallDisplay={isWallDisplay}>
          {longTermIssueInfo.issues.map((issue, index) => (
            <IssueItem key={issue._id || `long-term-${index}`} $isWallDisplay={isWallDisplay} $status="long_term_action" {...pressable(openAt(issue))}>
              {/* Quality Follow-up Badge */}
              {needsQualityFollowUp(issue) && (
                <QualityFollowUpBadge 
                  $isWallDisplay={isWallDisplay}
                  title={t('board.qualityFollowUp')}
                >
                  <span aria-hidden="true">{t('board.qualityBadge')}</span>
                  <VisuallyHidden>{t('board.qualityFollowUp')}</VisuallyHidden>
                </QualityFollowUpBadge>
              )}
              <IssueDescription $isWallDisplay={isWallDisplay}>
                {problemName(issue.description)}
              </IssueDescription>
              {issue.deferral?.action?.what && (
                <AdditionalComments $isWallDisplay={isWallDisplay} $status="long_term_action">
                  {issue.deferral.action.what}
                </AdditionalComments>
              )}
              <IssueTimestamp $isWallDisplay={isWallDisplay} $status="long_term_action">
                {t('board.deferred', { time: timeAgo(issue.deferral?.deferredAt || issue.createdAt) })}
                {issue.deferral?.action?.due?.date && t('board.target', { date: formatDay(issue.deferral.action.due.date) })}
              </IssueTimestamp>
            </IssueItem>
          ))}
        </IssuePreview>
      )}

      {line.temporaryFixCount > 0 && (
        <TemporaryFixCount $isWallDisplay={isWallDisplay}>
          {t('board.temporaryFixes', { count: line.temporaryFixCount })}
        </TemporaryFixCount>
      )}

      {/* Product from this line on hold, until it is dispositioned: what, and since when */}
      {(line.holdsOpen || []).map((hold, index) => (
        <TemporaryFixCount key={index} $isWallDisplay={isWallDisplay} data-hold-open>
          {t(hold.since ? 'board.onHoldSince' : 'board.onHold', { what: hold.what, since: hold.since })}
        </TemporaryFixCount>
      ))}

      {!isWallDisplay && (
        <ReportButton
          $variant="primary"
          onClick={(e) => {
            e.stopPropagation();
            onClick(line);
          }}
          aria-label={t('board.reportProblemOn', { name })}
          data-tour="report"
        >
          <Plus size={18} /> {t('board.reportProblem')}
        </ReportButton>
      )}
    </LineCardStyled>
  );
}

LineCardComponent.propTypes = {
  line: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    priorityLevel: PropTypes.oneOf(['critical', 'high', 'medium', 'normal']),
    priorityScore: PropTypes.number,
    priorityData: PropTypes.object,
    // Dashboard format fields
    openIssuesCount: PropTypes.number,
    inProgressIssuesCount: PropTypes.number,
    longTermIssuesCount: PropTypes.number,
    temporaryFixCount: PropTypes.number,
    // Holds open on the line: [{ what, since }]
    holdsOpen: PropTypes.arrayOf(PropTypes.shape({ what: PropTypes.string, since: PropTypes.string })),
    // What it is making: its open run ({ products: [{ name }], number }), or null
    run: PropTypes.object,
    // A changeover under way: to which toolings, and its kind
    activeChangeover: PropTypes.shape({
      toToolings: PropTypes.arrayOf(PropTypes.object),
      toTooling: PropTypes.string,
      kind: PropTypes.object
    }),
    openIssues: PropTypes.arrayOf(PropTypes.shape({
      _id: PropTypes.string,
      description: PropTypes.string,
      additionalComments: PropTypes.string,
      createdAt: PropTypes.string,
      status: PropTypes.string,
      createdBy: PropTypes.object,
      qualityHold: PropTypes.shape({
        isQualityRelated: PropTypes.bool,
        holdInfoCompleted: PropTypes.bool
      })
    })),
    inProgressIssues: PropTypes.arrayOf(PropTypes.shape({
      _id: PropTypes.string,
      description: PropTypes.string,
      additionalComments: PropTypes.string,
      createdAt: PropTypes.string,
      inProgressAt: PropTypes.string,
      status: PropTypes.string,
      createdBy: PropTypes.object,
      qualityHold: PropTypes.shape({
        isQualityRelated: PropTypes.bool,
        holdInfoCompleted: PropTypes.bool
      })
    })),
    longTermIssues: PropTypes.arrayOf(PropTypes.shape({
      _id: PropTypes.string,
      description: PropTypes.string,
      deferral: PropTypes.shape({
        // The action it was set aside with: { what, due: { date }, owner }
        action: PropTypes.object,
        deferredAt: PropTypes.string
      }),
      createdAt: PropTypes.string,
      status: PropTypes.string,
      qualityHold: PropTypes.shape({
        isQualityRelated: PropTypes.bool,
        holdInfoCompleted: PropTypes.bool
      })
    })),
    // OLD: For backward compatibility
    issues: PropTypes.array,
    parameterCount: PropTypes.number
  }).isRequired,
  onClick: PropTypes.func.isRequired,
  onParameterToggle: PropTypes.func,
  onDocsToggle: PropTypes.func,
  onSignalsToggle: PropTypes.func,
  user: PropTypes.shape({
    id: PropTypes.string,
    permissions: PropTypes.array
  }),
  displayMode: PropTypes.oneOf(['normal', 'wall'])
};

export default React.memo(LineCardComponent);
