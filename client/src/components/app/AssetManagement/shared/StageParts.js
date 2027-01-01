// client/src/components/app/AssetManagement/shared/StageParts.js
// The stage of a product or a tooling on its form and in its row: one of the plant's
// stages, each of one of two kinds (being introduced, released). None said means released.

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { useLocalName } from '../../../../hooks';
import { Badge, FormGroup, InputLabel, Select } from '../../common';

/** The field that picks a stage */
export function StageSelect({ id, stages, value, onChange, disabled = false, needed = false }) {
  const { t } = useTranslation('assets');
  const localName = useLocalName();
  return (
    <FormGroup>
      <InputLabel htmlFor={id}>{needed ? `${t('stages.stageNeeded')} *` : t('stages.stage')}</InputLabel>
      <Select id={id} value={value} onChange={event => onChange(event.target.value)} disabled={disabled}>
        <option value="">{t('stages.noneSaid')}</option>
        {stages.map((stage) => {
          const name = localName(stage, 'name');
          // "Pilot lot (being introduced)"; a stage that is itself called that needs no second telling
          const saysSo = name.trim().toLowerCase() === t('stages.kinds.introducing').toLowerCase();
          return (
            <option key={stage._id} value={stage._id}>
              {stage.kind === 'introducing' && !saysSo ? t('stages.introducingOption', { name }) : name}
            </option>
          );
        })}
      </Select>
    </FormGroup>
  );
}

StageSelect.propTypes = {
  id: PropTypes.string.isRequired,
  stages: PropTypes.array.isRequired,
  // A stage's id, or '' for none said
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
  // The plant refuses a save without it (useFormSetup)
  needed: PropTypes.bool
};

/** A thing's stage beside its name: marked where it is still being introduced */
export function StageBadge({ stage = null }) {
  const localName = useLocalName();
  if (!stage) return null;
  return <Badge $variant={stage.kind === 'introducing' ? 'warning' : 'neutral'}>{localName(stage, 'name')}</Badge>;
}

StageBadge.propTypes = {
  stage: PropTypes.shape({ name: PropTypes.string, kind: PropTypes.string })
};
