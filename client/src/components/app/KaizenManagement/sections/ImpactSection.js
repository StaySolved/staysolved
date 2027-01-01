// client/src/components/app/KaizenManagement/sections/ImpactSection.js
// Impact and priority section for Kaizen form - clean and minimal

// 1. React
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useList } from '../../../../hooks/useList';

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
  ModalSelect,
  TwoColumnGrid
} from '../../common';
import i18n from '../../../../i18n';

// ============= CONSTANTS =============

const PRIORITY_LEVELS = [
  { value: 'high', get label() { return i18n.t('improve:impactSection.high'); } },
  { value: 'medium', get label() { return i18n.t('improve:impactSection.medium'); } },
  { value: 'low', get label() { return i18n.t('improve:impactSection.low'); } }
];

// ============= COMPONENT =============

export function ImpactSection({ data, errors, onChange, disabled }) {
  const { t } = useTranslation('improve');
  // The plant's impact areas, in its own words (Plant Settings > Lists)
  const areas = useList('kaizen_impact_areas');
  return (
    <ContextBox $color="#8B5CF6">
      <ContextTitle>{t('impactSection.impactPriority')}</ContextTitle>

      <TwoColumnGrid>
        {/* Impact Area */}
        <FormGroup>
          <InputLabel>
            {t('impactSection.impactArea')}<RequiredIndicator>*</RequiredIndicator>
          </InputLabel>
          <ModalSelect
            value={data.impactArea || ''}
            onChange={(e) => onChange('impactArea', e.target.value)}
            disabled={disabled}
          >
            <option value="">{t('impactSection.selectImpactArea')}</option>
            {areas.entries.map(area => (
              <option key={area.key} value={area.key}>
                {areas.nameOf(area.key)}
              </option>
            ))}
          </ModalSelect>
          {errors.impactArea && <HelperText $variant="error">{errors.impactArea}</HelperText>}
        </FormGroup>

        {/* Priority Level */}
        <FormGroup>
          <InputLabel>{t('impactSection.priorityLevel')}</InputLabel>
          <ModalSelect
            value={data.priorityLevel || 'medium'}
            onChange={(e) => onChange('priorityLevel', e.target.value)}
            disabled={disabled}
          >
            {PRIORITY_LEVELS.map(priority => (
              <option key={priority.value} value={priority.value}>
                {priority.label}
              </option>
            ))}
          </ModalSelect>
        </FormGroup>
      </TwoColumnGrid>
    </ContextBox>
  );
}

// ============= PROPTYPES =============
ImpactSection.propTypes = {
  data: PropTypes.shape({
    impactArea: PropTypes.string,
    priorityLevel: PropTypes.string
  }).isRequired,
  errors: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default ImpactSection;
