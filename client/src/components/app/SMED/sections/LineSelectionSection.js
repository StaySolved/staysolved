// client/src/components/app/SMED/sections/LineSelectionSection.js
// Line selection section for Schedule Changeover form

// 1. React
import React from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Common components
import { usePlantTerms } from '../../../../hooks';
import {
  FormGroup,
  InputLabel,
  RequiredIndicator,
  ModalSelect
} from '../../common';

// ============= COMPONENT =============

export function LineSelectionSection({ 
  lineId, 
  lines, 
  onChange, 
  disabled 
}) {
  const { t } = useTranslation('smed');
  const terms = usePlantTerms();

  return (
    <FormGroup>
      <InputLabel>
        {terms.line} <RequiredIndicator>*</RequiredIndicator>
      </InputLabel>
      <ModalSelect
        value={lineId}
        onChange={(e) => onChange('lineId', e.target.value)}
        disabled={disabled}
      >
        <option value="">{t('lineSelectionSection.selectA', { line: terms.lower.line })}</option>
        {lines.map(line => (
          <option key={line._id} value={line._id}>
            {line.name}
          </option>
        ))}
      </ModalSelect>
    </FormGroup>
  );
}

// ============= PROPTYPES =============
LineSelectionSection.propTypes = {
  lineId: PropTypes.string.isRequired,
  lines: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired
  })).isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default LineSelectionSection;
