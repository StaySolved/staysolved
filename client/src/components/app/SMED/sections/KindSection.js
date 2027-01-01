// client/src/components/app/SMED/sections/KindSection.js
// The kind of a changeover, from the plant's own list, and how long it should take. A kind
// says whether the changeover is to the next run or happens inside a run (a wash-down, a
// coil change), and brings its target time, which can be changed for this one.

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import { useLocalName, usePlantTerms } from '../../../../hooks';
import {
  FormGroup,
  InputLabel,
  HelperText,
  TwoColumnGrid,
  ModalSelect,
  TextInput
} from '../../common';

export function KindSection({ kinds, kindId, targetMinutes, onChange, disabled }) {
  const { t } = useTranslation('smed');
  const localName = useLocalName();
  const terms = usePlantTerms();
  const kind = kinds.find(one => one._id === kindId);

  if (kinds.length === 0) return null;

  return (
    <TwoColumnGrid>
      <FormGroup>
        <InputLabel htmlFor="changeover-kind">{t('kindSection.kind')}</InputLabel>
        <ModalSelect id="changeover-kind" value={kindId} onChange={event => onChange('kindId', event.target.value)} disabled={disabled}>
          {kinds.map(one => <option key={one._id} value={one._id}>{localName(one, 'name')}</option>)}
        </ModalSelect>
        {kind && <HelperText>{t(kind.kind === 'inside' ? 'kindSection.insideARun' : 'kindSection.toTheNextRun', { line: terms.lower.line })}</HelperText>}
      </FormGroup>
      <FormGroup>
        <InputLabel htmlFor="changeover-target">{t('kindSection.target')}</InputLabel>
        <TextInput
          id="changeover-target"
          type="number"
          min="1"
          max="1440"
          step="1"
          inputMode="numeric"
          value={targetMinutes}
          onChange={event => onChange('targetMinutes', event.target.value)}
          disabled={disabled}
        />
        <HelperText>{t('kindSection.targetHelp')}</HelperText>
      </FormGroup>
    </TwoColumnGrid>
  );
}

KindSection.propTypes = {
  // The plant's kinds: [{ _id, name, names, kind: 'between' | 'inside', targetMinutes }]
  kinds: PropTypes.array.isRequired,
  kindId: PropTypes.string.isRequired,
  // As typed: '' for no target
  targetMinutes: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default KindSection;
