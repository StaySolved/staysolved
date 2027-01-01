// client/src/components/app/Checks/index.js
// Checks (the server's services/checkService.js): sets of the plant's questions done at a
// place. The page lists the checks a person can start and the ones that are open, the ones
// done lately, and, for whoever manages checks, the plans themselves.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { formatDate, formatDay } from '../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../hooks/useList';

// 7. Common components
import { AnswerList, Badge, Button, Content, DashboardSection, EmptyState, Input, LoadingSpinner, PageContainer, PageTitle, SecondaryText, Tab, TabList } from '../common';

// 9. Local/child components
import DoCheck from './DoCheck';
import CorrectAnswer, { Corrections } from './CorrectAnswer';
import PlanEditor from './PlanEditor';

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const Grow = styled.div`
  flex: 1 1 14rem;
`;

const Missed = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

function Checks({ user, kind = null, title = null, above = null, seed = null, onSeedDone = null, starter = null }) {
  const { t } = useTranslation('issues');
  const kinds = useList('check_kinds');
  const canDo = hasPermission(user, 'DO_CHECKS');
  const canManage = hasPermission(user, 'MANAGE_CHECKS');
  const tabs = ['todo', 'done', ...(canManage ? ['plans'] : [])];

  const [tab, setTab] = useState('todo');
  const [plans, setPlans] = useState(null);
  const [types, setTypes] = useState([]);
  const [open, setOpen] = useState([]);
  const [done, setDone] = useState([]);
  // The check being done, the done one being read, and the plan being written (true: a new one)
  const [doing, setDoing] = useState(null);
  const [reading, setReading] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    try {
      const [planned, opened, finished] = await Promise.all([
        api.checks.plans(canManage, kind), api.checks.list({ state: 'open', ...(kind && { kind }) }), api.checks.list({ closed: 'true', limit: 50, ...(kind && { kind }) })
      ]);
      setPlans(planned.data?.plans || []);
      setTypes(planned.data?.types || []);
      setOpen(opened.data?.checks || []);
      setDone(finished.data?.checks || []);
    } catch (error) {
      setPlans([]);
    }
  }, [canManage, kind]);
  useEffect(() => { load(); }, [load]);
  // A plan handed in to be written (a suggested question added to it, or a new one with it)
  useEffect(() => { if (seed) setEditing(seed); }, [seed]);

  const start = async (plan) => {
    const res = await api.checks.start(plan._id).catch(() => null);
    if (res?.data) { setDoing(res.data); load(); }
  };

  const says = check => `${check.name}${check.place?.name ? `, ${check.place.name}` : ''}`;
  // A period in words: a day, a shift of a day, the week or month that starts on a day, some hours of a day
  const periodSays = (period) => {
    // "Nov 30", as the rest of the page writes a day (it said 11/30/2026)
    const day = formatDay(period.date, 'shortDate');
    if (period.every === 'shift') return t('checks.period.shift', { day, shift: period.shift });
    if (period.every === 'hours') return t('checks.period.hours', { day, from: period.fromHour, to: period.toHour });
    return t(`checks.period.${period.every}`, { day });
  };
  // Why a check was not done in its period, typed per plan
  const [reasons, setReasons] = useState({});
  const sayMissed = async (plan) => {
    const res = await api.checks.missed(plan._id, reasons[plan._id]).catch(() => null);
    if (res) { setReasons(prev => ({ ...prev, [plan._id]: '' })); load(); }
  };
  // What is due comes first
  const weight = plan => (plan.forMe === false ? 0 : 2) + (plan.due || plan.missed ? 1 : 0);
  // What is the person's own role's comes first, and what is due before what is not
  const toDo = (plans || []).filter(plan => plan.isActive !== false).sort((a, b) => weight(b) - weight(a));
  // A plan with a check open at its own place is carried on, not started again
  const openOf = plan => open.find(check => String(check.plan) === String(plan._id) && String(check.place?.item || '') === String(plan.place?.item || ''));

  if (plans === null) return <PageContainer><Content><LoadingSpinner /></Content></PageContainer>;

  return (
    <PageContainer>
      <Content>
        <PageTitle>{title || t('checks.title')}</PageTitle>
        {above}

        {doing && <DoCheck key={doing._id} check={doing} me={user?.id} mayAcceptFirstPiece={hasPermission(user, 'ACCEPT_FIRST_PIECE')} onChanged={(check) => { if (check) setDoing(check); load(); }} onClose={() => { setDoing(null); load(); }} />}
        {editing && (
          <PlanEditor
            key={editing._id || 'new'}
            plan={editing === true ? null : editing}
            types={types}
            kind={kind}
            onSaved={(saved) => { setEditing(null); if (seed && onSeedDone) onSeedDone(saved); load(); }}
            onClose={() => { setEditing(null); if (seed && onSeedDone) onSeedDone(null); }}
          />
        )}

        <TabList role="tablist">
          {tabs.map(one => (
            <Tab key={one} type="button" role="tab" $active={tab === one} aria-selected={tab === one} onClick={() => setTab(one)}>
              {t(`checks.tabs.${one}`)}{one === 'todo' && open.length ? ` (${open.length})` : ''}
            </Tab>
          ))}
        </TabList>

        {tab === 'todo' && (
          <DashboardSection data-testid="checks-todo">
            {/* The checks that are open: started by someone, or asked for by an event */}
            {open.map(check => (
              <Row key={check._id} data-open={check._id}>
                <Grow>
                  <strong>{says(check)}</strong>{' '}
                  <Badge $asWritten $variant="warning">{t('checks.openSince', { when: formatDate(check.startedAt, 'dateTime'), name: check.startedBy?.name || '' })}</Badge>
                  {check.askedBy?.event && <SecondaryText>{t(`checks.askedBy.${check.askedBy.event}`, { says: check.askedBy.says || '' })}</SecondaryText>}
                </Grow>
                {canDo && <Button type="button" $size="sm" onClick={() => setDoing(check)}>{t('checks.carryOn')}</Button>}
              </Row>
            ))}
            {toDo.length === 0 && open.length === 0 && <EmptyState titleAs="h2" title={t('checks.noPlans')} message="" />}
            {toDo.filter(plan => !openOf(plan)).map(plan => (
              <Row key={plan._id} data-plan={plan._id}>
                <Grow>
                  <strong>{plan.name}</strong>{' '}
                  <SecondaryText>{kinds.nameOf(plan.kind)}{plan.place?.name ? `, ${plan.place.name}` : ''}</SecondaryText>
                  {plan.due && <Badge $asWritten $variant="info">{t('checks.due', { period: periodSays(plan.due) })}</Badge>}
                  {plan.when?.event && <SecondaryText>{t(`checks.onEvent.${plan.when.event}`)}</SecondaryText>}
                  {plan.missed && (
                    <Missed data-testid="missed">
                      <SecondaryText>{t('checks.notDone', { period: periodSays(plan.missed) })}</SecondaryText>
                      {canDo && (
                        <>
                          <Input aria-label={t('checks.whyNotDone')} placeholder={t('checks.whyNotDone')} value={reasons[plan._id] || ''} maxLength={300} onChange={event => setReasons(prev => ({ ...prev, [plan._id]: event.target.value }))} />
                          <Button type="button" $variant="outline" $size="sm" disabled={!(reasons[plan._id] || '').trim()} onClick={() => sayMissed(plan)}>{t('checks.keepReason')}</Button>
                        </>
                      )}
                    </Missed>
                  )}
                </Grow>
                {canDo && <Button type="button" $size="sm" onClick={() => start(plan)}>{t('checks.start')}</Button>}
              </Row>
            ))}
          </DashboardSection>
        )}

        {tab === 'done' && (
          <DashboardSection data-testid="checks-done">
            {done.length === 0 && <EmptyState titleAs="h2" title={t('checks.noneDone')} message="" />}
            {done.map(check => (
              <Row key={check._id} data-check={check._id}>
                <Grow>
                  <strong>{says(check)}</strong>{' '}
                  <SecondaryText>{t('checks.doneBy', { name: check.doneBy?.name || '', when: formatDate(check.doneAt, 'dateTime') })}</SecondaryText>
                  {check.result?.failed > 0 && <Badge $variant="warning">{t('checks.failed', { count: check.result.failed })}</Badge>}
                  {check.result?.score != null && <Badge $variant={check.target != null && check.result.score < check.target ? 'warning' : 'success'}>{t('checks.scored', { score: check.result.score })}</Badge>}
                  {check.raised?.kind && <Badge $variant="info">{t(`checks.raised.${check.raised.kind}`)}</Badge>}
                  {check.late && <Badge $variant="warning">{t('checks.late', { reason: check.lateReason || '' })}</Badge>}
                  {check.state === 'missed' && <Badge $asWritten $variant="neutral">{t('checks.missedSays', { period: periodSays(check.period), reason: check.missedReason || '' })}</Badge>}
                  {reading === check._id && <AnswerList answers={check.answers} fields={check.asked} />}
                  {reading === check._id && <Corrections check={check} />}
                  {/* A wrong answer, corrected with why: the original stays on the check */}
                  {reading === check._id && check.state === 'done' && canDo && (
                    <CorrectAnswer check={check} onDone={now => setDone(prev => prev.map(one => (one._id === now?._id ? { ...one, ...now } : one)))} />
                  )}
                </Grow>
                <Button type="button" $variant="outline" $size="sm" onClick={() => setReading(reading === check._id ? null : check._id)}>
                  {reading === check._id ? t('checks.close') : t('checks.read')}
                </Button>
              </Row>
            ))}
          </DashboardSection>
        )}

        {tab === 'plans' && (
          <DashboardSection data-testid="checks-plans">
            <Button type="button" onClick={() => setEditing(starter || true)}>{t('checks.newPlan')}</Button>
            {plans.map(plan => (
              <Row key={plan._id} data-plan={plan._id}>
                <Grow>
                  <strong>{plan.name}</strong>{' '}
                  <SecondaryText>{kinds.nameOf(plan.kind)}{plan.place?.name ? `, ${plan.place.name}` : ''}, {t('checks.asks', { count: plan.fields.filter(field => !field.retired).length })}</SecondaryText>
                  {plan.isActive === false && <Badge $variant="neutral">{t('checks.off')}</Badge>}
                </Grow>
                <Button type="button" $variant="outline" $size="sm" onClick={() => setEditing(plan)}>{t('checks.change')}</Button>
              </Row>
            ))}
          </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

Checks.propTypes = {
  user: PropTypes.object,
  // The one kind of check this page is for (the PM page: 'pm'); every kind without it
  kind: PropTypes.string,
  title: PropTypes.string,
  // Shown above the lists (the PM page puts its suggestions there)
  above: PropTypes.node,
  // A plan to open in the editor as the page shows, and what to do once it is saved or closed
  seed: PropTypes.object,
  // What a new check of this page starts with (an audit's six headings), in place of an empty one
  starter: PropTypes.object,
  onSeedDone: PropTypes.func
};

export default Checks;
