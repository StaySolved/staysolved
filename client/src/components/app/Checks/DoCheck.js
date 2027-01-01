// client/src/components/app/Checks/DoCheck.js
// One check being done (the server's services/checkService.js): its questions, answered a
// few at a time and kept as they are answered, confirmed by a second person where the plan
// asks for one, then finished. A check stays open for the next person.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { valuesOf } from '../../../utils/fields';
import { formatDate } from '../../../i18n/format';
import { hold, newKey, noNetwork } from '../../../utils/outbox';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import { AnswerInputs, Button, ButtonGroup, DashboardSection, FormGroup, Input, InputLabel, MessageBanner, SectionTitle, SecondaryText, Select } from '../common';

function DoCheck({ check, me, mayAcceptFirstPiece = true, onChanged, onClose }) {
  const { t } = useTranslation('issues');
  const { showNotification } = useNotifications();
  // What is on the screen: the answers kept, and what was changed since
  const [values, setValues] = useState(valuesOf(check.answers));
  const [changed, setChanged] = useState({});
  // What the person adds beside an answer (an audit's comment), and which of them changed
  const [notes, setNotes] = useState(Object.fromEntries((check.answers || []).filter(answer => answer.note).map(answer => [answer.field, answer.note])));
  const [noted, setNoted] = useState({});
  const note = (key, words) => { setNotes(prev => ({ ...prev, [key]: words })); setNoted(prev => ({ ...prev, [key]: words })); };
  const [busy, setBusy] = useState(false);
  // Finished after its period ended: the server asks why, and the reason goes with the finish
  const [late, setLate] = useState(null);

  // The gauges the plant calibrates: a check names the one it used, and says when it is overdue
  const [gauges, setGauges] = useState([]);
  useEffect(() => {
    let active = true;
    if (check.kind !== 'calibration') api.checks.gauges().then((res) => { if (active) setGauges(res?.data?.gauges || []); }).catch(() => {});
    return () => { active = false; };
  }, [check.kind]);

  const put = (key, value) => {
    setValues(prev => ({ ...prev, [key]: value }));
    setChanged(prev => ({ ...prev, [key]: value }));
  };

  // One step; the check as the server holds it comes back and the page is told. held: what
  // to keep on this device where the server cannot be reached (the answers, or the finish)
  const run = async (call, done, held = null) => {
    setBusy(true);
    try {
      const res = await call();
      setChanged({});
      setNoted({});
      onChanged(res?.data);
      if (done) done(res?.data);
    } catch (error) {
      const { closes, ...keep } = held || {};
      if (held && noNetwork(error) && me && hold({ ...keep, by: me, kind: 'answers', title: check.name }).held) {
        setChanged({});
        setNoted({});
        showNotification({ type: 'warning', message: t('checks.held') });
        // (a finish held: the check is done here, and goes to the server when it answers)
        if (closes) onClose();
      } else if (error?.data?.details?.reason === 'CHECK_LATE') setLate(prev => (prev === null ? '' : prev));
      else showNotification({ type: 'error', message: errorMessage(error, 'issues:checks.failed_save') });
    } finally {
      setBusy(false);
    }
  };

  // A checklist's steps: one that comes after others waits for them, and a step can be
  // started so the time it took is known beside the time it was expected to
  const given = key => values[key] !== undefined && values[key] !== null && values[key] !== '';
  const nameOf = key => (check.asked.find(field => field.key === key) || {}).name || key;
  const waits = Object.fromEntries(check.asked
    .map(field => [field.key, (field.after || []).filter(first => check.asked.some(one => one.key === first) && !given(first))])
    .filter(([, first]) => first.length)
    .map(([key, first]) => [key, t('checks.steps.after', { steps: first.map(nameOf).join(', ') })]));
  const answerOf = key => (check.answers || []).find(answer => answer.field === key);
  const minutesBetween = (from, to) => Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000));
  const step = (field) => {
    if (!field.minutes && !check.started?.[field.key]) return null;
    const began = check.started?.[field.key];
    const kept = answerOf(field.key);
    return (
      <SecondaryText data-step={field.key}>
        {field.minutes ? t('checks.steps.expected', { minutes: field.minutes }) : ''}
        {began && kept ? ` ${t('checks.steps.took', { minutes: minutesBetween(began.at, kept.at) })}` : ''}
        {began && !kept ? ` ${t('checks.steps.startedAt', { time: formatDate(began.at, 'time'), name: began.by?.name || '' })}` : ''}
        {!began && !kept && !waits[field.key] && (
          <>
            {' '}
            <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => run(() => api.checks.startStep(check._id, field.key))}>{t('checks.steps.start')}</Button>
          </>
        )}
      </SecondaryText>
    );
  };

  const second = check.secondPerson || {};
  // The second person is someone who did not answer it
  const answeredIt = String(check.startedBy?.person) === String(me) || (check.answers || []).some(answer => String(answer.by) === String(me));

  return (
    <DashboardSection data-testid="do-check">
      <SectionTitle>{check.name}</SectionTitle>
      {check.place?.name && <SecondaryText>{t('checks.at', { place: check.place.name })}</SecondaryText>}
      {check.needs && <SecondaryText data-testid="needs">{t('checks.bring', { needs: check.needs })}</SecondaryText>}
      {gauges.length > 0 && (
        <FormGroup>
          <InputLabel htmlFor={`gauge-${check._id}`}>{t('checks.gauge')}</InputLabel>
          <Select id={`gauge-${check._id}`} value={check.gauge?.item ? String(check.gauge.item) : ''} disabled={busy} onChange={e => run(() => api.checks.useGauge(check._id, e.target.value || null))}>
            <option value="">{t('checks.noGauge')}</option>
            {gauges.map(gauge => <option key={gauge._id} value={gauge._id}>{gauge.name}</option>)}
          </Select>
        </FormGroup>
      )}
      {check.gauge?.overdue && (
        <MessageBanner $variant="warning" role="status" data-testid="gauge-overdue">
          {check.gauge.lastCalibrated
            ? t('checks.gaugeOverdue', { name: check.gauge.name, date: formatDate(check.gauge.lastCalibrated) })
            : t('checks.gaugeNeverCalibrated', { name: check.gauge.name })}
        </MessageBanner>
      )}
      <AnswerInputs
        fields={check.asked}
        values={values}
        onChange={put}
        columns={1}
        disabled={busy}
        notes={notes}
        onNote={note}
        waits={waits}
        under={step}
        onPhoto={file => api.checks.photo(check._id, file).then(res => res?.data?.path || null).catch((error) => {
          showNotification({ type: 'error', message: errorMessage(error, 'issues:checks.failed_save') });
          return null;
        })}
      />
      {check.firstPiece && (
        <SecondaryText data-testid="first-piece">{t(mayAcceptFirstPiece ? 'checks.firstPieceSays' : 'checks.firstPieceNotYours')}</SecondaryText>
      )}
      {second.needed && (
        <SecondaryText data-testid="second-person">
          {second.at ? t('checks.confirmedBy', { name: second.by?.name || '' }) : t('checks.needsSecond')}
        </SecondaryText>
      )}
      {late !== null && (
        <FormGroup data-testid="late-reason">
          <InputLabel>{t('checks.whyLate')}</InputLabel>
          <Input value={late} maxLength={300} disabled={busy} onChange={event => setLate(event.target.value)} />
        </FormGroup>
      )}
      <ButtonGroup>
        <Button type="button" $variant="outline" disabled={busy || !(Object.keys(changed).length || Object.keys(noted).length)} onClick={() => run(() => api.checks.answer(check._id, changed, noted), null, { key: newKey(), method: 'put', url: `/checks/${check._id}/answers`, body: { answers: changed, ...(Object.keys(noted).length && { notes: noted }) } })}>
          {t('checks.keep')}
        </Button>
        {second.needed && !second.at && !answeredIt && (
          <Button type="button" $variant="outline" disabled={busy} onClick={() => run(() => api.checks.confirm(check._id))}>{t('checks.confirm')}</Button>
        )}
        <Button type="button" disabled={busy || (late !== null && !late.trim()) || (check.firstPiece && !mayAcceptFirstPiece)} onClick={() => {
          // One key for this finish, its first try and any later one (utils/outbox.js)
          const key = newKey();
          run(() => api.checks.finish(check._id, changed, late || undefined, noted, key), () => { showNotification({ type: 'success', message: t('checks.done') }); onClose(); }, {
            key, closes: true, method: 'post', url: `/checks/${check._id}/finish`,
            body: { answers: changed, ...(late && { lateReason: late }), ...(Object.keys(noted).length && { notes: noted }) }
          });
        }}>
          {t('checks.finish')}
        </Button>
        <Button type="button" $variant="ghost" disabled={busy} onClick={onClose}>{t('checks.close')}</Button>
      </ButtonGroup>
    </DashboardSection>
  );
}

DoCheck.propTypes = {
  check: PropTypes.object.isRequired,
  // The id of the person signed in
  me: PropTypes.string,
  // Whether the person may accept a first piece (finish a first-piece check)
  mayAcceptFirstPiece: PropTypes.bool,
  // (check) => the check as it is after a step
  onChanged: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default DoCheck;
