// client/src/components/app/People/PersonFields.js
// What a person has beside their role and their crew or shift, on the form that adds a
// person and the form that changes one: their trades, the areas and lines they work in, who
// they report to and who stands in for them, then the plant's own fields on the person form.
// All optional unless the plant made one needed (Plant Settings > Forms), and none is a
// permission.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { askedFields, valuesOf } from '../../../utils/fields';

// 6. Custom hooks
import { useFormSetup, useLocalName, usePlantTerms } from '../../../hooks';

// 7. Common components
import { AnswerInputs, FormGroup, InputLabel, Select, HelperText, TagMultiSelect } from '../common';

/** A person's trades, areas, lines and reporting as a form holds them: lists of ids, and two ids */
export const personFieldsOf = (person = {}) => ({
  trades: (person.trades || []).map(one => one.id),
  areas: (person.areas || []).map(one => one.id),
  lines: (person.lines || []).map(one => one.id),
  reportsTo: person.reportsTo?.id || '',
  standIn: person.standIn?.id || '',
  // What they answer to the plant's own fields: { [field key]: value }
  answers: valuesOf(person.answers)
});

/**
 * What the form sends of these fields. `answers` is always sent, with only what the form
 * asks today: that is how the server knows it is the form's save.
 * @param {object} value - as the form holds it (personFieldsOf)
 * @param {object[]} fields - the plant's own fields on the person form (useFormSetup('person').fields)
 */
export const personFieldsToSend = (value, fields) => ({
  ...value,
  answers: Object.fromEntries(askedFields(fields).filter(field => field.key in value.answers).map(field => [field.key, value.answers[field.key]]))
});

/** Whether two sets of these fields differ (the order of a list does not count) */
export const personFieldsChanged = (a, b) => ['trades', 'areas', 'lines'].some(field => [...a[field]].sort().join() !== [...b[field]].sort().join())
  || a.reportsTo !== b.reportsTo || a.standIn !== b.standIn || JSON.stringify(a.answers) !== JSON.stringify(b.answers);

function PersonFields({ idPrefix, choices, value, onChange, personId = null, disabled = false }) {
  const { t } = useTranslation('admin');
  const terms = usePlantTerms();
  const localName = useLocalName();
  const set = changes => onChange({ ...value, ...changes });
  // What the plant chose for this form: which of these it shows and needs, and its own fields
  const form = useFormSetup('person');
  const shown = { trades: form.shows('trades'), areas: form.shows('areas'), lines: form.shows('lines'), reportsTo: form.shows('reportsTo'), standIn: form.shows('standIn') };
  const star = key => (form.needs(key) ? ' *' : '');
  // Nobody reports to, or stands in for, themselves
  const others = choices.people.filter(one => one._id !== personId);
  const many = (field, label, options, labelOf) => options.length > 0 && shown[field] && (
    <FormGroup role="group" aria-label={label}>
      <InputLabel as="span">{label}{star(field)}</InputLabel>
      <TagMultiSelect
        options={options}
        selectedValues={value[field]}
        onChange={picked => set({ [field]: picked })}
        getOptionLabel={labelOf}
        getOptionValue={option => option._id}
        placeholder={t('personFields.none')}
        disabled={disabled}
      />
    </FormGroup>
  );
  const one = (field, label, help) => shown[field] && (
    <FormGroup>
      <InputLabel htmlFor={`${idPrefix}-${field}`}>{label}{star(field)}</InputLabel>
      <Select id={`${idPrefix}-${field}`} value={value[field]} onChange={e => set({ [field]: e.target.value })} disabled={disabled}>
        <option value="">{t('personFields.nobody')}</option>
        {others.map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
      </Select>
      <HelperText>{help}</HelperText>
    </FormGroup>
  );

  return (
    <>
      {many('trades', t('personFields.trades'), choices.trades, option => localName(option, 'name'))}
      {many('areas', t('personFields.areas'), choices.areas, option => option.path || localName(option, 'name'))}
      {many('lines', terms.lines, choices.lines, option => localName(option, 'name'))}
      {others.length > 0 && one('reportsTo', t('personFields.reportsTo'), t('personFields.reportsToHelp'))}
      {others.length > 0 && one('standIn', t('personFields.standIn'), t('personFields.standInHelp'))}
      <AnswerInputs fields={form.fields} values={value.answers} onChange={(key, answer) => set({ answers: { ...value.answers, [key]: answer } })} columns={1} disabled={disabled} />
    </>
  );
}

PersonFields.propTypes = {
  // Starts the ids of the two selects, so two forms on one page do not share them
  idPrefix: PropTypes.string.isRequired,
  // What the plant offers (usePersonChoices()): a list with nothing in it shows no field
  choices: PropTypes.shape({
    trades: PropTypes.array.isRequired,
    areas: PropTypes.array.isRequired,
    lines: PropTypes.array.isRequired,
    people: PropTypes.array.isRequired
  }).isRequired,
  // { trades, areas, lines: [id], reportsTo, standIn: id or '', answers } (personFieldsOf)
  value: PropTypes.shape({
    trades: PropTypes.array.isRequired,
    areas: PropTypes.array.isRequired,
    lines: PropTypes.array.isRequired,
    reportsTo: PropTypes.string.isRequired,
    standIn: PropTypes.string.isRequired,
    answers: PropTypes.object.isRequired
  }).isRequired,
  onChange: PropTypes.func.isRequired,
  // The person the form is about, left out of the people they can report to
  personId: PropTypes.string,
  disabled: PropTypes.bool
};

export default PersonFields;
