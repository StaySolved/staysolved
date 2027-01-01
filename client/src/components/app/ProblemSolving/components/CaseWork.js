// client/src/components/app/ProblemSolving/components/CaseWork.js
// The parts of a problem-solving record that are worked: its containment (a temporary fix or
// a hold it points at), its cause (kept here, beside the causes its calls were closed with),
// what was changed, a wait on an outside answer, and its kind's own questions. Saved together.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';

// 6. Custom hooks
import { useList } from '../../../../hooks/useList';
import { useNotifications } from '../../../../hooks/useNotifications';
import { useLocalName } from '../../../../hooks';

// 7. Common components
import { AnswerInputs, Button, DashboardSection, FormGroup, FormRow, Input, InputLabel, SecondaryText, Select, SectionTitle, TextArea } from '../../common';

const CHANGED = ['setting', 'check', 'document', 'other'];
const valuesOf = answers => Object.fromEntries((answers || []).map(answer => [answer.field, answer.value]));

function CaseWork({ record, onSaved }) {
  const { t } = useTranslation('problemSolving');
  const { showNotification } = useNotifications();
  const localName = useLocalName();
  const rootCauses = useList('root_causes');
  const [fixes, setFixes] = useState([]);
  const [holds, setHolds] = useState([]);
  const [form, setForm] = useState(() => ({
    containment: record.containment?.item ? `${record.containment.kind}:${record.containment.item}` : '',
    containmentSays: record.containment?.says || '',
    cause: record.cause?.says || '',
    rootCause: record.cause?.rootCause || '',
    changed: (record.changed || []).map(one => ({ kind: one.kind, says: one.says })),
    waitingOn: record.waitingOn?.what || '',
    answers: valuesOf(record.answers)
  }));
  const set = changes => setForm(prev => ({ ...prev, ...changes }));

  // What it can point at to contain it: the temporary fixes in place and the holds waiting
  useEffect(() => {
    api.lines.getTemporaryFixes(record.line?._id ? { lineId: record.line._id } : {}).then(res => setFixes(res.data?.fixes || [])).catch(() => {});
    api.quality.getIssuesPendingDisposition().then(res => setHolds((res.data?.issues || res.issues || []).filter(issue => issue.hold))).catch(() => {});
  }, [record.line?._id]);

  const save = async () => {
    const [kind, item] = form.containment.split(':');
    try {
      const response = await api.problemSolving.change(record._id, {
        containment: item ? { kind, item, says: form.containmentSays.trim() } : null,
        cause: { says: form.cause.trim(), rootCause: form.rootCause },
        changed: form.changed.filter(one => one.says.trim()).map(one => ({ kind: one.kind, says: one.says.trim() })),
        waitingOn: form.waitingOn.trim(),
        ...(record.fields?.length && { answers: form.answers })
      });
      showNotification({ type: 'success', message: t('record.saved') });
      onSaved(response.data || response);
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'problemSolving:record.failed') });
    }
  };

  return (
    <DashboardSection data-testid="case-work">
      <SectionTitle>{t('record.containment')}</SectionTitle>
      <FormRow columns={2}>
        <FormGroup>
          <InputLabel htmlFor="ps-containment">{t('record.pickContainment')}</InputLabel>
          <Select id="ps-containment" value={form.containment} onChange={e => set({ containment: e.target.value })}>
            <option value="">{t('record.none')}</option>
            <optgroup label={t('record.containedBy.temporary_fix')}>
              {fixes.map(fix => <option key={fix._id} value={`temporary_fix:${fix._id}`}>{`${localName(fix.line, 'name')}: ${fix.description}`}</option>)}
            </optgroup>
            <optgroup label={t('record.containedBy.hold')}>
              {holds.map(hold => <option key={hold.hold} value={`hold:${hold.hold}`}>{`${hold.line ? `${localName(hold.line, 'name')}: ` : ''}${hold.description}`}</option>)}
            </optgroup>
          </Select>
        </FormGroup>
        <FormGroup>
          <InputLabel htmlFor="ps-containment-says">{t('record.saidContainment')}</InputLabel>
          <Input id="ps-containment-says" maxLength={300} value={form.containmentSays} onChange={e => set({ containmentSays: e.target.value })} />
        </FormGroup>
      </FormRow>

      <SectionTitle>{t('record.cause')}</SectionTitle>
      <SecondaryText as="p">{t('record.causeBeside')}</SecondaryText>
      <FormGroup>
        <InputLabel htmlFor="ps-cause">{t('record.causeSays')}</InputLabel>
        <TextArea id="ps-cause" rows={3} maxLength={2000} value={form.cause} onChange={e => set({ cause: e.target.value })} />
      </FormGroup>
      <FormGroup>
        <InputLabel htmlFor="ps-root-cause">{t('record.rootCause')}</InputLabel>
        <Select id="ps-root-cause" value={form.rootCause} onChange={e => set({ rootCause: e.target.value })}>
          <option value="">{t('record.none')}</option>
          {rootCauses.entries.map(entry => <option key={entry.key} value={entry.key}>{rootCauses.nameOf(entry.key)}</option>)}
        </Select>
      </FormGroup>

      <SectionTitle>{t('record.changed')}</SectionTitle>
      {form.changed.map((one, index) => (
        <FormRow key={index} columns={3}>
          <Select aria-label={t('record.changed')} value={one.kind} onChange={e => set({ changed: form.changed.map((was, at) => (at === index ? { ...was, kind: e.target.value } : was)) })}>
            {CHANGED.map(kind => <option key={kind} value={kind}>{t(`record.changedKinds.${kind}`)}</option>)}
          </Select>
          <Input aria-label={t('record.changedSays')} maxLength={300} value={one.says} onChange={e => set({ changed: form.changed.map((was, at) => (at === index ? { ...was, says: e.target.value } : was)) })} />
          <Button type="button" $variant="ghost" $size="sm" onClick={() => set({ changed: form.changed.filter((_, at) => at !== index) })}>{t('record.removeChanged')}</Button>
        </FormRow>
      ))}
      <Button type="button" $variant="outline" $size="sm" onClick={() => set({ changed: [...form.changed, { kind: 'setting', says: '' }] })}>{t('record.addChanged')}</Button>

      <FormGroup>
        <InputLabel htmlFor="ps-waiting">{t('record.waitingOn')}</InputLabel>
        <Input id="ps-waiting" maxLength={300} value={form.waitingOn} onChange={e => set({ waitingOn: e.target.value })} />
      </FormGroup>

      {record.fields?.length > 0 && (
        <>
          <SectionTitle>{t('record.questions')}</SectionTitle>
          <AnswerInputs fields={record.fields} values={form.answers} onChange={(key, value) => set({ answers: { ...form.answers, [key]: value } })} />
        </>
      )}
      <Button type="button" onClick={save}>{t('record.save')}</Button>
    </DashboardSection>
  );
}

CaseWork.propTypes = {
  record: PropTypes.object.isRequired,
  onSaved: PropTypes.func.isRequired
};

export default CaseWork;
