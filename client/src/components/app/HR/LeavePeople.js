// client/src/components/app/HR/LeavePeople.js
// People and leave (HR), for whoever keeps the records: pick a person, then their balances and
// ledger, a correction with one of the plant's reasons, their group and start date, their
// employee record (seen, and changed by whoever may), and their attendance points, each taken
// back only with a reason. What each part shows follows the person's permissions.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { errorMessage } from '../../../i18n/errors';
import { formatDate, formatDay, formatNumber } from '../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../hooks/useList';
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import {
  AnswerInputs, AnswerList, Button, Content, DashboardSection, FormGroup, FormRow, Input, InputLabel, PageContainer, PageTitle, SecondaryText, SectionTitle, Select
} from '../common';

const hours = minutes => formatNumber(Math.round((minutes / 60) * 10) / 10);
const valuesOf = answers => Object.fromEntries((answers || []).map(answer => [answer.field, answer.value]));

function LeavePeople({ user }) {
  const { t } = useTranslation('hr');
  const { showNotification } = useNotifications();
  const types = useList('leave_types');
  const groups = useList('hr_groups');
  const reasons = useList('hr_correction_reasons');
  const kinds = useList('absence_kinds');
  const manages = hasPermission(user, 'MANAGE_LEAVE');
  const editsRecords = hasPermission(user, 'EDIT_HR_RECORDS');
  const seesPoints = hasPermission(user, 'VIEW_ATTENDANCE_POINTS');
  const [people, setPeople] = useState([]);
  const [who, setWho] = useState('');
  const [leave, setLeave] = useState(null);
  const [record, setRecord] = useState(null);
  const [answers, setAnswers] = useState({});
  const [points, setPoints] = useState(null);
  const [fix, setFix] = useState({ type: '', hours: '', reason: '', note: '' });
  const [takeBack, setTakeBack] = useState({});

  useEffect(() => { api.forms.people().then(res => setPeople(res?.data?.people || [])).catch(() => {}); }, []);
  const load = useCallback(async () => {
    if (!who) return;
    const [one, rec, pts] = await Promise.all([api.hr.person(who).catch(() => null), api.hr.record(who).catch(() => null), seesPoints ? api.hr.points(who).catch(() => null) : null]);
    setLeave(one?.data || null);
    setRecord(rec?.data || null);
    setAnswers(valuesOf(rec?.data?.answers));
    setPoints(pts?.data || null);
  }, [who, seesPoints]);
  useEffect(() => { load(); }, [load]);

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

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('people.title')}</PageTitle>
        <FormGroup>
          <InputLabel htmlFor="hr-person">{t('people.pick')}</InputLabel>
          <Select id="hr-person" value={who} onChange={e => setWho(e.target.value)}>
            <option value="">{t('pick')}</option>
            {people.map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
          </Select>
        </FormGroup>

        {leave && (
          <>
            <DashboardSection data-testid="person-balances">
              <SectionTitle>{t('mine.balances')}</SectionTitle>
              {leave.balances.map(one => <p key={one.type}>{`${types.nameOf(one.type)}: ${t('hours', { hours: hours(one.minutes) })}`}</p>)}
              {manages && (
                <FormRow columns={2}>
                  <FormGroup>
                    <InputLabel htmlFor="hr-group">{t('people.group')}</InputLabel>
                    <Select id="hr-group" value={leave.person.hrGroup || ''} onChange={e => run(() => api.hr.setGroup(who, e.target.value))}>
                      <option value="">{t('people.noGroup')}</option>
                      {groups.entries.map(entry => <option key={entry.key} value={entry.key}>{groups.nameOf(entry.key)}</option>)}
                    </Select>
                  </FormGroup>
                  <FormGroup>
                    <InputLabel htmlFor="hr-hired">{t('people.hired')}</InputLabel>
                    <Input id="hr-hired" type="date" onChange={e => e.target.value && run(() => api.hr.setHired(who, e.target.value))} />
                  </FormGroup>
                </FormRow>
              )}
            </DashboardSection>

            {manages && (
              <DashboardSection data-testid="person-correct">
                <SectionTitle>{t('people.correct')}</SectionTitle>
                <FormRow columns={2}>
                  <FormGroup>
                    <InputLabel htmlFor="fix-type">{t('ask.type')}</InputLabel>
                    <Select id="fix-type" value={fix.type} onChange={e => setFix(prev => ({ ...prev, type: e.target.value }))}>
                      <option value="">{t('pick')}</option>
                      {types.entries.filter(entry => entry.extra?.balance).map(entry => <option key={entry.key} value={entry.key}>{types.nameOf(entry.key)}</option>)}
                    </Select>
                  </FormGroup>
                  <FormGroup>
                    <InputLabel htmlFor="fix-hours">{t('people.fixHours')}</InputLabel>
                    <Input id="fix-hours" type="number" step="0.5" value={fix.hours} onChange={e => setFix(prev => ({ ...prev, hours: e.target.value }))} />
                  </FormGroup>
                </FormRow>
                <FormRow columns={2}>
                  <FormGroup>
                    <InputLabel htmlFor="fix-reason">{t('people.reason')}</InputLabel>
                    <Select id="fix-reason" value={fix.reason} onChange={e => setFix(prev => ({ ...prev, reason: e.target.value }))}>
                      <option value="">{t('pick')}</option>
                      {reasons.entries.map(entry => <option key={entry.key} value={entry.key}>{reasons.nameOf(entry.key)}</option>)}
                    </Select>
                  </FormGroup>
                  <FormGroup>
                    <InputLabel htmlFor="fix-note">{t('ask.note')}</InputLabel>
                    <Input id="fix-note" maxLength={500} value={fix.note} onChange={e => setFix(prev => ({ ...prev, note: e.target.value }))} />
                  </FormGroup>
                </FormRow>
                <Button type="button" disabled={!fix.type || !fix.hours || !fix.reason} onClick={() => run(() => api.hr.correct(who, { ...fix, hours: Number(fix.hours) }), () => setFix({ type: '', hours: '', reason: '', note: '' }))}>{t('people.saveCorrection')}</Button>
              </DashboardSection>
            )}

            {record?.fields?.length > 0 && (
              <DashboardSection data-testid="person-record">
                <SectionTitle>{t('people.record')}</SectionTitle>
                {editsRecords ? (
                  <>
                    <AnswerInputs fields={record.fields} values={answers} onChange={(key, value) => setAnswers(prev => ({ ...prev, [key]: value }))} />
                    <Button type="button" onClick={() => run(() => api.hr.saveRecord(who, answers))}>{t('save')}</Button>
                  </>
                ) : <AnswerList answers={record.answers} fields={record.fields} />}
              </DashboardSection>
            )}

            {points && (
              <DashboardSection data-testid="person-points">
                <SectionTitle>{t('points.theirs', { total: formatNumber(points.total) })}</SectionTitle>
                {points.all.map(one => (
                  <div key={one._id}>
                    {`${formatDay(one.day)}: ${kinds.nameOf(one.kind)} · ${formatNumber(one.points)}`}
                    {!one.counts && <SecondaryText>{` (${one.takenBack?.why ? t('points.takenBack', { why: one.takenBack.why }) : t('points.dropped')})`}</SecondaryText>}
                    {one.counts && manages && (
                      <FormRow columns={2}>
                        <Input aria-label={t('points.why')} maxLength={300} value={takeBack[one._id] || ''} onChange={e => setTakeBack(prev => ({ ...prev, [one._id]: e.target.value }))} />
                        <Button type="button" $size="sm" $variant="outline" disabled={!(takeBack[one._id] || '').trim()} onClick={() => run(() => api.hr.takeBackPoint(one._id, takeBack[one._id].trim()))}>{t('points.takeBack')}</Button>
                      </FormRow>
                    )}
                  </div>
                ))}
              </DashboardSection>
            )}

            <DashboardSection data-testid="person-ledger">
              <SectionTitle>{t('mine.ledger')}</SectionTitle>
              <ul>
                {leave.ledger.slice(0, 100).map(line => (
                  <li key={line._id}>{`${formatDate(line.at, 'date')}: ${types.nameOf(line.type)}, ${t(`kinds.${line.kind}`)} ${line.minutes > 0 ? '+' : ''}${hours(line.minutes)}${line.reason ? ` · ${reasons.nameOf(line.reason)}` : ''}${line.note ? ` · ${line.note}` : ''}`}</li>
                ))}
              </ul>
            </DashboardSection>
          </>
        )}
      </Content>
    </PageContainer>
  );
}

LeavePeople.propTypes = {
  user: PropTypes.object
};

export default LeavePeople;
