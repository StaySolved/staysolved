// components/Safety/IncidentForm/sections/EmployeeSection.js

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { User, Building, Briefcase, UserCheck } from 'lucide-react';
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

// Using common Card component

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

// Using common Input, Select, and ErrorMessage components

const FullWidthField = styled(FieldContainer)`
  grid-column: 1 / -1;
`;

export function EmployeeSection({ data, errors, onChange, disabled, isRequired }) {
  const { t } = useTranslation('safety');
  return (
    <Card>
      <CardContent>
      <SectionHeader>
        <SectionIcon />
        <SectionTitle>{t('employeeSection.affectedIndividualInformation')}</SectionTitle>
        {isRequired && (
          <RequiredBadge>{t('employeeSection.requiredForInjuries')}</RequiredBadge>
        )}
      </SectionHeader>
      
      <FormGrid>
        {/* Individual Name */}
        <FieldContainer>
          <FieldLabel>
            <FieldIcon>
              <User size={16} />
            </FieldIcon>
            {t('employeeSection.individualName')}{isRequired && <RequiredIndicator>*</RequiredIndicator>}
          </FieldLabel>
          <Input
            type="text"
            value={data.individualName || ''}
            onChange={(e) => onChange('individualName', e.target.value)}
            placeholder={t('employeeSection.enterIndividualSFullName')}
            disabled={disabled}
            required={isRequired}
            $hasError={!!errors.individualName}
          />
          {errors.individualName && (
            <ErrorMessage>{errors.individualName}</ErrorMessage>
          )}
        </FieldContainer>

        {/* Individual Type */}
        <FieldContainer>
          <FieldLabel>
            {t('employeeSection.individualType')}<RequiredIndicator>*</RequiredIndicator>
          </FieldLabel>
          <Select
            value={data.affectedIndividualType || 'employee'}
            onChange={(e) => onChange('affectedIndividualType', e.target.value)}
            disabled={disabled}
            $hasError={!!errors.affectedIndividualType}
          >
            <option value="employee">{t('employeeSection.employee')}</option>
            <option value="contractor">{t('employeeSection.contractor')}</option>
            <option value="visitor">{t('employeeSection.visitor')}</option>
            <option value="vendor">{t('employeeSection.vendor')}</option>
            <option value="other">{t('employeeSection.other')}</option>
          </Select>
          {errors.affectedIndividualType && (
            <ErrorMessage>{errors.affectedIndividualType}</ErrorMessage>
          )}
        </FieldContainer>

        {/* Department - Only show for employees */}
        {data.affectedIndividualType === 'employee' && (
          <FieldContainer>
            <FieldLabel>
              <FieldIcon>
                <Building size={16} />
              </FieldIcon>
              {t('employeeSection.department')}{isRequired && <RequiredIndicator>*</RequiredIndicator>}
            </FieldLabel>
            <Input
              type="text"
              value={data.department || ''}
              onChange={(e) => onChange('department', e.target.value)}
              placeholder={t('employeeSection.enterDepartment')}
              disabled={disabled}
              required={isRequired}
              $hasError={!!errors.department}
            />
            {errors.department && (
              <ErrorMessage>{errors.department}</ErrorMessage>
            )}
          </FieldContainer>
        )}

        {/* Job Title - Only show for employees */}
        {data.affectedIndividualType === 'employee' && (
          <FieldContainer>
            <FieldLabel>
              <FieldIcon>
                <Briefcase size={16} />
              </FieldIcon>
              {t('employeeSection.jobTitle')}{isRequired && <RequiredIndicator>*</RequiredIndicator>}
            </FieldLabel>
            <Input
              type="text"
              value={data.jobTitle || ''}
              onChange={(e) => onChange('jobTitle', e.target.value)}
              placeholder={t('employeeSection.enterJobTitle')}
              disabled={disabled}
              required={isRequired}
              $hasError={!!errors.jobTitle}
            />
            {errors.jobTitle && (
              <ErrorMessage>{errors.jobTitle}</ErrorMessage>
            )}
          </FieldContainer>
        )}

        {/* Supervisor - Only show for employees */}
        {data.affectedIndividualType === 'employee' && (
          <FullWidthField>
            <FieldLabel>
              <FieldIcon>
                <UserCheck size={16} />
              </FieldIcon>
              {t('employeeSection.supervisor')}{isRequired && <RequiredIndicator>*</RequiredIndicator>}
            </FieldLabel>
            <Input
              type="text"
              value={data.supervisor || ''}
              onChange={(e) => onChange('supervisor', e.target.value)}
              placeholder={t('employeeSection.enterSupervisorSName')}
              disabled={disabled}
              required={isRequired}
              $hasError={!!errors.supervisor}
            />
            {errors.supervisor && (
              <ErrorMessage>{errors.supervisor}</ErrorMessage>
            )}
          </FullWidthField>
        )}
      </FormGrid>
      </CardContent>
    </Card>
  );
}

EmployeeSection.propTypes = {
  data: PropTypes.shape({
    individualName: PropTypes.string,
    affectedIndividualType: PropTypes.string,
    department: PropTypes.string,
    jobTitle: PropTypes.string,
    supervisor: PropTypes.string
  }).isRequired,
  // Messages by field
  errors: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
  // Whether the person hurt must be named (an injury)
  isRequired: PropTypes.bool
};
