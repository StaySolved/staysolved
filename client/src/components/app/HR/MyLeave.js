// client/src/components/app/HR/MyLeave.js
// My leave (HR, the server's routes/hr.js): what I have of each leave type, asking for time off
// (seeing first what it costs, what I will have that day and who of my crew or trade is off),
// my requests (called off where I may), my attendance points and where each came from, my own
// record, my ledger, and the time off waiting for me to answer.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { formatDate, formatDay, formatNumber } from '../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../hooks/useList';
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import {
  AnswerList, Badge, Button, ButtonGroup, Content, DashboardSection, FormGroup, FormRow, Input, InputLabel, PageContainer, PageTitle, SecondaryText, SectionTitle, Select
} from '../common';

const hours = minutes => formatNumber(Math.round((minutes / 60) * 10) / 10);
const EMPTY = { type: '', from: '', to: '', hours: '', note: '' };
const STATE_BADGE = { asked: 'warning', approved: 'success', refused: 'error', cancel_asked: 'warning', cancelled: 'neutral' };

function MyLeave({ user }) {
  const { t } = useTranslation('hr');
  const { showNotification } = useNotifications();
  const types = useList('leave_types');
  const kinds = useList('absence_kinds');
  const [mine, setMine] = useState(null);
  const [requests, setRequests] = useState({ own: [], toAnswer: [] });
  const [points, setPoints] = useState(null);
  const [record, setRecord] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [seen, setSeen] = useState(null);
  const [answering, setAnswering] = useState({});

  const load = useCallback(async () => {
    const [me, leave, pts, rec] = await Promise.all([
      api.hr.me().catch(() => null), api.hr.leave().catch(() => null), api.hr.myPoints().catch(() => null), api.hr.record(user?.id).catch(() => null)
    ]);
    setMine(me?.data || { balances: [], ledger: [] });
    setRequests(leave?.data || { own: [], toAnswer: [] });
    setPoints(pts?.data || null);
    setRecord(rec?.data || null);
  }, [user?.id]);
  useEffect(() => { load(); }, [load]);

  // What asking would look like, as the form changes
  useEffect(() => {
    if (!form.type || !form.from) { setSeen(null); return undefined; }
    let cancelled = false;
    api.hr.preview({ type: form.type, from: form.from, to: form.to || form.from, ...(form.hours && { hours: Number(form.hours) }) })
      .then((res) => { if (!cancelled) setSeen({ ...res.data, problem: '' }); })
      .catch((err) => { if (!cancelled) setSeen({ problem: errorMessage(err, 'hr:ask.failed') }); });
    return () => { cancelled = true; };
  }, [form.type, form.from, form.to, form.hours]);

  const run = async (call, done) => {
    try {
      await call();
      showNotification({ type: 'success', message: t('saved') });
      if (done) done();
      await load();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'hr:failed') });
    }
  };
  const set = changes => setForm(prev => ({ ...prev, ...changes }));
  const typeName = key => types.nameOf(key);

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('mine.title')}</PageTitle>

        {requests.toAnswer.length > 0 && (
          <DashboardSection data-testid="leave-to-answer">
            <SectionTitle>{t('answer.title', { count: requests.toAnswer.length })}</SectionTitle>
            {requests.toAnswer.map(one => (
              <div key={one._id} data-request={one._id}>
                <p>
                  <strong>{one.person?.name}</strong>{' '}
                  {`${typeName(one.type)}: ${formatDay(one.from)}${one.to !== one.from ? ` – ${formatDay(one.to)}` : ''} · ${t('hours', { hours: hours(one.minutes) })}`}
                  {one.state === 'cancel_asked' && <>{' '}<Badge $variant="warning">{t('states.cancel_asked')}</Badge></>}
                </p>
                {one.note && <SecondaryText as="p">{one.note}</SecondaryText>}
                <FormRow columns={2}>
                  <Input aria-label={t('answer.why')} maxLength={300} value={answering[one._id]?.why || ''} onChange={e => setAnswering(prev => ({ ...prev, [one._id]: { ...prev[one._id], why: e.target.value } }))} />
                  <Input aria-label={t('answer.over')} maxLength={300} value={answering[one._id]?.over || ''} onChange={e => setAnswering(prev => ({ ...prev, [one._id]: { ...prev[one._id], over: e.target.value } }))} />
                </FormRow>
                <ButtonGroup>
                  <Button type="button" $size="sm" onClick={() => run(() => api.hr.answer(one._id, { said: 'approved', ...(answering[one._id]?.over && { over: answering[one._id].over }) }))}>{t('answer.approve')}</Button>
                  <Button type="button" $size="sm" $variant="outline" disabled={!(answering[one._id]?.why || '').trim()} onClick={() => run(() => api.hr.answer(one._id, { said: 'refused', why: answering[one._id].why.trim() }))}>{t('answer.refuse')}</Button>
                </ButtonGroup>
              </div>
            ))}
          </DashboardSection>
        )}

        <DashboardSection data-testid="my-balances">
          <SectionTitle>{t('mine.balances')}</SectionTitle>
          {(mine?.balances || []).map(one => <p key={one.type}>{`${typeName(one.type)}: ${t('hours', { hours: hours(one.minutes) })}`}</p>)}
        </DashboardSection>

        <DashboardSection data-testid="ask-leave">
          <SectionTitle>{t('ask.title')}</SectionTitle>
          <FormRow columns={2}>
            <FormGroup>
              <InputLabel htmlFor="ask-type">{t('ask.type')}</InputLabel>
              <Select id="ask-type" value={form.type} onChange={e => set({ type: e.target.value })}>
                <option value="">{t('pick')}</option>
                {types.entries.map(entry => <option key={entry.key} value={entry.key}>{types.nameOf(entry.key)}</option>)}
              </Select>
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor="ask-hours">{t('ask.hours')}</InputLabel>
              <Input id="ask-hours" type="number" min="0" step="0.5" value={form.hours} onChange={e => set({ hours: e.target.value })} />
            </FormGroup>
          </FormRow>
          <FormRow columns={2}>
            <FormGroup>
              <InputLabel htmlFor="ask-from">{t('ask.from')}</InputLabel>
              <Input id="ask-from" type="date" value={form.from} onChange={e => set({ from: e.target.value })} />
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor="ask-to">{t('ask.to')}</InputLabel>
              <Input id="ask-to" type="date" value={form.to} onChange={e => set({ to: e.target.value })} />
            </FormGroup>
          </FormRow>
          <FormGroup>
            <InputLabel htmlFor="ask-note">{t('ask.note')}</InputLabel>
            <Input id="ask-note" maxLength={500} value={form.note} onChange={e => set({ note: e.target.value })} />
          </FormGroup>
          {seen && (
            <SecondaryText as="p" data-testid="ask-seen">
              {seen.problem || [
                t('ask.costs', { hours: hours(seen.minutes) }),
                seen.balanceThen !== null && seen.balanceThen !== undefined ? t('ask.then', { hours: hours(seen.balanceThen) }) : null,
                seen.others?.people?.length ? t('ask.others', { names: seen.others.people.join(', ') }) : t('ask.nobodyOff')
              ].filter(Boolean).join(' · ')}
            </SecondaryText>
          )}
          <Button type="button" disabled={!form.type || !form.from || Boolean(seen?.problem)} onClick={() => run(() => api.hr.ask({ type: form.type, from: form.from, to: form.to || form.from, note: form.note.trim(), ...(form.hours && { hours: Number(form.hours) }) }), () => { setForm(EMPTY); setSeen(null); })}>{t('ask.send')}</Button>
        </DashboardSection>

        <DashboardSection data-testid="my-requests">
          <SectionTitle>{t('mine.requests')}</SectionTitle>
          {requests.own.length === 0 && <SecondaryText as="p">{t('mine.noRequests')}</SecondaryText>}
          {requests.own.map(one => (
            <p key={one._id} data-request={one._id}>
              {`${typeName(one.type)}: ${formatDay(one.from)}${one.to !== one.from ? ` – ${formatDay(one.to)}` : ''} · ${t('hours', { hours: hours(one.minutes) })} `}
              <Badge $variant={STATE_BADGE[one.state] || 'neutral'}>{t(`states.${one.state}`)}</Badge>
              {['asked', 'approved'].includes(one.state) && <>{' '}<Button type="button" $size="sm" $variant="ghost" onClick={() => run(() => api.hr.cancel(one._id, ''))}>{t('mine.cancel')}</Button></>}
            </p>
          ))}
        </DashboardSection>

        {points && points.all?.length > 0 && (
          <DashboardSection data-testid="my-points">
            <SectionTitle>{t('points.mine', { total: formatNumber(points.total) })}</SectionTitle>
            <ul>
              {points.all.map(one => (
                <li key={one._id}>{`${formatDay(one.day)}: ${kinds.nameOf(one.kind)} · ${formatNumber(one.points)}`}{one.counts ? '' : ` (${one.takenBack?.why ? t('points.takenBack', { why: one.takenBack.why }) : t('points.dropped')})`}</li>
              ))}
            </ul>
          </DashboardSection>
        )}

        {record?.fields?.length > 0 && (
          <DashboardSection data-testid="my-record">
            <SectionTitle>{t('mine.record')}</SectionTitle>
            <AnswerList answers={record.answers} fields={record.fields} />
          </DashboardSection>
        )}

        <DashboardSection data-testid="my-ledger">
          <SectionTitle>{t('mine.ledger')}</SectionTitle>
          <ul>
            {(mine?.ledger || []).slice(0, 50).map(line => (
              <li key={line._id}>{`${formatDate(line.at, 'date')}: ${typeName(line.type)}, ${t(`kinds.${line.kind}`)} ${line.minutes > 0 ? '+' : ''}${hours(line.minutes)}${line.note ? ` · ${line.note}` : ''}`}</li>
            ))}
          </ul>
        </DashboardSection>
      </Content>
    </PageContainer>
  );
}

MyLeave.propTypes = {
  user: PropTypes.object
};

export default MyLeave;
