// components/Safety/IncidentForm/sections/WitnessSection.js

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Users, Plus, Trash2, Eye } from 'lucide-react';
import { mixins } from '../../../../../styles/app/theme';
import {
  Card,
  CardContent,
  InputLabel,
  Input,
  ErrorMessage,
  IconActionButton,
  LabelledGroup
} from '../../../common';

// Using common Card component

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  gap: ${({ theme }) => theme.spacing[2]};
  
  flex-direction: column;
  align-items: flex-start;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
    align-items: center;
  }
`;

const TitleContainer = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const SectionIcon = styled(Users)`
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

const OptionalIndicator = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const EmptyState = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[6]};
  border: 2px dashed ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[8]};
  }
`;

const EmptyIcon = styled(Users)`
  width: 48px;
  height: 48px;
  margin: 0 auto ${({ theme }) => theme.spacing[3]} auto;
  color: ${({ theme }) => theme.colors.neutral.text.disabled};
`;

const EmptyTitle = styled.p`
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
`;

const EmptySubtext = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.disabled};
  margin: 0;
`;

const WitnessList = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

const WitnessCard = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[5]};
  }
`;

const WitnessHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const WitnessTitle = styled.h4`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0;
`;

// Mobile-first grid layout
const WitnessGrid = styled.div`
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

const FieldIcon = styled.div`
  width: 16px;
  height: 16px;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

// Using common Input component

const CheckboxContainer = styled.div`
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

const CheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  cursor: pointer;
`;

const Checkbox = styled.input`
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.dark};
  color: ${({ theme }) => theme.colors.primary.text};
  
  &:focus {
    ring: 2px;
    ring-color: ${({ theme }) => theme.colors.primary.main}50;
  }
`;

const CheckboxIcon = styled.div`
  width: 16px;
  height: 16px;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// Using common ErrorMessage component

const MaxWitnessText = styled.p`
  margin-top: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  text-align: center;
`;

export function WitnessSection({ 
  witnesses, 
  onUpdate, 
  onAdd, 
  onRemove, 
  errors, 
  disabled 
}) {
  const { t } = useTranslation('safety');
  const handleWitnessChange = (index, field, value) => {
    onUpdate(index, field, value);
  };

  return (
    <Card>
      <CardContent>
      <SectionHeader>
        <TitleContainer>
          <SectionIcon />
          <SectionTitle>{t('witnessSection.witnesses')}</SectionTitle>
          <OptionalIndicator>{t('witnessSection.optional')}</OptionalIndicator>
        </TitleContainer>
        
        {witnesses.length < 5 && (
          <IconActionButton
            type="button"
            onClick={onAdd}
            disabled={disabled}
            title={t('witnessSection.addWitness')}
          >
            <Plus size={16} />
          </IconActionButton>
        )}
      </SectionHeader>
      
      {witnesses.length === 0 ? (
        <EmptyState>
          <EmptyIcon />
          <EmptyTitle>{t('witnessSection.noWitnessesAdded')}</EmptyTitle>
          <EmptySubtext>{t('witnessSection.clickTheButtonToAdd')}</EmptySubtext>
        </EmptyState>
      ) : (
        <WitnessList>
          {witnesses.map((witness, index) => (
            <WitnessCard key={index}>
              <WitnessHeader>
                <WitnessTitle>
                  {t('witnessSection.witness', { value: index + 1 })}
                </WitnessTitle>
                {witnesses.length > 1 && (
                  <IconActionButton
                    $variant="danger"
                    $size="sm"
                    type="button"
                    onClick={() => onRemove(index)}
                    disabled={disabled}
                    title={t('witnessSection.removeWitness')}
                  >
                    <Trash2 size={16} />
                  </IconActionButton>
                )}
              </WitnessHeader>
              
              <WitnessGrid>
                {/* Witness Name */}
                <FieldContainer>
                  <FieldLabel>
                    <FieldIcon>
                      <Users size={16} />
                    </FieldIcon>
                    {t('witnessSection.name')}
                  </FieldLabel>
                  <Input
                    type="text"
                    value={witness.name || ''}
                    onChange={(e) => handleWitnessChange(index, 'name', e.target.value)}
                    placeholder={t('witnessSection.witnessName')}
                    disabled={disabled}
                    $hasError={!!errors[`witnesses.${index}.name`]}
                  />
                  {errors[`witnesses.${index}.name`] && (
                    <ErrorMessage>{errors[`witnesses.${index}.name`]}</ErrorMessage>
                  )}
                </FieldContainer>
              </WitnessGrid>
              
              {/* Witnessed Directly */}
              <CheckboxContainer>
                <CheckboxLabel>
                  <Checkbox
                    type="checkbox"
                    checked={witness.witnessedDirectly || false}
                    onChange={(e) => handleWitnessChange(index, 'witnessedDirectly', e.target.checked)}
                    disabled={disabled}
                  />
                  <CheckboxIcon>
                    <Eye size={16} />
                  </CheckboxIcon>
                  <span>{t('witnessSection.witnessedTheIncidentDirectlyNot')}</span>
                </CheckboxLabel>
              </CheckboxContainer>
            </WitnessCard>
          ))}
        </WitnessList>
      )}
      
      {witnesses.length >= 5 && (
        <MaxWitnessText>
          {t('witnessSection.maximumOf5WitnessesCan')}
        </MaxWitnessText>
      )}
      </CardContent>
    </Card>
  );
}

WitnessSection.propTypes = {
  witnesses: PropTypes.arrayOf(PropTypes.shape({
    name: PropTypes.string,
    witnessedDirectly: PropTypes.bool
  })).isRequired,
  onUpdate: PropTypes.func.isRequired,
  onAdd: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  // Messages by field
  errors: PropTypes.object,
  disabled: PropTypes.bool
};
