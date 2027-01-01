// components/Safety/IncidentForm/sections/IncidentTypeSection.js

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import {
  Card,
  CardContent,
  ErrorMessage
} from '../../../common';
import { useIncidentTypes } from '../../../../../hooks/useIncidentTypes';

// Using common Card component instead of custom container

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

const RequiredIndicator = styled.span`
  color: ${({ theme }) => theme.colors.status.error};
`;

const HelperText = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
  line-height: ${({ theme }) => theme.typography.lineHeights.normal};
`;

// Compact checkbox grid layout - much more space efficient
const CheckboxGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[2]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: repeat(2, 1fr);
  }
  
  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    grid-template-columns: repeat(3, 1fr);
  }
`;

const CheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  border: 1px solid ${({ theme, $isSelected }) => 
    $isSelected ? theme.colors.primary.main : theme.colors.neutral.border.light};
  background-color: ${({ theme, $isSelected }) => 
    $isSelected ? theme.colors.primary.main + '08' : theme.colors.neutral.background.light};
  cursor: ${({ $disabled }) => $disabled ? 'not-allowed' : 'pointer'};
  transition: all ${({ theme }) => theme.transitions.base};
  opacity: ${({ $disabled }) => $disabled ? 0.6 : 1};
  
  &:hover {
    border-color: ${({ theme, $isSelected, $disabled }) => 
      $disabled ? theme.colors.neutral.border.light :
      $isSelected ? theme.colors.primary.dark : theme.colors.neutral.border.main};
    background-color: ${({ theme, $isSelected, $disabled }) => 
      $disabled ? theme.colors.neutral.background.light :
      $isSelected ? theme.colors.primary.main + '12' : theme.colors.neutral.background.main};
  }
`;

const CheckboxInput = styled.input`
  width: 16px;
  height: 16px;
  margin: 0;
  cursor: ${({ disabled }) => disabled ? 'not-allowed' : 'pointer'};
`;

const CheckboxContent = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex: 1;
  min-width: 0;
`;

const TypeIcon = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  flex-shrink: 0;
`;

const TypeInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const TypeName = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  line-height: ${({ theme }) => theme.typography.lineHeights.tight};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

const TypeDescription = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  line-height: ${({ theme }) => theme.typography.lineHeights.tight};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

export function IncidentTypeSection({ selectedTypes, onToggle, error, disabled }) {
  const { t } = useTranslation('safety');
  // The plant's kinds of incident, each with what it counts as
  const kinds = useIncidentTypes();
  return (
    <Card>
      <CardContent>
        <SectionHeader>
          <SectionIcon />
          <SectionTitle>{t('incidentTypeSection.incidentType')}<RequiredIndicator>*</RequiredIndicator></SectionTitle>
        </SectionHeader>
        
        <HelperText>
          {t('incidentTypeSection.selectAllThatApplyAdditional')}
        </HelperText>
        
        <CheckboxGrid>
          {kinds.entries.map((type) => {
            const isSelected = selectedTypes.includes(type.key);
            
            return (
              <CheckboxLabel
                key={type.key}
                $isSelected={isSelected}
                $disabled={disabled}
              >
                <CheckboxInput
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => !disabled && onToggle(type.key)}
                  disabled={disabled}
                />
                
                <CheckboxContent>
                  <TypeIcon><type.icon size={20} aria-hidden="true" /></TypeIcon>
                  <TypeInfo>
                    <TypeName>{type.name}</TypeName>
                    <TypeDescription>{type.description}</TypeDescription>
                  </TypeInfo>
                </CheckboxContent>
              </CheckboxLabel>
            );
          })}
        </CheckboxGrid>
        
        {error && (
          <ErrorMessage>{error}</ErrorMessage>
        )}
      </CardContent>
    </Card>
  );
}

IncidentTypeSection.propTypes = {
  // Keys of the plant's kinds of incident
  selectedTypes: PropTypes.arrayOf(PropTypes.string).isRequired,
  onToggle: PropTypes.func.isRequired,
  error: PropTypes.string,
  disabled: PropTypes.bool
};
