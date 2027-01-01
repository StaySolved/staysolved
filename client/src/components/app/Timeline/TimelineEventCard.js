// client/src/components/app/Timeline/TimelineEventCard.js

import React from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle, CheckCircle, PauseCircle, RotateCcw, MessageSquare,
  UserPlus, UserMinus, Eye, XCircle, Calendar, Play, Wrench,
  SlidersHorizontal, Shield, Activity, StickyNote, ShoppingCart
} from 'lucide-react';
import { usePlantTerms, useProblemName, useLanguage } from '../../../hooks';
import { Badge, MetaBadge } from '../common';
import { formatDate, formatDay } from '../../../i18n/format';
import { localLabel, fixInLanguage } from '../../../i18n/names';
import { workNoteText } from '../../../i18n/systemNotes';

// Event type configuration: icon and severity key (labels: reports.json timeline.types)
const EVENT_CONFIG = {
  issue_created:          { Icon: AlertCircle,       severity: 'error' },
  issue_resolved:         { Icon: CheckCircle,       severity: 'success' },
  issue_deferred:         { Icon: PauseCircle,       severity: 'warning' },
  issue_resumed:          { Icon: Play,              severity: 'info' },
  issue_recurrence:       { Icon: RotateCcw,         severity: 'error' },
  work_note:              { Icon: MessageSquare,      severity: 'info' },
  status_change:          { Icon: Activity,          severity: 'info' },
  worker_joined:          { Icon: UserPlus,          severity: 'success' },
  worker_detached:        { Icon: UserMinus,         severity: 'warning' },
  monitoring_started:     { Icon: Eye,               severity: 'info' },
  monitoring_confirmed:   { Icon: CheckCircle,       severity: 'success' },
  monitoring_ineffective: { Icon: XCircle,           severity: 'error' },
  changeover_scheduled:   { Icon: Calendar,          severity: 'warning' },
  changeover_started:     { Icon: Play,              severity: 'info' },
  changeover_completed:   { Icon: Wrench,            severity: 'success' },
  changeover_abandoned:   { Icon: Wrench,            severity: 'warning' },
  parameter_changed:      { Icon: SlidersHorizontal, severity: 'info' },
  quality_hold:           { Icon: Shield,            severity: 'error' },
  thing_note:             { Icon: StickyNote,        severity: 'info' },
  purchase_received:      { Icon: ShoppingCart,      severity: 'info' }
};

function TimelineEventCard({ event, onOpen = null }) {
  const { t } = useTranslation('reports');
  const terms = usePlantTerms();
  const problemName = useProblemName();
  const { language } = useLanguage();
  const theme = useTheme();

  // A reported issue that has since been fixed reads as resolved
  const fix = event.eventType === 'issue_created' ? event.metadata?.fix : null;
  const typeKey = fix ? 'resolved' : (EVENT_CONFIG[event.eventType] ? event.eventType : 'work_note');
  const config = { ...EVENT_CONFIG[fix ? 'issue_resolved' : typeKey] || EVENT_CONFIG.work_note, label: t(`timeline.types.${typeKey}`) };
  // The title and text in the person's language: titles come with a key; issues name their problem; automatic notes are English text
  // (a line, and the thing a note is on, in the person's language)
  const values = {
    ...event.titleValues,
    ...(event.titleValues?.line && { line: localLabel(event.titleValues.line, event.titleValues.lineNames, language) }),
    ...(event.titleValues?.thing && { thing: localLabel(event.titleValues.thing, event.titleValues.thingNames, language) })
  };
  const title = event.titleKey ? t(`timeline.titles.${event.titleKey}`, { ...values, defaultValue: event.title }) : event.title;
  const fixNames = fixInLanguage(fix || event.metadata?.fix, language);
  const description = event.category === 'issue' && event.eventType !== 'issue_deferred'
    ? problemName(event.description)
    : workNoteText({ isSystemGenerated: event.metadata?.isSystemGenerated, messageKey: event.metadata?.messageKey, params: event.metadata?.params, text: event.description });
  const actorName = event.actor && !event.actor._id && event.actor.name === 'System' ? t('timeline.system') : event.actor?.name;
  const { Icon } = config;
  const severityKey = fix ? 'success' : (event.severity || config.severity || 'info');
  const accentColor = theme.colors.status[severityKey] || theme.colors.status.info;
  const timeStr = formatDate(event.timestamp, 'time');

  // Issue entries open the issue's details
  const opens = Boolean(onOpen && event.category === 'issue');
  const open = () => onOpen(event);
  const clickProps = opens ? {
    role: 'button',
    tabIndex: 0,
    $clickable: true,
    'aria-label': t('timeline.openDetails', { title, description: description || '' }),
    onClick: open,
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }
  } : {};

  return (
    <CardContainer $accentColor={accentColor} data-tour-card="" data-tour-find={`${event.title || ''} ${event.description || ''}`} {...clickProps}>
      <IconContainer $color={accentColor}>
        <Icon size={16} />
      </IconContainer>
      <ContentArea>
        <HeaderRow>
          <TitleRow>
            <EventTitle>{title}</EventTitle>
            <Badge $color={accentColor}>{config.label}</Badge>
          </TitleRow>
          <TimeStamp>{timeStr}</TimeStamp>
        </HeaderRow>

        {description && (
          <Description>{description}</Description>
        )}

        {actorName && (
          <ActorName>{actorName}</ActorName>
        )}

        {/* A change to the line's settings: what kind, and why */}
        {event.eventType === 'parameter_changed' && event.metadata && (
          <MetaRow>
            {/* The standard changed, changed at the line, set back, made the standard, copied in */}
            {event.metadata.what && <MetaBadge>{t(`timeline.settingWhat.${event.metadata.what}`, { line: terms.lower.line })}</MetaBadge>}
            {event.metadata.reason && <MetaBadge>{t('timeline.settingWhy', { reason: event.metadata.reason })}</MetaBadge>}
          </MetaRow>
        )}

        {/* How a reported issue was fixed */}
        {fix && (
          <MetaRow>
            {fix.fixedBy?.length > 0 && <MetaBadge>{t('timeline.fixedBy', { names: fix.fixedBy.join(', ') })}</MetaBadge>}
            {fix.rootCause && <MetaBadge>{t('timeline.rootCause', { cause: fixNames.rootCause })}</MetaBadge>}
            {fix.actions?.length > 0 && <MetaBadge>{t('timeline.actions', { actions: fixNames.actions.join(', ') })}</MetaBadge>}
          </MetaRow>
        )}

        {/* Resolution metadata */}
        {event.eventType === 'issue_resolved' && event.metadata?.rootCause && (
          <MetaRow>
            <MetaBadge>{t('timeline.rootCause', { cause: fixNames?.rootCause || event.metadata.rootCause })}</MetaBadge>
            {event.metadata.actionsTaken?.length > 0 && (
              <MetaBadge>{t('timeline.actions', { actions: (fixNames?.actions || event.metadata.actionsTaken).join(', ') })}</MetaBadge>
            )}
          </MetaRow>
        )}

        {/* Quality hold metadata */}
        {event.eventType === 'quality_hold' && event.metadata && (
          <MetaRow>
            {event.metadata.holdTagNumber && <MetaBadge>{t('timeline.tag', { tag: event.metadata.holdTagNumber })}</MetaBadge>}
            {event.metadata.affectedProductNames?.length > 0 && (
              <MetaBadge>{terms.products}: {event.metadata.affectedProductNames.join(', ')}</MetaBadge>
            )}
            {event.metadata.dispositionStatus && <MetaBadge>{t('timeline.disposition', { status: t(`timeline.dispositions.${event.metadata.dispositionStatus}`, { defaultValue: event.metadata.dispositionStatus }) })}</MetaBadge>}
          </MetaRow>
        )}

        {/* Deferral metadata */}
        {event.eventType === 'issue_deferred' && event.metadata?.targetDate && (
          <MetaRow>
            <MetaBadge>{t('timeline.target', { date: formatDay(event.metadata.targetDate) })}</MetaBadge>
          </MetaRow>
        )}

        {/* Work note photo indicator */}
        {event.metadata?.hasPhoto && (
          <MetaRow>
            <MetaBadge>{t('timeline.photoAttached')}</MetaBadge>
          </MetaRow>
        )}
      </ContentArea>
    </CardContainer>
  );
}

TimelineEventCard.propTypes = {
  event: PropTypes.shape({
    _id: PropTypes.string,
    eventType: PropTypes.string,
    category: PropTypes.string,
    title: PropTypes.string,
    description: PropTypes.string,
    metadata: PropTypes.object,
    // A title in the person's language: its key and what it names
    titleKey: PropTypes.string,
    titleValues: PropTypes.shape({
      line: PropTypes.string,
      lineNames: PropTypes.objectOf(PropTypes.string),
      thing: PropTypes.string,
      thingNames: PropTypes.objectOf(PropTypes.string)
    }),
    actor: PropTypes.shape({ _id: PropTypes.string, name: PropTypes.string }),
    severity: PropTypes.string,
    timestamp: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)])
  }).isRequired,
  // Issue entries call it with the event to show the issue's details
  onOpen: PropTypes.func
};

export default TimelineEventCard;

// ==================== STYLED COMPONENTS ====================

const CardContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
  border-left: 4px solid ${({ $accentColor }) => $accentColor};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-right: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  transition: box-shadow ${({ theme }) => theme.transitions.fast};
  cursor: ${({ $clickable }) => ($clickable ? 'pointer' : 'default')};

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.secondary.main};
    outline-offset: 2px;
  }

  &:hover {
    box-shadow: ${({ theme }) => theme.shadows.sm};
  }

  & + & {
    margin-top: ${({ theme }) => theme.spacing[2]};
  }
`;

const IconContainer = styled.div`
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: ${({ $color }) => `${$color}15`};
  color: ${({ $color }) => $color};
  display: flex;
  align-items: center;
  justify-content: center;
`;

const ContentArea = styled.div`
  flex: 1;
  min-width: 0;
`;

const HeaderRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const TitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
  min-width: 0;
`;

const EventTitle = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const TimeStamp = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  white-space: nowrap;
  flex-shrink: 0;
`;

const Description = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin: 0 0 ${({ theme }) => theme.spacing[1]} 0;
  line-height: ${({ theme }) => theme.typography.lineHeights.normal};
  word-break: break-word;
`;

const ActorName = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const MetaRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

