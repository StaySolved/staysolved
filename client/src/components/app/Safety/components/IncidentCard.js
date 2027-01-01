// components/Safety/components/IncidentCard.js - Updated with timezone utilities

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { STATUS_OPTIONS } from '../../../app/config/safetyConstants';
import { useIncidentTypes } from '../../../../hooks/useIncidentTypes';
import { mixins } from '../../../../styles/app/theme';
import { formatDate } from '../../../../i18n/format';
import { pressable } from '../../../../utils/pressable';

// Styled Components
const CardContainer = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding: ${({ theme }) => theme.spacing[4]};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    box-shadow: ${({ theme }) => theme.shadows.md};
    transform: translateY(-1px);
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

const CardHeader = styled.div`
  ${mixins.flexBetween};
  align-items: flex-start;
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const ContentSection = styled.div`
  flex: 1;
`;

const BadgesRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
`;

const TypeBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  border: 1px solid;
  
  background-color: ${({ $type, theme }) => {
    switch ($type) {
      case 'injury': return `${theme.colors.status.error}10`;
      case 'property_damage': return '#F59E0B10';
      case 'environmental': return `${theme.colors.status.success}10`;
      case 'near_miss': return `${theme.colors.status.warning}10`;
      case 'security': return '#6366F110';
      case 'fire': return '#EC489910';
      default: return `${theme.colors.neutral.text.disabled}10`;
    }
  }};
  
  color: ${({ $type, theme }) => {
    switch ($type) {
      case 'injury': return theme.colors.status.error;
      case 'property_damage': return '#F59E0B';
      case 'environmental': return theme.colors.status.success;
      case 'near_miss': return theme.colors.status.warning;
      case 'security': return '#6366F1';
      case 'fire': return '#EC4899';
      default: return theme.colors.neutral.text.secondary;
    }
  }};
  
  border-color: ${({ $type, theme }) => {
    switch ($type) {
      case 'injury': return `${theme.colors.status.error}20`;
      case 'property_damage': return '#F59E0B20';
      case 'environmental': return `${theme.colors.status.success}20`;
      case 'near_miss': return `${theme.colors.status.warning}20`;
      case 'security': return '#6366F120';
      case 'fire': return '#EC489920';
      default: return `${theme.colors.neutral.text.disabled}20`;
    }
  }};
`;

const StatusBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  border: 1px solid;
  
  background-color: ${({ $status, theme }) => {
    switch ($status) {
      case 'reported': return `${theme.colors.primary.main}10`;
      case 'under_investigation': return '#8B5CF610';
      case 'action_required': return `${theme.colors.status.warning}10`;
      case 'monitored': return `${theme.colors.status.info}10`;
      case 'closed': return `${theme.colors.status.success}10`;
      default: return `${theme.colors.neutral.text.disabled}10`;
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
  
  border-color: ${({ $status, theme }) => {
    switch ($status) {
      case 'reported': return `${theme.colors.primary.main}20`;
      case 'under_investigation': return '#8B5CF620';
      case 'action_required': return `${theme.colors.status.warning}20`;
      case 'monitored': return `${theme.colors.status.info}20`;
      case 'closed': return `${theme.colors.status.success}20`;
      default: return `${theme.colors.neutral.text.disabled}20`;
    }
  }};
`;

const IncidentTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[1]} 0;
`;

const Description = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  line-height: ${({ theme }) => theme.typography.lineHeights.normal};
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;

const EscalationIcon = styled.div`
  margin-left: ${({ theme }) => theme.spacing[4]};
  flex-shrink: 0;
  color: ${({ theme }) => theme.colors.status.warning};
`;

const MetadataGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[4]};
  margin-top: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: repeat(3, 1fr);
  }
`;

const MetadataItem = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const MetadataLabel = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const MetadataValue = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const MetadataSubtext = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
`;

const ProgressSection = styled.div`
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

const ProgressHeader = styled.div`
  ${mixins.flexBetween};
  align-items: center;
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const ProgressLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ProgressCount = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const ProgressBar = styled.div`
  width: 100%;
  background-color: ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  height: 8px;
  overflow: hidden;
`;

const ProgressFill = styled.div`
  height: 100%;
  background-color: ${({ theme }) => theme.colors.primary.main};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  transition: width ${({ theme }) => theme.transitions.base};
  width: ${({ $percentage }) => `${$percentage}%`};
`;

const AdditionalMetadata = styled.div`
  margin-top: ${({ theme }) => theme.spacing[3]};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  flex-wrap: wrap;
`;

export function IncidentCard({ incident, onClick }) {
  const { t } = useTranslation('safety');
  // The plant's kinds of incident, by name
  const kinds = useIncidentTypes();
  const getIncidentTypeLabel = (type) => {
    return kinds.nameOf(type);
  };
  
  const getStatusLabel = (status) => {
    return STATUS_OPTIONS[status]?.label || status.replace(/_/g, ' ').toUpperCase();
  };
  
  // Calculate progress for corrective actions
  const getActionProgress = () => {
    if (!incident.correctiveActions?.length) return null;
    
    // (each is an action hung on the incident: done, or done and checked)
    const completed = incident.correctiveActions.filter(entry => entry.action?.state === 'done').length;
    const total = incident.correctiveActions.length;
    const percentage = (completed / total) * 100;
    
    return { completed, total, percentage };
  };
  
  const actionProgress = getActionProgress();

  return (
    <CardContainer {...pressable(onClick)}>
      <CardHeader>
        <ContentSection>
          {/* Badges Row */}
          <BadgesRow>
            {/* Incident Types */}
            {incident.incidentTypes?.map((type, index) => (
              <TypeBadge key={index} $type={type}>
                {getIncidentTypeLabel(type)}
              </TypeBadge>
            ))}
            
            {/* Status */}
            <StatusBadge $status={incident.status}>
              {getStatusLabel(incident.status)}
            </StatusBadge>
          </BadgesRow>
          
          {/* Incident Number & Title */}
          <IncidentTitle>
            {t('incidentCard.number', { number: incident.incidentNumber || t('incidentCard.pending') })}
          </IncidentTitle>
          
          {/* Description */}
          <Description>
            {incident.description}
          </Description>
        </ContentSection>
        
        {/* Escalation Warning */}
        {incident.requiresEscalation && (
          <EscalationIcon title={t('incidentCard.requiresEscalation')}>
            <AlertTriangle size={20} />
          </EscalationIcon>
        )}
      </CardHeader>

      {/* Metadata Grid */}
      <MetadataGrid>
        <MetadataItem>
          <MetadataLabel>{t('incidentCard.location')}</MetadataLabel>
          <MetadataValue>{incident.areaDescription}</MetadataValue>
          {incident.location && (
            <MetadataSubtext>{incident.location}</MetadataSubtext>
          )}
        </MetadataItem>
        
        <MetadataItem>
          <MetadataLabel>{t('incidentCard.reportedBy')}</MetadataLabel>
          <MetadataValue>
            {incident.reporterName || t('incidentCard.anonymous')}
          </MetadataValue>
        </MetadataItem>
        
        <MetadataItem>
          <MetadataLabel>{t('incidentCard.date')}</MetadataLabel>
          <MetadataValue>
            {formatDate(incident.dateOccurred, 'date')}
          </MetadataValue>
          {incident.timeOccurred && (
            <MetadataSubtext>{t('incidentCard.at', { timeOccurred: incident.timeOccurred })}</MetadataSubtext>
          )}
        </MetadataItem>
      </MetadataGrid>

      {/* Corrective Actions Progress */}
      {actionProgress && (
        <ProgressSection>
          <ProgressHeader>
            <ProgressLabel>
              {t('incidentCard.correctiveActionsProgress')}
            </ProgressLabel>
            <ProgressCount>
              {t('incidentCard.completed', { completed: actionProgress.completed, total: actionProgress.total })}
            </ProgressCount>
          </ProgressHeader>
          <ProgressBar>
            <ProgressFill $percentage={actionProgress.percentage} />
          </ProgressBar>
        </ProgressSection>
      )}

      {/* Additional Metadata */}
      <AdditionalMetadata>
        <span>{t('incidentCard.created', { inEST: formatDate(incident.createdAt, 'dateTime') })}</span>
        {incident.daysOpen !== undefined && incident.status !== 'closed' && (
          <span>{t('incidentCard.openForDays', { daysOpen: incident.daysOpen })}</span>
        )}
        {incident.closedDate && (
          <span>{t('incidentCard.closed', { date: formatDate(incident.closedDate, 'date') })}</span>
        )}
      </AdditionalMetadata>
    </CardContainer>
  );
}

IncidentCard.propTypes = {
  // The incident as the list sends it
  incident: PropTypes.object.isRequired,
  onClick: PropTypes.func.isRequired
};
