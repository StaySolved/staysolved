// client/src/components/app/Launches/components/KindsSetup.js
// The kinds of launch (the plant's list "launch_kinds"), for whoever manages launches: each
// kind's stages in order, each with what is to be ready (a line each), and the functions that
// sign each stage. A launch takes its kind's stages when it is opened. Kinds are added and
// renamed in Plant Settings > Lists, as are the functions.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';

// 6. Custom hooks
import { loadLists, useList } from '../../../../hooks/useList';
import { useNotifications } from '../../../../hooks/useNotifications';

// 7. Common components
import { Button, DashboardSection, FormGroup, FormRow, Input, InputLabel, SecondaryText, SectionTitle, SimpleCheckbox, TextArea } from '../../common';

const KIND_LIST = 'launch_kinds';

function KindForm({ entry, name, functions }) {
  const { t } = useTranslation('launches');
  const { showNotification } = useNotifications();
  const [stages, setStages] = useState(() => (entry.extra?.stages || []).map(stage => ({ key: stage.key, name: stage.name, lines: (stage.lines || []).join('\n') })));
  const [signers, setSigners] = useState(entry.extra?.functions || []);
  const setStage = (index, changes) => setStages(prev => prev.map((stage, at) => (at === index ? { ...stage, ...changes } : stage)));
  const save = async () => {
    try {
      await api.lists.changeEntry(KIND_LIST, entry._id, { extra: {
        stages: stages.filter(stage => stage.name.trim()).map(stage => ({ key: stage.key, name: stage.name.trim(), lines: stage.lines.split('\n').map(line => line.trim()).filter(Boolean) })),
        functions: signers
      } });
      showNotification({ type: 'success', message: t('record.saved') });
      await loadLists(true);
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'launches:record.failed') });
    }
  };
  return (
    <DashboardSection data-kind={entry.key}>
      <SectionTitle>{name}</SectionTitle>
      {stages.map((stage, index) => (
        <FormRow key={index} columns={3}>
          <FormGroup>
            <InputLabel htmlFor={`stage-${entry.key}-${index}`}>{t('kinds.stage', { number: index + 1 })}</InputLabel>
            <Input id={`stage-${entry.key}-${index}`} maxLength={80} value={stage.name} onChange={e => setStage(index, { name: e.target.value })} />
          </FormGroup>
          <FormGroup>
            <InputLabel htmlFor={`stage-lines-${entry.key}-${index}`}>{t('kinds.lines')}</InputLabel>
            <TextArea id={`stage-lines-${entry.key}-${index}`} rows={3} value={stage.lines} onChange={e => setStage(index, { lines: e.target.value })} />
          </FormGroup>
          <Button type="button" $variant="ghost" $size="sm" disabled={stages.length < 2} onClick={() => setStages(prev => prev.filter((_, at) => at !== index))}>{t('kinds.remove')}</Button>
        </FormRow>
      ))}
      <Button type="button" $variant="outline" $size="sm" onClick={() => setStages(prev => [...prev, { key: '', name: '', lines: '' }])}>{t('kinds.addStage')}</Button>
      <SecondaryText as="p">{t('kinds.signers')}</SecondaryText>
      {functions.entries.map(one => (
        <SimpleCheckbox key={one.key}>
          <input type="checkbox" checked={signers.includes(one.key)} onChange={e => setSigners(prev => (e.target.checked ? [...prev, one.key] : prev.filter(key => key !== one.key)))} />
          {functions.nameOf(one.key)}
        </SimpleCheckbox>
      ))}
      <Button type="button" disabled={!signers.length || !stages.some(stage => stage.name.trim())} onClick={save}>{t('record.save')}</Button>
    </DashboardSection>
  );
}

KindForm.propTypes = {
  entry: PropTypes.object.isRequired,
  name: PropTypes.string.isRequired,
  functions: PropTypes.object.isRequired
};

function KindsSetup() {
  const { t } = useTranslation('launches');
  const kinds = useList(KIND_LIST);
  const functions = useList('launch_functions');
  // (read again here: a kind's stages may have changed since the app read the lists)
  useEffect(() => { loadLists(true); }, []);
  return (
    <div data-testid="launch-kinds">
      <SecondaryText as="p">{t('kinds.about')}</SecondaryText>
      {kinds.entries.map(entry => <KindForm key={`${entry._id}-${JSON.stringify(entry.extra || {})}`} entry={entry} name={kinds.nameOf(entry.key)} functions={functions} />)}
    </div>
  );
}

export default KindsSetup;
