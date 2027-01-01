// client/src/components/app/common/Fields/AnswerInputs.js
// The inputs for a list of fields the plant wrote (utils/fields.js): one box per field, by
// its type. The form that shows it keeps the values, { [field key]: value }, and sends them
// as they are; the server checks each against its field.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { askedFields, limitsSay, optionsOffered, readingStands } from '../../../../utils/fields';

// 6. Custom hooks
import { useFieldChoices } from '../../../../hooks/useFieldChoices';
import { useLists } from '../../../../hooks/useList';
import { useLocalName } from '../../../../hooks/useLocalNames';

// 7. Common components
import Input, { Select } from '../Input/Input';
import { InputLabel } from '../Form/FormComponents';
import { FormGroup, HelperText } from '../Form/ModalFormComponents';
import { FormRow } from '../Form/FormLayout';

/**
 * @param {Object} props
 * @param {Object[]} props.fields - the definitions (retired ones are left out here)
 * @param {Object} props.values - { [field key]: value }
 * @param {Function} props.onChange - (key, value); an emptied box gives ''
 * @param {number} [props.columns]
 * @param {boolean} [props.disabled]
 * @param {Object} [props.waits] - { [field key]: why it cannot be answered yet } (a step that comes after another)
 * @param {Function} [props.under] - (field) => what a form shows under a question (a step's time)
 * @param {Object} [props.notes] - { [field key]: what the person adds to that answer }
 * @param {Function} [props.onNote] - (key, words): a form that keeps a note beside a verdict or a
 *   score gives it (an audit's comment); without it no note box shows
 * @param {Function} [props.onPhoto] - (file) => Promise of the stored photo's address; a form
 *   that asks for a photo gives it (without it the photo box is off)
 */
// A sample's boxes, side by side while they fit
const Pieces = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(5rem, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};
`;

// The kinds of answer a note can sit beside: a verdict, a score, a reading
const NOTED = ['pass_fail', 'score', 'yes_no', 'reading'];

function AnswerInputs({ fields, values, onChange, columns = 2, disabled = false, onPhoto = null, notes = null, onNote = null, waits = null, under = null }) {
  const { t } = useTranslation();
  const localName = useLocalName();
  const asked = askedFields(fields);
  const { people, things } = useFieldChoices(asked);
  const lists = useLists();
  if (!asked.length) return null;

  const box = (field) => {
    const value = values[field.key];
    // (a step that waits for another is not answered yet)
    const off = disabled || Boolean(waits?.[field.key]);
    const shared = { disabled: off, 'data-field': field.key };
    const pick = (options) => (
      <Select {...shared} value={value === undefined || value === null ? '' : String(value)} onChange={event => onChange(field.key, event.target.value)}>
        <option value="">{t('fields.pick')}</option>
        {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </Select>
    );
    switch (field.type) {
      case 'choice':
        return pick(optionsOffered(field, value).map(option => [option.key, localName(option, 'name')]));
      case 'yes_no':
        return (
          <Select {...shared} value={value === true ? 'yes' : value === false ? 'no' : ''} onChange={event => onChange(field.key, event.target.value === '' ? '' : event.target.value === 'yes')}>
            <option value="">{t('fields.pick')}</option>
            <option value="yes">{t('fields.yes')}</option>
            <option value="no">{t('fields.no')}</option>
          </Select>
        );
      case 'list': {
        // What the plant's list offers today, plus the one already picked (it may be switched off since)
        const list = lists.find(one => one.key === field.list);
        return pick((list?.entries || []).filter(entry => entry.isActive || entry.key === value).map(entry => [entry.key, localName(entry, 'name')]));
      }
      case 'pass_fail':
        return pick([['pass', t('fields.pass')], ['fail', t('fields.fail')]]);
      case 'score':
        // 0 up to the field's top (5 where it names none)
        return (
          <Select {...shared} value={value === undefined || value === null || value === '' ? '' : String(value)} onChange={event => onChange(field.key, event.target.value === '' ? '' : Number(event.target.value))}>
            <option value="">{t('fields.pick')}</option>
            {Array.from({ length: (field.max || 5) + 1 }, (unused, score) => <option key={score} value={score}>{score}</option>)}
          </Select>
        );
      case 'photo':
        // The form stores the file and hands back its address, which is the answer
        return (
          <>
            {value && <a href={value} target="_blank" rel="noreferrer">{t('fields.photoKept')}</a>}
            <Input
              {...shared}
              type="file"
              accept="image/*"
              capture="environment"
              disabled={off || !onPhoto}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file || !onPhoto) return;
                const address = await onPhoto(file);
                if (address) onChange(field.key, address);
              }}
            />
          </>
        );
      case 'person':
        return pick(people.map(person => [String(person._id), person.name]));
      case 'thing':
        return pick(things.map(thing => [String(thing._id), localName(thing, 'name')]));
      case 'number':
      case 'reading':
        // A sample: a box for each piece; the answer is the list of them
        if (field.type === 'reading' && field.pieces > 1) {
          const each = Array.isArray(value) ? value : [];
          return (
            <Pieces data-field={field.key}>
              {Array.from({ length: field.pieces }, (unused, index) => (
                <Input
                  key={index}
                  disabled={off}
                  type="number"
                  step="any"
                  inputMode="decimal"
                  aria-label={t('fields.piece', { name: localName(field, 'name'), number: index + 1 })}
                  placeholder={String(index + 1)}
                  data-piece={index}
                  value={each[index] ?? ''}
                  onChange={event => onChange(field.key, Array.from({ length: field.pieces }, (none, at) => (at === index ? event.target.value : each[at] ?? '')))}
                />
              ))}
            </Pieces>
          );
        }
        return <Input {...shared} type="number" step="any" inputMode="decimal" value={value ?? ''} onChange={event => onChange(field.key, event.target.value)} />;
      case 'date':
        return <Input {...shared} type="date" value={value ?? ''} onChange={event => onChange(field.key, event.target.value)} />;
      default:
        return <Input {...shared} type="text" maxLength={2000} value={value ?? ''} onChange={event => onChange(field.key, event.target.value)} />;
    }
  };

  return (
    <FormRow columns={columns} data-testid="answer-inputs">
      {asked.map(field => (
        <FormGroup key={field.key}>
          <InputLabel>
            {localName(field, 'name')}{field.unit ? ` (${field.unit})` : ''}{field.required ? ' *' : ''}
          </InputLabel>
          {box(field)}
          {onNote && NOTED.includes(field.type) && (
            <Input
              aria-label={t('fields.noteOn', { name: localName(field, 'name') })}
              placeholder={t('fields.note')}
              value={notes?.[field.key] || ''}
              maxLength={500}
              disabled={disabled || Boolean(waits?.[field.key])}
              data-note={field.key}
              onChange={event => onNote(field.key, event.target.value)}
            />
          )}
          {limitsSay(field, t) && <HelperText>{limitsSay(field, t)}{field.limitsOf ? ` (${field.limitsOf})` : ''}</HelperText>}
          {readingStands(field, values[field.key]) && (
            <HelperText data-stands={field.key}>{t(`fields.stands.${readingStands(field, values[field.key])}`)}</HelperText>
          )}
          {field.help && <HelperText>{field.help}</HelperText>}
          {waits?.[field.key] && <HelperText data-waits={field.key}>{waits[field.key]}</HelperText>}
          {under && under(field)}
        </FormGroup>
      ))}
    </FormRow>
  );
}

AnswerInputs.propTypes = {
  fields: PropTypes.arrayOf(PropTypes.object).isRequired,
  values: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  columns: PropTypes.number,
  disabled: PropTypes.bool,
  onPhoto: PropTypes.func,
  notes: PropTypes.object,
  onNote: PropTypes.func,
  waits: PropTypes.object,
  under: PropTypes.func
};

export default AnswerInputs;
