// components/Safety/IncidentForm/sections/ReporterSection.js

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { User, Users, UserCheck, Info } from 'lucide-react';
import { mixins } from '../../../../../styles/app/theme';
import {
  Card,
  CardContent,
  InputLabel,
  Input,
  Select,
  ErrorMessage,
  LabelledGroup
} from '../../../common';
import { REPORTER_RELATIONSHIPS } from '../../../../app/config/safetyConstants';

// Using common Card component instead of custom SectionContainer

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
`;

const SectionIcon = styled(UserCheck)`
  width: 20px;
  height: 20px;
  color: ${({ theme }) => theme.colors.primary.text};
  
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

const RequiredBadge = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.status.error};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  text-transform: uppercase;
  background-color: ${({ theme }) => theme.colors.status.error}10;
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  border: 1px solid ${({ theme }) => theme.colors.status.error}30;
`;

// Mobile-first grid layout
const FormGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[3]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: repeat(2, 1fr);
    gap: ${({ theme }) => theme.spacing[4]};
  }
`;

const FieldContainer = styled(LabelledGroup)`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[1]};
`;

const FieldLabel = styled(InputLabel)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

const RequiredIndicator = styled.span`
  color: ${({ theme }) => theme.colors.status.error};
`;

const FieldIcon = styled.div`
  width: 16px;
  height: 16px;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

// Using common Input component

// Using common Select and ErrorMessage components

const InfoAlert = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[4]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.status.info}10;
  border: 1px solid ${({ theme }) => theme.colors.status.info}30;
  border-radius: ${({ theme }) => theme.borderRadius.md};
`;

const AlertIcon = styled(Info)`
  width: 16px;
  height: 16px;
  color: ${({ theme }) => theme.colors.status.info};
  flex-shrink: 0;
  margin-top: 2px;
`;

const AlertText = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.status.info};
  line-height: ${({ theme }) => theme.typography.lineHeights.normal};
`;

export function ReporterSection({ data, errors, onChange, onRelationshipChange, disabled }) {
  const { t } = useTranslation('safety');
  return (
    <Card>
      <CardContent>
      <SectionHeader>
        <SectionIcon />
        <SectionTitle>{t('reporterSection.yourInformation')}</SectionTitle>
        <RequiredBadge>{t('reporterSection.required')}</RequiredBadge>
      </SectionHeader>
      
      <FormGrid>
        {/* Reporter Name */}
        <FieldContainer>
          <FieldLabel>
            <FieldIcon>
              <User size={16} />
            </FieldIcon>
            {t('reporterSection.yourName')}<RequiredIndicator>*</RequiredIndicator>
          </FieldLabel>
          <Input
            type="text"
            value={data.reporterName || ''}
            onChange={(e) => onChange('reporterName', e.target.value)}
            placeholder={t('reporterSection.enterYourFullName')}
            disabled={disabled}
            required
            $hasError={!!errors.reporterName}
          />
          {errors.reporterName && (
            <ErrorMessage>{errors.reporterName}</ErrorMessage>
          )}
        </FieldContainer>

        {/* Reporter Relationship */}
        <FieldContainer>
          <FieldLabel>
            <FieldIcon>
              <Users size={16} />
            </FieldIcon>
            {t('reporterSection.yourRelationshipToIncident')}
          </FieldLabel>
          <Select
            value={data.reporterRelationship || ''}
            onChange={(e) => onRelationshipChange(e.target.value)}
            disabled={disabled}
          >
            {REPORTER_RELATIONSHIPS.map(rel => (
              <option key={rel.value} value={rel.value}>
                {rel.label}
              </option>
            ))}
          </Select>
        </FieldContainer>
      </FormGrid>

      {data.reporterRelationship === 'victim' && (
        <InfoAlert>
          <AlertIcon />
          <AlertText>
            {t('reporterSection.sinceYouAreTheAffected')}
          </AlertText>
        </InfoAlert>
      )}
      </CardContent>
    </Card>
  );
}

ReporterSection.propTypes = {
  data: PropTypes.shape({
    reporterName: PropTypes.string,
    reporterRelationship: PropTypes.string
  }).isRequired,
  // Messages by field
  errors: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  onRelationshipChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};
