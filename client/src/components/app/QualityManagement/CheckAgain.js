// client/src/components/app/QualityManagement/CheckAgain.js
// On the quality page: product that was sorted or reworked, waiting to be checked again (the
// server's services/holdService.js, recheck). For each step, whoever may release product
// says how much was good (it is released) and how much was still bad, and what happens to
// that. Nothing shows while nothing waits.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { useList } from '../../../hooks/useList';
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import { Button, DashboardSection, FormGroup, FormRow, Input, InputLabel, SectionTitle, SecondaryText, Select } from '../common';
import { useHoldWords } from './HoldWhere';

const Step = styled.div`
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

function CheckStep({ hold, step, unit, onDone, canAct }) {
  const { t } = useTranslation('quality');
  const dispositions = useList('dispositions');
  const { showNotification } = useNotifications();
  const [form, setForm] = useState({ good: '', bad: '', badStatus: '' });
  const [busy, setBusy] = useState(false);
  // What the rest can become: a disposition that is not another sort or rework
  const forBad = dispositions.entries.filter(entry => !['sorted', 'reworked'].includes(entry.means));
  const id = `${hold}-${step._id}`;

  const save = async () => {
    setBusy(true);
    try {
      await api.quality.recheck(hold, step._id, { good: Number(form.good) || 0, bad: Number(form.bad) || 0, ...(form.badStatus && { badStatus: form.badStatus }) });
      showNotification({ type: 'success', message: t('checkAgain.saved') });
      onDone();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'quality:checkAgain.failed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Step data-step={step._id}>
      <SecondaryText as="p">{t('checkAgain.step', { what: dispositions.nameOf(step.status), amount: step.quantity, unit, product: step.productName || t('checkAgain.theProduct') })}</SecondaryText>
      {canAct && (
        <>
          <FormRow columns={3}>
            <FormGroup>
              <InputLabel htmlFor={`good-${id}`}>{t('checkAgain.good')}</InputLabel>
              <Input id={`good-${id}`} type="number" min="0" step="any" value={form.good} disabled={busy} onChange={e => setForm(prev => ({ ...prev, good: e.target.value }))} />
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor={`bad-${id}`}>{t('checkAgain.bad')}</InputLabel>
              <Input id={`bad-${id}`} type="number" min="0" step="any" value={form.bad} disabled={busy} onChange={e => setForm(prev => ({ ...prev, bad: e.target.value }))} />
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor={`bad-status-${id}`}>{t('checkAgain.badStatus')}</InputLabel>
              <Select id={`bad-status-${id}`} value={form.badStatus} disabled={busy || !(Number(form.bad) > 0)} onChange={e => setForm(prev => ({ ...prev, badStatus: e.target.value }))}>
                <option value="">{t('checkAgain.pick')}</option>
                {forBad.map(entry => <option key={entry.key} value={entry.key}>{dispositions.nameOf(entry.key)}</option>)}
              </Select>
            </FormGroup>
          </FormRow>
          <Button type="button" $size="sm" disabled={busy || (Number(form.good) || 0) + (Number(form.bad) || 0) !== step.quantity || (Number(form.bad) > 0 && !form.badStatus)} onClick={save}>
            {t('checkAgain.save')}
          </Button>
        </>
      )}
    </Step>
  );
}

CheckStep.propTypes = {
  hold: PropTypes.string.isRequired,
  step: PropTypes.object.isRequired,
  unit: PropTypes.string,
  onDone: PropTypes.func.isRequired,
  canAct: PropTypes.bool
};

function CheckAgain({ canAct = false, onChanged = () => {} }) {
  const { t } = useTranslation('quality');
  const holdWords = useHoldWords();
  const [rows, setRows] = useState([]);
  const load = useCallback(() => {
    api.quality.toCheckAgain().then(res => setRows(res?.data?.issues || [])).catch(() => setRows([]));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!rows.length) return null;

  return (
    <DashboardSection data-testid="check-again">
      <SectionTitle>{t('checkAgain.title', { count: rows.length })}</SectionTitle>
      <SecondaryText as="p">{t('checkAgain.help')}</SecondaryText>
      {rows.map((row) => {
        const hold = row.qualityHold || {};
        // (the unit in the plant's words, without the amount)
        const unit = holdWords({ quantity: { amount: 1, unit: hold.quantity?.unit } }).quantity.replace(/^1 /, '');
        return (
          <div key={row.hold} data-check-again={row.hold}>
            <strong>{row.description}</strong>
            {(hold.rechecks || []).filter(step => !step.done).map(step => (
              <CheckStep key={step._id} hold={String(row.hold)} step={step} unit={hold.quantity?.unit ? unit : ''} canAct={canAct} onDone={() => { load(); onChanged(); }} />
            ))}
          </div>
        );
      })}
    </DashboardSection>
  );
}

CheckAgain.propTypes = {
  // Whether the person may release product (they say how much was good)
  canAct: PropTypes.bool,
  // Told after a step was checked, to read the page again
  onChanged: PropTypes.func
};

export default CheckAgain;
