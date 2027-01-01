// client/src/components/app/Crews/CrewOrShiftSelect.js
// One field for when a person works: the crew they are in, or the shift they usually work,
// or neither. A person in a crew works what the crew's pattern says, so the two are one
// choice and nobody can be given both. A plant with no crews is offered its shifts alone.

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import { useLocalName } from '../../../hooks';
import { Select } from '../common';
import { SHIFT_KEYS, shiftLabel } from '../../../constants/facility';

const CREW = 'crew:';
const SHIFT = 'shift:';

function CrewOrShiftSelect({ id, crews, crew = '', shift = '', onChange, disabled = false }) {
  const { t } = useTranslation('admin');
  const localName = useLocalName();
  const value = (crew && `${CREW}${crew}`) || (shift && `${SHIFT}${shift}`) || '';
  const pick = (picked) => {
    onChange({
      crew: picked.startsWith(CREW) ? picked.slice(CREW.length) : '',
      shift: picked.startsWith(SHIFT) ? picked.slice(SHIFT.length) : ''
    });
  };
  const shiftOptions = SHIFT_KEYS.map(key => <option key={key} value={`${SHIFT}${key}`}>{shiftLabel(key)}</option>);

  return (
    <Select id={id} value={value} onChange={e => pick(e.target.value)} disabled={disabled}>
      <option value="">{t('userManagement.noFixedShift')}</option>
      {crews.length > 0 ? (
        <>
          <optgroup label={t('userManagement.crews')}>
            {crews.map(one => <option key={one._id} value={`${CREW}${one._id}`}>{localName(one, 'name')}</option>)}
          </optgroup>
          <optgroup label={t('userManagement.shifts')}>{shiftOptions}</optgroup>
        </>
      ) : shiftOptions}
    </Select>
  );
}

CrewOrShiftSelect.propTypes = {
  id: PropTypes.string.isRequired,
  // The plant's crews (useCrews()); none: the shifts alone
  crews: PropTypes.arrayOf(PropTypes.shape({ _id: PropTypes.string.isRequired, name: PropTypes.string.isRequired, names: PropTypes.object })).isRequired,
  // The crew's id, or the shift's key: one of them at most
  crew: PropTypes.string,
  shift: PropTypes.string,
  // ({ crew, shift }) with one of them filled, or neither
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default CrewOrShiftSelect;
