// client/src/components/app/ProblemSolving/components/KindsSetup.js
// The kinds of problem-solving record (the plant's list "problem_solving_kinds"), for whoever
// manages problem solving: how many days each step has (contained, cause found, closed; 0 is no
// day) and the kind's own questions. A record takes its days when it is opened.
// Kinds are added, renamed and ordered in Plant Settings > Lists.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';

// 6. Custom hooks
import { loadLists, useList } from '../../../../hooks/useList';
import { useNotifications } from '../../../../hooks/useNotifications';

// 7. Common components
import { Button, DashboardSection, FieldsEditor, FormGroup, FormRow, Input, InputLabel, SecondaryText, SectionTitle } from '../../common';

const STEPS = ['contain', 'cause', 'close'];
const KIND_LIST = 'problem_solving_kinds';

function KindForm({ entry, name }) {
  const { t } = useTranslation('problemSolving');
  const { showNotification } = useNotifications();
  const [days, setDays] = useState(() => Object.fromEntries(STEPS.map(step => [step, String(entry.extra?.days?.[step] ?? 0)])));
  const [fields, setFields] = useState(entry.extra?.fields || []);
  const save = async () => {
    try {
      await api.lists.changeEntry(KIND_LIST, entry._id, { extra: { days: Object.fromEntries(STEPS.map(step => [step, Number(days[step] || 0)])), fields } });
      showNotification({ type: 'success', message: t('record.saved') });
      await loadLists(true);
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'problemSolving:record.failed') });
    }
  };
  return (
    <DashboardSection data-kind={entry.key}>
      <SectionTitle>{name}</SectionTitle>
      <FormRow columns={3}>
        {STEPS.map(step => (
          <FormGroup key={step}>
            <InputLabel htmlFor={`days-${entry.key}-${step}`}>{t('kinds.days', { step: t(`record.stepNames.${step}`) })}</InputLabel>
            <Input id={`days-${entry.key}-${step}`} type="number" min="0" max="365" value={days[step]} onChange={e => setDays(prev => ({ ...prev, [step]: e.target.value }))} />
          </FormGroup>
        ))}
      </FormRow>
      <SecondaryText as="p">{t('kinds.questions')}</SecondaryText>
      <FieldsEditor fields={fields} onChange={setFields} />
      <Button type="button" onClick={save}>{t('record.save')}</Button>
    </DashboardSection>
  );
}

KindForm.propTypes = {
  // An entry of the list, with its days per step and its questions in extra
  entry: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    key: PropTypes.string.isRequired,
    extra: PropTypes.shape({
      days: PropTypes.objectOf(PropTypes.number),
      fields: PropTypes.array
    })
  }).isRequired,
  name: PropTypes.string
};

function KindsSetup() {
  const { t } = useTranslation('problemSolving');
  const kinds = useList(KIND_LIST);
  // (read again here: a kind's days and questions may have changed since the app read the lists)
  useEffect(() => { loadLists(true); }, []);
  return (
    <div data-testid="kinds-setup">
      <SecondaryText as="p">{t('kinds.about')}</SecondaryText>
      {kinds.entries.map(entry => <KindForm key={`${entry._id}-${JSON.stringify(entry.extra || {})}`} entry={entry} name={kinds.nameOf(entry.key)} />)}
    </div>
  );
}

export default KindsSetup;
