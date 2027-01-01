// client/src/components/app/ProblemSolving/ProblemCase.js
// One problem-solving record, on one page to work it and to print it (/problem-solving/:id):
// its steps and their days, the calls it covers with the cause each was closed with, what is
// worked on it (components/CaseWork.js), its actions, what happened, and closing it,
// which someone other than its owner does once its cause is said and its actions are done.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { errorMessage } from '../../../i18n/errors';
import { formatDate, formatDay } from '../../../i18n/format';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { useLocalName } from '../../../hooks';

// 7. Common components
import { Badge, Button, Content, DashboardSection, EmptyState, FormGroup, Input, InputLabel, LoadingSpinner, PageContainer, PageTitle, SecondaryText, SectionTitle } from '../common';

// 9. Local/child components
import ActionCard from '../Actions/ActionCard';
import NewAction, { ACTION_STEPS } from '../Actions/NewAction';
import CaseWork from './components/CaseWork';

const NoPrint = styled.div`
  @media print { display: none; }
`;
const STEPS = ['contain', 'cause', 'close'];

function ProblemCase({ user }) {
  const { t } = useTranslation('problemSolving');
  const { id } = useParams();
  const { showNotification } = useNotifications();
  const localName = useLocalName();
  const [record, setRecord] = useState(null);
  const [missing, setMissing] = useState(false);
  const [people, setPeople] = useState([]);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await api.problemSolving.get(id);
      setRecord(response.data || response);
    } catch (err) {
      setMissing(true);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.forms.people().then(res => setPeople(res?.data?.people || [])).catch(() => {}); }, []);

  if (missing) return <PageContainer><Content><EmptyState titleAs="h1" title={t('record.notFound')} message="" /></Content></PageContainer>;
  if (!record) return <PageContainer><Content><LoadingSpinner /></Content></PageContainer>;

  const manages = hasPermission(user, 'MANAGE_PROBLEM_SOLVING');
  const isOwner = String(record.owner?.person) === String(user?.id);
  const works = manages || isOwner || (record.team || []).some(member => String(member.person) === String(user?.id));
  const mayClose = record.state === 'open' && !isOwner && (manages || hasPermission(user, 'OPEN_PROBLEM_SOLVING'));
  const act = async (action, step, body) => {
    try {
      await ACTION_STEPS[step](action._id, body);
      if (step !== 'open') await load();
      return true;
    } catch (err) {
      if (step !== 'open') showNotification({ type: 'error', message: errorMessage(err, 'issues:actions.failed') });
      return false;
    }
  };
  const close = async () => {
    try {
      const response = await api.problemSolving.close(record._id, note.trim());
      setRecord(response.data || response);
      showNotification({ type: 'success', message: t('record.saved') });
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'problemSolving:record.failed') });
    }
  };

  return (
    <PageContainer>
      <Content>
        <NoPrint><Link to="/problem-solving">{t('record.back')}</Link></NoPrint>
        <PageTitle>{`${record.number}: ${record.title}`}</PageTitle>
        <p>
          <Badge $variant={record.state === 'open' ? 'info' : 'success'}>{t(`record.state.${record.state}`)}</Badge>{' '}
          <Badge $variant="neutral">{localName({ name: record.kindName, names: record.kindNames }, 'name')}</Badge>{' '}
          <SecondaryText>{[
            t('record.owner', { name: record.owner?.name || '' }),
            record.problem ? localName(record.problem, 'problemName') : null,
            record.line ? localName(record.line, 'name') : null,
            record.source !== 'floor' ? [t(`form.sources.${record.source}`), record.from].filter(Boolean).join(': ') : null
          ].filter(Boolean).join(' · ')}</SecondaryText>
        </p>
        <NoPrint>
          <Button type="button" $variant="outline" $size="sm" onClick={() => window.print()}><Printer size={14} aria-hidden="true" /> {t('record.print')}</Button>
        </NoPrint>

        <DashboardSection data-testid="case-steps">
          <SectionTitle>{t('record.steps')}</SectionTitle>
          {STEPS.map(step => {
            const at = record.steps?.[step] || {};
            return (
              <p key={step} data-step={step}>
                <strong>{t(`record.stepNames.${step}`)}</strong>{': '}
                {at.doneAt ? t('record.done', { day: formatDay(at.doneAt, 'longDate') }) : at.due ? t('record.due', { day: formatDay(at.due, 'longDate') }) : t('record.noDay')}
                {at.late && <>{' '}<Badge $variant="error">{t('record.late')}</Badge></>}
              </p>
            );
          })}
          {record.team?.length > 0 && <SecondaryText as="p">{`${t('record.team')}: ${record.team.map(member => member.name).join(', ')}`}</SecondaryText>}
        </DashboardSection>

        <DashboardSection data-testid="case-calls">
          <SectionTitle>{t('record.calls')}</SectionTitle>
          {record.callsShown?.length === 0 && <SecondaryText as="p">{t('record.noCalls')}</SecondaryText>}
          <ul>
            {(record.callsShown || []).map(call => (
              <li key={call._id}>
                {`${formatDate(call.createdAt, 'dateTime')}, ${call.line ? localName(call.line, 'name') : ''}: ${call.description}`}
                {' '}<SecondaryText>{call.cause ? t('record.callCause', { cause: call.cause }) : t('record.callOpen')}</SecondaryText>
              </li>
            ))}
          </ul>
          {(record.cause?.says || record.rootCauseName) && <p><strong>{t('record.cause')}</strong>{`: ${[record.cause?.says, record.rootCauseName].filter(Boolean).join(' · ')}`}</p>}
        </DashboardSection>

        {works && record.state === 'open' ? <CaseWork record={record} onSaved={setRecord} /> : (
          <DashboardSection data-testid="case-said">
            {record.containment?.kind && <p><strong>{t('record.containment')}</strong>{`: ${t(`record.containedBy.${record.containment.kind}`)}${record.containment.says ? `, ${record.containment.says}` : ''}`}</p>}
            {(record.changed || []).length > 0 && <p><strong>{t('record.changed')}</strong>{`: ${record.changed.map(one => `${t(`record.changedKinds.${one.kind}`)}: ${one.says}`).join('; ')}`}</p>}
          </DashboardSection>
        )}

        <DashboardSection data-testid="case-actions">
          <SectionTitle>{t('record.actions')}</SectionTitle>
          {(record.actions || []).map(action => <ActionCard key={action._id} action={action} me={user?.id} canManage={manages} people={people} onAct={act} />)}
          {works && record.state === 'open' && <NoPrint><NewAction about={{ kind: 'problem_solving', item: record._id }} canManage={manages} people={people} me={user?.id} onAdded={load} /></NoPrint>}
        </DashboardSection>

        {record.state === 'closed' && (
          <DashboardSection data-testid="case-closed">
            <p>{t('record.closed', { name: record.closed?.confirmedBy?.name || '', when: formatDate(record.closed?.at, 'dateTime') })}{record.closed?.note ? `: ${record.closed.note}` : ''}</p>
            {record.cameBack !== null && <p>{t('record.cameBack', { count: record.cameBack })}</p>}
          </DashboardSection>
        )}
        {record.reopened?.length > 0 && <SecondaryText as="p">{t('record.reopened', { count: record.reopened.length })}</SecondaryText>}

        {mayClose && (
          <NoPrint>
            <DashboardSection data-testid="case-close">
              <SecondaryText as="p">{t('record.closeWhy')}</SecondaryText>
              <FormGroup>
                <InputLabel htmlFor="ps-close-note">{t('record.closeNote')}</InputLabel>
                <Input id="ps-close-note" maxLength={1000} value={note} onChange={e => setNote(e.target.value)} />
              </FormGroup>
              <Button type="button" onClick={close}>{t('record.close')}</Button>
            </DashboardSection>
          </NoPrint>
        )}

        <DashboardSection data-testid="case-history">
          <SectionTitle>{t('record.history')}</SectionTitle>
          <ul>{(record.history || []).map((line, index) => <li key={index}>{`${formatDate(line.at, 'dateTime')}${line.by?.name ? `, ${line.by.name}` : ''}: ${line.says}`}</li>)}</ul>
        </DashboardSection>
      </Content>
    </PageContainer>
  );
}

ProblemCase.propTypes = {
  user: PropTypes.object
};

export default ProblemCase;
