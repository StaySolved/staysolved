// components/Safety/IncidentForm/sections/BasicInfoSection.js

import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Clock, MapPin, FileText } from 'lucide-react';
import { mixins } from '../../../../../styles/app/theme';
import {
  Card,
  CardContent,
  InputLabel,
  CharCount,
  Input,
  TextArea,
  ErrorMessage,
  LabelledGroup,
  Select
} from '../../../common';
import { getCurrentESTDate } from '../../../../../utils/timezone/timezoneUtils';
import { api } from '../../../../../utils/apiClient';
import { useLocalName } from '../../../../../hooks/useLocalNames';

// The kinds of place an incident is said to be at, from the plant's tree
const PLACES = ['area', 'line'];
const ELSEWHERE = 'elsewhere';

// Using common Card component instead of custom SectionContainer

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const SectionIcon = styled(FileText)`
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

// Using common TextArea component

// Using common ErrorMessage component

const FullWidthField = styled(FieldContainer)`
  grid-column: 1 / -1;
`;

export function BasicInfoSection({ data, errors, onChange, disabled }) {
  const { t } = useTranslation('safety');
  const localName = useLocalName();
  // Where it happened: one of the plant's areas or lines, or somewhere else in words
  const [places, setPlaces] = useState([]);
  const [elsewhere, setElsewhere] = useState(false);
  useEffect(() => {
    let active = true;
    api.forms.things().then((res) => { if (active) setPlaces((res?.data?.things || []).filter(thing => PLACES.includes(thing.role))); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const pickPlace = (value) => {
    if (value === ELSEWHERE || !value) {
      setElsewhere(value === ELSEWHERE);
      onChange('area', '');
      onChange('areaDescription', '');
      return;
    }
    const place = places.find(one => one._id === value);
    setElsewhere(false);
    onChange('area', value);
    onChange('areaDescription', place ? place.name : '');
  };
  // Use facility timezone for max date
  const maxDate = getCurrentESTDate();

  return (
    <Card>
      <CardContent>
        <SectionHeader>
          <SectionIcon />
          <SectionTitle>{t('basicInfoSection.basicInformation')}</SectionTitle>
        </SectionHeader>
      
      <FormGrid>
        {/* Date Occurred */}
        <FieldContainer>
          <FieldLabel>
            <FieldIcon>
              <Clock size={16} />
            </FieldIcon>
            {t('basicInfoSection.dateOccurred')}<RequiredIndicator>*</RequiredIndicator>
          </FieldLabel>
          <Input
            type="date"
            value={data.dateOccurred || ''}
            onChange={(e) => onChange('dateOccurred', e.target.value)}
            max={maxDate}
            disabled={disabled}
            required
            $hasError={!!errors.dateOccurred}
          />
          {errors.dateOccurred && (
            <ErrorMessage>{errors.dateOccurred}</ErrorMessage>
          )}
        </FieldContainer>

        {/* Time Occurred */}
        <FieldContainer>
          <FieldLabel>
            <FieldIcon>
              <Clock size={16} />
            </FieldIcon>
            {t('basicInfoSection.timeOccurred')}<RequiredIndicator>*</RequiredIndicator>
          </FieldLabel>
          <Input
            type="time"
            value={data.timeOccurred || ''}
            onChange={(e) => onChange('timeOccurred', e.target.value)}
            disabled={disabled}
            required
            $hasError={!!errors.timeOccurred}
          />
          {errors.timeOccurred && (
            <ErrorMessage>{errors.timeOccurred}</ErrorMessage>
          )}
        </FieldContainer>

        {/* Area Description */}
        <FieldContainer>
          <FieldLabel>
            <FieldIcon>
              <MapPin size={16} />
            </FieldIcon>
            {t('basicInfoSection.areaDescription')}<RequiredIndicator>*</RequiredIndicator>
          </FieldLabel>
          {places.length > 0 && (
            <Select
              aria-label={t('basicInfoSection.areaDescription')}
              value={data.area || (elsewhere ? ELSEWHERE : '')}
              onChange={(e) => pickPlace(e.target.value)}
              disabled={disabled}
              data-testid="incident-place"
            >
              <option value="">{t('basicInfoSection.pickPlace')}</option>
              {places.map(place => <option key={place._id} value={place._id}>{localName(place, 'name')}</option>)}
              <option value={ELSEWHERE}>{t('basicInfoSection.elsewhere')}</option>
            </Select>
          )}
          {(places.length === 0 || elsewhere) && (
            <Input
              type="text"
              value={data.areaDescription || ''}
              onChange={(e) => onChange('areaDescription', e.target.value)}
              placeholder={t('basicInfoSection.eGAssemblyDepartmentShipping')}
              disabled={disabled}
              required
              $hasError={!!errors.areaDescription}
            />
          )}
          {errors.areaDescription && (
            <ErrorMessage>{errors.areaDescription}</ErrorMessage>
          )}
        </FieldContainer>

        {/* Specific Location */}
        <FieldContainer>
          <FieldLabel>
            <FieldIcon>
              <MapPin size={16} />
            </FieldIcon>
            {t('basicInfoSection.specificLocation')}<RequiredIndicator>*</RequiredIndicator>
          </FieldLabel>
          <Input
            type="text"
            value={data.location || ''}
            onChange={(e) => onChange('location', e.target.value)}
            placeholder={t('basicInfoSection.eGNearLine5')}
            disabled={disabled}
            required
            $hasError={!!errors.location}
          />
          {errors.location && (
            <ErrorMessage>{errors.location}</ErrorMessage>
          )}
        </FieldContainer>
      </FormGrid>
      
      {/* Incident Description - Full Width */}
      <FullWidthField>
        <FieldLabel>
          {t('basicInfoSection.incidentDescription')}<RequiredIndicator>*</RequiredIndicator>
        </FieldLabel>
        <TextArea
          value={data.description || ''}
          onChange={(e) => onChange('description', e.target.value.slice(0, 2000))}
          placeholder={t('basicInfoSection.describeTheIncidentInDetail')}
          rows={4}
          disabled={disabled}
          required
          $hasError={!!errors.description}
        />
        <CharCount $isNearLimit={(data.description?.length || 0) > 1600}>
          {t('basicInfoSection.n2000Characters', { count: data.description?.length || 0 })}
        </CharCount>
        {errors.description && (
          <ErrorMessage>{errors.description}</ErrorMessage>
        )}
      </FullWidthField>
      
      {/* Immediate Actions - Full Width */}
      <FullWidthField>
        <FieldLabel>
          {t('basicInfoSection.immediateActionsTaken')}<RequiredIndicator>*</RequiredIndicator>
        </FieldLabel>
        <TextArea
          value={data.immediateActions || ''}
          onChange={(e) => onChange('immediateActions', e.target.value.slice(0, 1000))}
          placeholder={t('basicInfoSection.describeWhatImmediateActionsWere')}
          rows={3}
          disabled={disabled}
          required
          $hasError={!!errors.immediateActions}
        />
        <CharCount $isNearLimit={(data.immediateActions?.length || 0) > 800}>
          {t('basicInfoSection.n1000Characters', { count: data.immediateActions?.length || 0 })}
        </CharCount>
        {errors.immediateActions && (
          <ErrorMessage>{errors.immediateActions}</ErrorMessage>
        )}
      </FullWidthField>
      </CardContent>
    </Card>
  );
}

BasicInfoSection.propTypes = {
  data: PropTypes.shape({
    dateOccurred: PropTypes.string,
    timeOccurred: PropTypes.string,
    // Where in the plant's tree, or nothing with a description of somewhere else
    area: PropTypes.string,
    areaDescription: PropTypes.string,
    location: PropTypes.string,
    description: PropTypes.string,
    immediateActions: PropTypes.string
  }).isRequired,
  // Messages by field
  errors: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};
