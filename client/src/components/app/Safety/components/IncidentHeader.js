// components/Safety/components/IncidentHeader.js - ALIGNED WITH DASHBOARD STANDARDS

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Calendar, MapPin, User } from 'lucide-react';
import { STATUS_OPTIONS } from '../../../app/config/safetyConstants';
import { useIncidentTypes } from '../../../../hooks/useIncidentTypes';
import { StatusIndicator } from '../../styles/safetyStyles';
import { formatDate as formatPlantDate } from '../../../../i18n/format';

// Styled Components following Dashboard pattern
const HeaderCard = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  padding: ${({ theme }) => theme.spacing[6]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-bottom: ${({ theme }) => theme.spacing[6]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[4]};
  }
`;

const HeaderContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
`;

const HeaderContent = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[3]};
  flex: 1;
`;

const ContentSection = styled.div`
  flex: 1;
`;

const BadgesRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const TypeBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const TypeIcon = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const IncidentTitle = styled.h2`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[1]} 0;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  }
`;

const MetadataContainer = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

const MetadataItem = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const EscalationBadge = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.status.warning}20;
  border: 1px solid ${({ theme }) => theme.colors.status.warning}40;
  color: ${({ theme }) => theme.colors.status.warning};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  flex-shrink: 0;

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    align-self: flex-start;
  }
`;

export function IncidentHeader({ incident, showEscalation }) {
  const { t } = useTranslation('safety');
  // The plant's kinds of incident: names, and the icon of what each counts as
  const kinds = useIncidentTypes();
  const formatDate = dateString => formatPlantDate(dateString, 'longDate');


  const getIncidentTypeLabel = (type) => {
    return kinds.nameOf(type);
  };

  return (
    <HeaderCard>
      <HeaderContainer>
        <HeaderContent>
          <ContentSection>
            {/* Badges */}
            <BadgesRow>
              {incident.incidentTypes?.map((type, index) => (
                <TypeBadge key={index}>
                  <TypeIcon>{React.createElement(kinds.iconOf(type), { size: 18, 'aria-hidden': true })}</TypeIcon>
                  <span>{getIncidentTypeLabel(type)}</span>
                </TypeBadge>
              ))}
              
              <StatusIndicator $status={incident.status}>
                {STATUS_OPTIONS[incident.status]?.label || incident.status}
              </StatusIndicator>
            </BadgesRow>
            
            {/* Title */}
            <IncidentTitle>
              {t('incidentHeader.title', { types: incident.incidentTypes?.map(type => getIncidentTypeLabel(type)).join(', ') })}
            </IncidentTitle>
            
            {/* Metadata */}
            <MetadataContainer>
              <MetadataItem>
                <Calendar size={16} />
                {t('incidentHeader.dateAt', { date: formatDate(incident.dateOccurred), time: incident.timeOccurred || t('incidentHeader.unknownTime') })}
              </MetadataItem>
              <MetadataItem>
                <MapPin size={16} />
                {incident.areaDescription}
              </MetadataItem>
              <MetadataItem>
                <User size={16} />
                {incident.reporterName}
              </MetadataItem>
            </MetadataContainer>
          </ContentSection>
        </HeaderContent>
        
        {/* Escalation Warning */}
        {showEscalation && (
          <EscalationBadge>
            <AlertTriangle size={16} />
            <span>{t('incidentHeader.requiresEscalation')}</span>
          </EscalationBadge>
        )}
      </HeaderContainer>
    </HeaderCard>
  );
}

IncidentHeader.propTypes = {
  incident: PropTypes.object.isRequired,
  showEscalation: PropTypes.bool
};
