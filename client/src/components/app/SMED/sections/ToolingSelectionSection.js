// client/src/components/app/SMED/sections/ToolingSelectionSection.js
// The tooling part of the Schedule Changeover form: what is in the line now (said, from
// the plant's tree) and the toolings the changeover goes to (picked, the toolings themselves)

// 1. React
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Common components
import { usePlantTerms, useLocalName } from '../../../../hooks';
import {
  FormGroup,
  InputLabel,
  HelperText,
  TwoColumnGrid,
  TagMultiSelect
} from '../../common';

// ============= STYLED COMPONENTS =============

// What is in the line now: said, not picked (the plant's tree knows it)
const InLineNow = styled.p`
  margin: 0;
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  overflow-wrap: anywhere;
`;

// ============= COMPONENT =============

export function ToolingSelectionSection({
  inLineNow,
  toToolingIds,
  availableToolings,
  lineId,
  onChange,
  disabled
}) {
  const { t } = useTranslation('smed');
  const terms = usePlantTerms();
  const localName = useLocalName();
  const isToToolingDisabled = disabled || !lineId || availableToolings.length === 0;

  return (
    <TwoColumnGrid>
      {/* From: what the plant's tree has in the line */}
      <FormGroup>
        <InputLabel as="p">{t('toolingSelectionSection.fromCurrent', { toolings: terms.toolings })}</InputLabel>
        {/* Nothing to say until a line is picked */}
        {lineId && (
          <InLineNow data-testid="in-line-now">
            {inLineNow.length > 0
              ? inLineNow.map(tooling => localName(tooling, 'name')).join(', ')
              : t('toolingSelectionSection.noCurrentNewSetup', { tooling: terms.lower.tooling })}
          </InLineNow>
        )}
        {lineId && (
          <HelperText>
            {t('toolingSelectionSection.autoPopulatedFromTheS', { line: terms.lower.line, toolings: terms.lower.toolings })}
          </HelperText>
        )}
      </FormGroup>

      {/* To: the toolings themselves, picked from the ones that fit the line */}
      <FormGroup>
        <InputLabel>{t('toolingSelectionSection.toTarget', { toolings: terms.toolings })}</InputLabel>
        <TagMultiSelect
          options={availableToolings}
          selectedValues={toToolingIds}
          onChange={(values) => onChange('toToolingIds', values)}
          placeholder={t('toolingSelectionSection.selectTarget', { toolings: terms.lower.toolings })}
          disabled={isToToolingDisabled}
          getOptionLabel={(opt) => localName(opt, 'name')}
          getOptionValue={(opt) => opt._id}
          noOptionsMessage={t('toolingSelectionSection.noAvailable', { toolings: terms.lower.toolings })}
        />
        {/* Nothing forces a tooling: a wash-down or a coil change names none */}
        <HelperText>{t('toolingSelectionSection.optional', { toolings: terms.lower.toolings })}</HelperText>
      </FormGroup>
    </TwoColumnGrid>
  );
}

// ============= PROPTYPES =============
ToolingSelectionSection.propTypes = {
  // The toolings in the line now: [{ _id, name, names }]
  inLineNow: PropTypes.arrayOf(PropTypes.shape({ name: PropTypes.string })).isRequired,
  // The ids of the toolings it goes to
  toToolingIds: PropTypes.arrayOf(PropTypes.string).isRequired,
  availableToolings: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string,
    name: PropTypes.string.isRequired
  })).isRequired,
  lineId: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default ToolingSelectionSection;
