// client/src/components/app/KaizenManagement/sections/BasicInfoSection.js
// Basic info section for Kaizen form - clean and minimal

// 1. React
import React from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Common components
import {
  ContextBox,
  ContextTitle,
  FormGroup,
  InputLabel,
  RequiredIndicator,
  HelperText,
  InputWithCountWrapper,
  InlineCharCount,
  TextInputWithCount,
  TextAreaWithCount
} from '../../common';

// ============= COMPONENT =============

export function BasicInfoSection({ data, errors, onChange, disabled }) {
  const { t } = useTranslation('improve');
  return (
    <ContextBox $color="#3B82F6">
      <ContextTitle>{t('basicInfoSection.suggestionDetails')}</ContextTitle>

      {/* Title Field */}
      <FormGroup>
        <InputLabel>
          {t('basicInfoSection.title')}<RequiredIndicator>*</RequiredIndicator>
        </InputLabel>
        <InputWithCountWrapper>
          <TextInputWithCount
            type="text"
            value={data.title || ''}
            onChange={(e) => onChange('title', e.target.value.slice(0, 100))}
            placeholder={t('basicInfoSection.briefTitleForYourImprovement')}
            disabled={disabled}
            maxLength={100}
          />
          <InlineCharCount $isNearLimit={(data.title?.length || 0) > 80}>
            {data.title?.length || 0}/100
          </InlineCharCount>
        </InputWithCountWrapper>
        {errors.title && <HelperText $variant="error">{errors.title}</HelperText>}
      </FormGroup>

      {/* Description Field */}
      <FormGroup>
        <InputLabel>
          {t('basicInfoSection.description')}<RequiredIndicator>*</RequiredIndicator>
        </InputLabel>
        <InputWithCountWrapper>
          <TextAreaWithCount
            value={data.description || ''}
            onChange={(e) => onChange('description', e.target.value.slice(0, 1000))}
            placeholder={t('basicInfoSection.describeTheCurrentSituationAnd')}
            disabled={disabled}
            $rows={4}
          />
          <InlineCharCount $isNearLimit={(data.description?.length || 0) > 800}>
            {data.description?.length || 0}/1000
          </InlineCharCount>
        </InputWithCountWrapper>
        {errors.description && <HelperText $variant="error">{errors.description}</HelperText>}
      </FormGroup>
    </ContextBox>
  );
}

// ============= PROPTYPES =============
BasicInfoSection.propTypes = {
  data: PropTypes.shape({
    title: PropTypes.string,
    description: PropTypes.string
  }).isRequired,
  errors: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default BasicInfoSection;
