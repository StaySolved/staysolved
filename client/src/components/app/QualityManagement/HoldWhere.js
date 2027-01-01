// client/src/components/app/QualityManagement/HoldWhere.js
// How much is on hold and where (the server's services/holdService.js, whereFrom): a
// quantity in one of the plant's units, and one place or several, each with its lot and how
// much is there. Shared by the two forms that put product on hold: the answer to a quality
// problem (QualityHoldModal) and a hold placed with no issue (PlaceHold).

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 6. Custom hooks
import { useList } from '../../../hooks/useList';

// 7. Common components
import { Button, FormGroup, FormRow, Input, InputLabel, Select } from '../common';

export const EMPTY_WHERE = { amount: '', unit: 'pieces', places: [{ where: '', lot: '', amount: '' }] };

/** Whether the form says where the product is (one place is needed) */
export const whereIsGiven = value => (value?.places || []).some(place => place.where.trim());

/** What the server takes: { quantity?, places } */
export const whereToSend = value => ({
  ...(String(value.amount).trim() !== '' && { quantity: { amount: Number(value.amount), unit: value.unit } }),
  places: value.places
    .filter(place => place.where.trim())
    .map(place => ({ where: place.where.trim(), lot: place.lot.trim(), ...(String(place.amount).trim() !== '' && { amount: Number(place.amount) }) }))
});

const Place = styled.div`
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

function HoldWhere({ value, onChange, disabled = false, idPrefix = 'hold' }) {
  const { t } = useTranslation('quality');
  const units = useList('units');
  const set = changes => onChange({ ...value, ...changes });
  const setPlace = (index, changes) => set({ places: value.places.map((place, at) => (at === index ? { ...place, ...changes } : place)) });

  return (
    <div data-testid="hold-where">
      <FormRow columns={2}>
        <FormGroup>
          <InputLabel htmlFor={`${idPrefix}-amount`}>{t('holdWhere.amount')}</InputLabel>
          <Input id={`${idPrefix}-amount`} type="number" min="0" step="any" inputMode="decimal" value={value.amount} disabled={disabled} onChange={event => set({ amount: event.target.value })} />
        </FormGroup>
        <FormGroup>
          <InputLabel htmlFor={`${idPrefix}-unit`}>{t('holdWhere.unit')}</InputLabel>
          <Select id={`${idPrefix}-unit`} value={value.unit} disabled={disabled} onChange={event => set({ unit: event.target.value })}>
            {(units.entries.length ? units.entries : [{ key: 'pieces' }]).map(unit => <option key={unit.key} value={unit.key}>{units.nameOf(unit.key)}</option>)}
          </Select>
        </FormGroup>
      </FormRow>
      {value.places.map((place, index) => (
        <Place key={index} data-place={index}>
          <FormGroup>
            <InputLabel htmlFor={`${idPrefix}-where-${index}`}>{t('holdWhere.where')}</InputLabel>
            <Input id={`${idPrefix}-where-${index}`} value={place.where} maxLength={200} disabled={disabled} onChange={event => setPlace(index, { where: event.target.value })} />
          </FormGroup>
          <FormRow columns={2}>
            <FormGroup>
              <InputLabel htmlFor={`${idPrefix}-lot-${index}`}>{t('holdWhere.lot')}</InputLabel>
              <Input id={`${idPrefix}-lot-${index}`} value={place.lot} maxLength={100} disabled={disabled} onChange={event => setPlace(index, { lot: event.target.value })} />
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor={`${idPrefix}-there-${index}`}>{t('holdWhere.there')}</InputLabel>
              <Input id={`${idPrefix}-there-${index}`} type="number" min="0" step="any" inputMode="decimal" value={place.amount} disabled={disabled} onChange={event => setPlace(index, { amount: event.target.value })} />
            </FormGroup>
          </FormRow>
          {value.places.length > 1 && (
            <Button type="button" $variant="ghost" $size="sm" disabled={disabled} onClick={() => set({ places: value.places.filter((one, at) => at !== index) })}>{t('holdWhere.removePlace')}</Button>
          )}
        </Place>
      ))}
      <Button type="button" $variant="outline" $size="sm" disabled={disabled} onClick={() => set({ places: [...value.places, { where: '', lot: '', amount: '' }] })}>{t('holdWhere.addPlace')}</Button>
    </div>
  );
}

HoldWhere.propTypes = {
  // { amount, unit, places: [{ where, lot, amount }] }, as EMPTY_WHERE
  value: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
  // Makes the boxes' ids unique on a page
  idPrefix: PropTypes.string
};

/**
 * A hold's quantity and places in words, in the plant's units:
 *   const says = useHoldWords();  says(hold) -> { quantity: '100 cases', places: 'Cage 2 (lot L-2211, 60); Dock' }
 */
export function useHoldWords() {
  const { t } = useTranslation('quality');
  const units = useList('units');
  return (hold) => {
    const quantity = hold?.quantity?.amount ? t('holdWhere.says', { amount: hold.quantity.amount, unit: units.nameOf(hold.quantity.unit) }) : '';
    const places = (hold?.places || []).map((place) => {
      const more = [place.lot && t('holdWhere.placeLot', { lot: place.lot }), place.amount !== null && place.amount !== undefined && t('holdWhere.placeAmount', { amount: place.amount })].filter(Boolean);
      return more.length ? `${place.where} (${more.join(', ')})` : place.where;
    }).join('; ');
    return { quantity, places };
  };
}

export default HoldWhere;
