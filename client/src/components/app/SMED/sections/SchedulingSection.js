// client/src/components/app/SMED/sections/SchedulingSection.js
// Scheduling section for Schedule Changeover form

// 1. React
import React from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Common components
import {
  FormGroup,
  InputLabel,
  RequiredIndicator,
  TextInput
} from '../../common';

// ============= COMPONENT =============

export function SchedulingSection({ 
  scheduledStart, 
  onChange, 
  disabled 
}) {
  const { t } = useTranslation('smed');
  return (
    <FormGroup>
      <InputLabel>
        {t('schedulingSection.scheduledStart')} <RequiredIndicator>*</RequiredIndicator>
      </InputLabel>
      <TextInput
        type="datetime-local"
        value={scheduledStart}
        onChange={(e) => onChange('scheduledStart', e.target.value)}
        disabled={disabled}
      />
    </FormGroup>
  );
}

// ============= PROPTYPES =============
SchedulingSection.propTypes = {
  scheduledStart: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default SchedulingSection;
