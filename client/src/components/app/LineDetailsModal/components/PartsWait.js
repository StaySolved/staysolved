// client/src/components/app/LineDetailsModal/components/PartsWait.js
// "Wait for something" on an issue someone is working on: work stops until parts come, or
// another of the plant's kinds of wait ends (cooling, the line released, a service engineer),
// with when it is expected where the person knows. The issue stays "in progress" and amber;
// the wait is kept with its start and end, so the charts can say how much of the time to fix
// was waiting. It can happen more than once.

import React, { useState, useCallback } from 'react';

import PropTypes from 'prop-types';

import { useTranslation } from 'react-i18next';

import { Hourglass, PlayCircle } from 'lucide-react';

import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';
import { formatDate } from '../../../../i18n/format';
import { useList } from '../../../../hooks/useList';

import {
  Button,
  ButtonGroup,
  ActionButton,
  FormSection,
  FormGroup,
  CustomInput,
  ErrorMessage,
  Input,
  InputLabel,
  SecondaryText,
  Select
} from '../../common';

import WaitRequests from '../../PurchaseRequestManagement/components/WaitRequests';
import { AccentSection, AccentSectionHeader } from './AccentSection';
import { ButtonIcon } from './ButtonIcon';

const MAX_NOTE_LENGTH = 200;

/** The wait that is open now, if any */
const openWait = issue => (issue.partsWait?.waits || []).find(wait => !wait.endedAt) || null;

export function PartsWaitControls({ lineId, issue, user = null, canAct = true, onUpdate }) {
  const { t } = useTranslation('issues');
  const kinds = useList('wait_kinds');
  const [note, setNote] = useState('');
  const [kind, setKind] = useState('parts');
  const [expected, setExpected] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = useCallback(async (call) => {
    setBusy(true);
    setError('');
    try {
      await call();
      setNote('');
      setKind('parts');
      setExpected('');
      setShowForm(false);
      if (onUpdate) onUpdate();
    } catch (err) {
      setError(errorMessage(err, 'issues:errors.partsWait'));
    } finally {
      setBusy(false);
    }
  }, [onUpdate]);

  if (!user || issue.status !== 'in_progress') return null;

  if (issue.partsWait?.isWaiting) {
    const wait = openWait(issue);
    return (
      <AccentSection $variant="warning">
        <AccentSectionHeader $variant="warning">
          <Hourglass size={14} aria-hidden="true" /> {t('parts.waiting', { kind: kinds.nameOf(wait?.kind || 'parts') })}
        </AccentSectionHeader>
        {wait && (
          <SecondaryText data-testid="wait-says">
            {t('parts.since', { date: formatDate(wait.startedAt, 'dateTime'), name: wait.startedBy?.name || t('notes.system') })}
            {wait.note ? ` ${t('parts.note', { note: wait.note })}` : ''}
            {wait.expectedAt ? ` ${t(new Date(wait.expectedAt) < new Date() ? 'parts.late' : 'parts.expected', { date: formatDate(wait.expectedAt, 'dateTime') })}` : ''}
          </SecondaryText>
        )}
        {/* What was asked for on this wait, where purchase requests are on */}
        <WaitRequests issue={issue} user={user} />
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {/* Everyone reads that it waits; saying the parts are here is for whoever works on issues */}
        {canAct && <ButtonGroup>
          <Button $size="sm" onClick={() => run(() => api.lines.partsArrived(lineId, issue._id))} disabled={busy}>
            <ButtonIcon><PlayCircle size={14} /></ButtonIcon>
            {busy ? t('common:actions.submitting') : t('parts.arrived')}
          </Button>
        </ButtonGroup>}
      </AccentSection>
    );
  }

  if (showForm) {
    return (
      <FormSection>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <FormGroup>
          <InputLabel htmlFor={`wait-kind-${issue._id}`}>{t('parts.kind')}</InputLabel>
          <Select id={`wait-kind-${issue._id}`} value={kind} onChange={e => setKind(e.target.value)}>
            {(kinds.entries.length ? kinds.entries : [{ key: 'parts' }]).map(entry => <option key={entry.key} value={entry.key}>{kinds.nameOf(entry.key)}</option>)}
          </Select>
        </FormGroup>
        <FormGroup>
          <CustomInput
            type="text"
            value={note}
            onChange={e => setNote(e.target.value.slice(0, MAX_NOTE_LENGTH))}
            aria-label={t('parts.whichPart')}
            placeholder={t('parts.whichPart')}
            maxLength={MAX_NOTE_LENGTH}
          />
        </FormGroup>
        <FormGroup>
          <InputLabel htmlFor={`wait-expected-${issue._id}`}>{t('parts.expectedBy')}</InputLabel>
          <Input id={`wait-expected-${issue._id}`} type="datetime-local" value={expected} onChange={e => setExpected(e.target.value)} />
        </FormGroup>
        <ButtonGroup>
          <Button $variant="secondary" onClick={() => setShowForm(false)}>{t('common:actions.cancel')}</Button>
          <Button onClick={() => run(() => api.lines.startPartsWait(lineId, issue._id, { note: note.trim(), kind, ...(expected && { expectedAt: new Date(expected).toISOString() }) }))} disabled={busy}>
            {busy ? t('common:actions.submitting') : t('parts.start')}
          </Button>
        </ButtonGroup>
      </FormSection>
    );
  }

  if (!canAct) return null;

  return (
    <ActionButton onClick={() => setShowForm(true)}>
      <ButtonIcon><Hourglass size={14} /></ButtonIcon>
      {t('parts.waitingForParts')}
    </ActionButton>
  );
}

PartsWaitControls.propTypes = {
  lineId: PropTypes.string.isRequired,
  issue: PropTypes.object.isRequired,
  user: PropTypes.object,
  // Whether the person may say it waits and that the parts are here (they work on issues)
  canAct: PropTypes.bool,
  onUpdate: PropTypes.func
};

export default PartsWaitControls;
