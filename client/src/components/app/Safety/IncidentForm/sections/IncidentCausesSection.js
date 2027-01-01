// components/Safety/IncidentForm/sections/IncidentCausesSection.js

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Shield } from 'lucide-react';
import {
  Card,
  CardContent,
  ErrorMessage
} from '../../../common';
import { EXPOSURE_TYPES } from '../../../../app/config/safetyConstants';

// Styled components
const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const SectionIcon = styled(AlertTriangle)`
  width: 20px;
  height: 20px;
  color: ${({ theme }) => theme.colors.secondary.main};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 24px;
    height: 24px;
  }
`;

const SectionTitle = styled.h2`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  }
`;

const SubSection = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[6]};
  
  &:last-child {
    margin-bottom: 0;
  }
`;

const SubSectionTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const RequiredIndicator = styled.span`
  color: ${({ theme }) => theme.colors.status.error};
`;

const CheckboxGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: 1fr;
  }
`;

const CheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  cursor: pointer;
  padding: ${({ theme }) => theme.spacing[2]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: background-color ${({ theme }) => theme.transitions.base};
  
  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

const HelperText = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  font-weight: ${({ theme }) => theme.typography.fontWeights.normal};
`;

export function IncidentCausesSection({ 
  causes, 
  exposures, 
  relevantCauses,
  onToggleCause, 
  onToggleExposure, 
  errors, 
  disabled,
  showExposures = true 
}) {
  const { t } = useTranslation('safety');
  
  return (
    <Card>
      <CardContent>
        <SectionHeader>
          <SectionIcon />
          <SectionTitle>{t('incidentCausesSection.incidentAnalysis')}</SectionTitle>
        </SectionHeader>
      
        {/* Incident Causes */}
        <SubSection>
          <SubSectionTitle>
            {t('incidentCausesSection.whatCausedOrContributedTo')}<RequiredIndicator>*</RequiredIndicator>
          </SubSectionTitle>
          <CheckboxGrid>
            {relevantCauses.map(cause => (
              <CheckboxLabel key={cause.value}>
                <input
                  type="checkbox"
                  checked={causes.includes(cause.value)}
                  onChange={() => onToggleCause(cause.value)}
                  disabled={disabled}
                />
                <span>{cause.label}</span>
              </CheckboxLabel>
            ))}
          </CheckboxGrid>
          {errors['incidentCauses.causes'] && (
            <ErrorMessage>{errors['incidentCauses.causes']}</ErrorMessage>
          )}
        </SubSection>
      
        {/* Exposures */}
        {showExposures && (
          <SubSection>
            <SubSectionTitle>
              <Shield size={16} />
              {t('incidentCausesSection.wereThereAnyExposures')}
              <HelperText>{t('incidentCausesSection.checkAllThatApply')}</HelperText>
            </SubSectionTitle>
            <CheckboxGrid>
              {EXPOSURE_TYPES.map(exposure => (
                <CheckboxLabel key={exposure.value}>
                  <input
                    type="checkbox"
                    checked={exposures.includes(exposure.value)}
                    onChange={() => onToggleExposure(exposure.value)}
                    disabled={disabled}
                  />
                  <span>{exposure.label}</span>
                </CheckboxLabel>
              ))}
            </CheckboxGrid>
          </SubSection>
        )}
      </CardContent>
    </Card>
  );
}

IncidentCausesSection.propTypes = {
  causes: PropTypes.arrayOf(PropTypes.string).isRequired,
  exposures: PropTypes.arrayOf(PropTypes.string).isRequired,
  // The causes offered for the picked kinds: { value, label }
  relevantCauses: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string, label: PropTypes.string })).isRequired,
  onToggleCause: PropTypes.func.isRequired,
  onToggleExposure: PropTypes.func.isRequired,
  // Messages by field (nested: errors.incidentCauses.causes)
  errors: PropTypes.object.isRequired,
  disabled: PropTypes.bool,
  showExposures: PropTypes.bool
};
