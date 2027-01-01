// client/src/components/app/Launches/LaunchRecord.js
// One launch, on one page to work it and to print it (/launches/:id): what it covers, its two
// days (the first kept, each move with why), its stages (components/StageCard.js), its open
// points (actions), its trial runs with what each taught, its documents, everyone's comments,
// what happened, and putting it on hold, cancelling it or making it active again.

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
import { Badge, Button, ButtonGroup, Content, DashboardSection, EmptyState, FormGroup, FormRow, Input, InputLabel, LoadingSpinner, PageContainer, PageTitle, SecondaryText, SectionTitle } from '../common';

// 9. Local/child components
import ActionCard from '../Actions/ActionCard';
import { ACTION_STEPS } from '../Actions/NewAction';
import StageCard from './components/StageCard';

const NoPrint = styled.div`
  @media print { display: none; }
`;
const STATE_BADGE = { active: 'info', on_hold: 'warning', cancelled: 'neutral', released: 'success' };
const DAYS = ['plantDate', 'customerDate'];
// What a launch covers, and the field each is named by
const COVERS = [['products', 'productName'], ['toolings', 'name'], ['lines', 'name']];

function LaunchRecord({ user }) {
  const { t } = useTranslation('launches');
  const { id } = useParams();
  const { showNotification } = useNotifications();
  const localName = useLocalName();
  const [launch, setLaunch] = useState(null);
  const [missing, setMissing] = useState(false);
  const [people, setPeople] = useState([]);
  const [move, setMove] = useState(null);
  const [state, setState] = useState(null);
  const [comment, setComment] = useState('');
  const [taught, setTaught] = useState({});

  const load = useCallback(async () => {
    try {
      const response = await api.launches.get(id);
      setLaunch(response.data || response);
    } catch (err) {
      setMissing(true);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.forms.people().then(res => setPeople(res?.data?.people || [])).catch(() => {}); }, []);

  if (missing) return <PageContainer><Content><EmptyState titleAs="h1" title={t('record.notFound')} message="" /></Content></PageContainer>;
  if (!launch) return <PageContainer><Content><LoadingSpinner /></Content></PageContainer>;

  const manages = hasPermission(user, 'MANAGE_LAUNCHES');
  const signs = hasPermission(user, 'SIGN_LAUNCH_STAGES');
  const run = async (call, after) => {
    try {
      const response = await call();
      setLaunch(response.data || response);
      if (after) after();
      showNotification({ type: 'success', message: t('record.saved') });
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'launches:record.failed') });
    }
  };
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
  const names = (list, field) => (list || []).map(thing => localName(thing, field)).join(', ');

  return (
    <PageContainer>
      <Content>
        <NoPrint><Link to="/launches">{t('record.back')}</Link></NoPrint>
        <PageTitle>{`${launch.number}: ${launch.title}`}</PageTitle>
        <p>
          <Badge $variant={STATE_BADGE[launch.state] || 'neutral'}>{t(`states.${launch.state}`)}</Badge>{' '}
          <Badge $variant="neutral">{launch.kindName}</Badge>{' '}
          <SecondaryText>{t('record.owner', { name: launch.owner?.name || '' })}{launch.stateWhy ? ` · ${launch.stateWhy}` : ''}</SecondaryText>
        </p>
        <NoPrint>
          <ButtonGroup>
            <Button type="button" $variant="outline" $size="sm" onClick={() => window.print()}><Printer size={14} aria-hidden="true" /> {t('record.print')}</Button>
            {manages && launch.state === 'active' && <Button type="button" $variant="ghost" $size="sm" onClick={() => setState({ state: 'on_hold', why: '' })}>{t('record.hold')}</Button>}
            {manages && ['active', 'on_hold'].includes(launch.state) && <Button type="button" $variant="ghost" $size="sm" onClick={() => setState({ state: 'cancelled', why: '' })}>{t('record.cancelIt')}</Button>}
            {manages && ['on_hold', 'cancelled'].includes(launch.state) && <Button type="button" $variant="ghost" $size="sm" onClick={() => run(() => api.launches.change(launch._id, { state: 'active' }))}>{t('record.activate')}</Button>}
          </ButtonGroup>
          {state && (
            <FormRow columns={2}>
              <FormGroup>
                <InputLabel htmlFor="la-state-why">{t('record.stateWhy')}</InputLabel>
                <Input id="la-state-why" maxLength={500} value={state.why} onChange={e => setState(prev => ({ ...prev, why: e.target.value }))} />
              </FormGroup>
              <Button type="button" disabled={!state.why.trim()} onClick={() => run(() => api.launches.change(launch._id, { state: state.state, why: state.why.trim() }), () => setState(null))}>{t('record.save')}</Button>
            </FormRow>
          )}
        </NoPrint>

        <DashboardSection data-testid="launch-covers">
          <SectionTitle>{t('record.covers')}</SectionTitle>
          {COVERS.filter(([field]) => launch[field]?.length > 0).map(([field, nameField]) => <p key={field}>{`${t(`form.${field}`)}: ${names(launch[field], nameField)}`}</p>)}
          <SectionTitle>{t('record.dates')}</SectionTitle>
          {DAYS.map(field => {
            const day = launch[field] || {};
            return (
              <div key={field} data-day={field}>
                <strong>{t(`record.${field === 'plantDate' ? 'plant' : 'customer'}`)}</strong>{': '}
                {day.date ? formatDay(day.date) : t('record.noDay')}
                {day.moves?.length > 0 && <SecondaryText>{` (${t('record.first', { day: formatDay(day.first) })}; ${day.moves.map(one => `${formatDay(one.to)}: ${one.why}`).join('; ')})`}</SecondaryText>}
                {manages && launch.state !== 'released' && move?.field !== field && <NoPrint><Button type="button" $variant="ghost" $size="sm" onClick={() => setMove({ field, date: '', why: '' })}>{t('record.move')}</Button></NoPrint>}
                {move?.field === field && (
                  <FormRow columns={3}>
                    <Input aria-label={t('record.moveTo')} type="date" value={move.date} onChange={e => setMove(prev => ({ ...prev, date: e.target.value }))} />
                    <Input aria-label={t('record.why')} maxLength={300} value={move.why} onChange={e => setMove(prev => ({ ...prev, why: e.target.value }))} />
                    <Button type="button" disabled={!move.date} onClick={() => run(() => api.launches.change(launch._id, { [field]: { date: move.date, why: move.why.trim() } }), () => setMove(null))}>{t('record.save')}</Button>
                  </FormRow>
                )}
              </div>
            );
          })}
        </DashboardSection>

        <SectionTitle>{t('record.stages')}</SectionTitle>
        {launch.stages.map((stage, index) => (
          <StageCard key={stage._id} launch={launch} stage={stage} index={index} mayWork={manages || signs} maySign={signs} mayRunAgain={manages} onChanged={setLaunch} />
        ))}

        <DashboardSection data-testid="launch-points">
          <SectionTitle>{t('record.actions')}</SectionTitle>
          {(launch.actions || []).map(action => <ActionCard key={action._id} action={action} me={user?.id} canManage={manages} people={people} onAct={act} />)}
        </DashboardSection>

        <DashboardSection data-testid="launch-trials">
          <SectionTitle>{t('record.trials')}</SectionTitle>
          {(launch.trials || []).length === 0 && <SecondaryText as="p">{t('record.noTrials')}</SecondaryText>}
          {(launch.trials || []).map(trial => (
            <div key={trial._id} data-trial={trial._id}>
              <p>{`${trial.line ? localName(trial.line, 'name') : ''} · ${formatDate(trial.startedAt, 'dateTime')}`}</p>
              <ul>{(trial.learned || []).map((one, at) => <li key={at}>{`${one.says} (${one.by?.name || ''})`}</li>)}</ul>
              <NoPrint>
                <FormRow columns={2}>
                  <Input aria-label={t('record.learnedSays')} maxLength={1000} value={taught[trial._id] || ''} onChange={e => setTaught(prev => ({ ...prev, [trial._id]: e.target.value }))} />
                  <Button type="button" $size="sm" disabled={!(taught[trial._id] || '').trim()} onClick={() => run(() => api.launches.learned(launch._id, trial._id, taught[trial._id].trim()), () => setTaught(prev => ({ ...prev, [trial._id]: '' })))}>{t('record.learn')}</Button>
                </FormRow>
              </NoPrint>
            </div>
          ))}
        </DashboardSection>

        {(launch.documents || []).length > 0 && (
          <DashboardSection data-testid="launch-documents">
            <SectionTitle>{t('record.documents')}</SectionTitle>
            <ul>{launch.documents.map(doc => <li key={doc._id}>{`${doc.title} (v${doc.version})`}</li>)}</ul>
          </DashboardSection>
        )}

        <DashboardSection data-testid="launch-comments">
          <SectionTitle>{t('record.comments')}</SectionTitle>
          <ul>{(launch.comments || []).map((one, at) => <li key={at}>{`${formatDate(one.at, 'dateTime')}, ${one.by?.name || ''}: ${one.says}`}</li>)}</ul>
          <NoPrint>
            <FormRow columns={2}>
              <Input aria-label={t('record.comment')} maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} />
              <Button type="button" $size="sm" disabled={!comment.trim()} onClick={() => run(() => api.launches.comment(launch._id, comment.trim()), () => setComment(''))}>{t('record.say')}</Button>
            </FormRow>
          </NoPrint>
        </DashboardSection>

        <DashboardSection data-testid="launch-history">
          <SectionTitle>{t('record.history')}</SectionTitle>
          <ul>{(launch.history || []).map((line, at) => <li key={at}>{`${formatDate(line.at, 'dateTime')}${line.by?.name ? `, ${line.by.name}` : ''}: ${line.says}`}</li>)}</ul>
        </DashboardSection>
      </Content>
    </PageContainer>
  );
}

LaunchRecord.propTypes = {
  user: PropTypes.object
};

export default LaunchRecord;
