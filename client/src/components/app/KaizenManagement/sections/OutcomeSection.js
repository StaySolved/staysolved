// client/src/components/app/KaizenManagement/sections/OutcomeSection.js
// Expected outcome section for Kaizen form - clean and minimal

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
  HelperText,
  InputWithCountWrapper,
  InlineCharCount,
  TextAreaWithCount
} from '../../common';

// ============= COMPONENT =============

export function OutcomeSection({ data, errors, onChange, disabled }) {
  const { t } = useTranslation('improve');
  return (
    <ContextBox $color="#10B981">
      <ContextTitle>{t('outcomeSection.expectedOutcomeOptional')}</ContextTitle>

      <FormGroup>
        <InputWithCountWrapper>
          <TextAreaWithCount
            aria-label={t('outcomeSection.expectedOutcomeOptional')}
            value={data.expectedOutcome || ''}
            onChange={(e) => onChange('expectedOutcome', e.target.value.slice(0, 500))}
            placeholder={t('outcomeSection.eGReduceWasteBy')}
            disabled={disabled}
            $rows={2}
          />
          <InlineCharCount $isNearLimit={(data.expectedOutcome?.length || 0) > 400}>
            {data.expectedOutcome?.length || 0}/500
          </InlineCharCount>
        </InputWithCountWrapper>
        {errors.expectedOutcome && <HelperText $variant="error">{errors.expectedOutcome}</HelperText>}
      </FormGroup>
    </ContextBox>
  );
}

// ============= PROPTYPES =============
OutcomeSection.propTypes = {
  data: PropTypes.shape({
    expectedOutcome: PropTypes.string
  }).isRequired,
  errors: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default OutcomeSection;
