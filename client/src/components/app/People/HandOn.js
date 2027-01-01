// client/src/components/app/People/HandOn.js
// In the window that removes a person: what they still hold (people who report to them,
// people they stand in for, issues in progress they are on) and who takes it. It is handed
// on in the same step as the person is removed, so nothing is left pointing at someone who
// is gone.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 7. Common components
import { FormGroup, InputLabel, Select, HelperText } from '../common';

/** Whether a person holds anything to hand on */
export const holdsSomething = holds => Boolean(holds && (holds.reports || holds.standIns || holds.issues));

function HandOn({ holds, people, value, onChange }) {
  const { t } = useTranslation('admin');
  if (!holdsSomething(holds)) return null;
  const said = [
    holds.reports > 0 && t('handOn.reports', { count: holds.reports }),
    holds.standIns > 0 && t('handOn.standIns', { count: holds.standIns }),
    holds.issues > 0 && t('handOn.issues', { count: holds.issues })
  ].filter(Boolean);
  return (
    <FormGroup data-testid="hand-on">
      <p>{t('handOn.holds', { what: said.join(t('handOn.and')) })}</p>
      <InputLabel htmlFor="hand-on-to">{t('handOn.to')}</InputLabel>
      <Select id="hand-on-to" value={value} onChange={e => onChange(e.target.value)}>
        <option value="">{t('handOn.nobody')}</option>
        {people.map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
      </Select>
      <HelperText>{value ? t('handOn.toHelp') : t('handOn.nobodyHelp')}</HelperText>
    </FormGroup>
  );
}

HandOn.propTypes = {
  // What the person holds: { reports, standIns, issues }; nothing shown while it is all zero
  holds: PropTypes.shape({ reports: PropTypes.number, standIns: PropTypes.number, issues: PropTypes.number }),
  // The people it can go to (without the person being removed)
  people: PropTypes.arrayOf(PropTypes.shape({ _id: PropTypes.string.isRequired, name: PropTypes.string.isRequired })).isRequired,
  // The id of the person picked, or '' for nobody
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired
};

export default HandOn;
