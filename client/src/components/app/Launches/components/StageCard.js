// client/src/components/app/Launches/components/StageCard.js
// One stage of a launch: its readiness lines (each can show how the record it points at
// stands), who signed it for which function, who still has to, and, on the stage it is at,
// signing it with open points (they become actions) and running it again.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';
import { formatDate, formatDay } from '../../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../../hooks/useList';
import { useNotifications } from '../../../../hooks/useNotifications';

// 7. Common components
import { Badge, Button, ButtonGroup, DashboardSection, FormGroup, Input, InputLabel, SecondaryText, Select, SectionTitle, SimpleCheckbox, TextArea } from '../../common';

const Line = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

function StageCard({ launch, stage, index, mayWork, maySign, mayRunAgain, onChanged }) {
  const { t } = useTranslation('launches');
  const { showNotification } = useNotifications();
  const functions = useList('launch_functions');
  const [fn, setFn] = useState('');
  const [points, setPoints] = useState('');
  const [newLine, setNewLine] = useState('');
  const active = launch.state === 'active';

  const run = async (call) => {
    try {
      const response = await call();
      onChanged(response.data || response);
      return true;
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'launches:record.failed') });
      return false;
    }
  };
  const sign = async () => {
    const done = await run(() => api.launches.sign(launch._id, stage._id, { function: fn, openPoints: points.split('\n').map(one => one.trim()).filter(Boolean) }));
    if (done) { setFn(''); setPoints(''); }
  };
  const addLine = async () => {
    if (await run(() => api.launches.line(launch._id, stage._id, null, { says: newLine.trim() }))) setNewLine('');
  };
  const lastDone = index === launch.at - 1;

  return (
    <DashboardSection data-stage={stage.key}>
      <SectionTitle>
        {`${index + 1}. ${stage.name}`}
        {' '}{stage.current && <Badge $variant="info">{t('record.current')}</Badge>}
        {stage.doneAt && <SecondaryText>{` ${t('record.doneOn', { day: formatDay(stage.doneAt) })}`}</SecondaryText>}
        {stage.runs > 1 && <SecondaryText>{` · ${t('record.runs', { count: stage.runs })}`}</SecondaryText>}
      </SectionTitle>

      <strong>{t('record.lines')}</strong>
      {(stage.lines || []).map(row => (
        <Line key={row._id} data-line={row._id}>
          <SimpleCheckbox>
            <input type="checkbox" checked={row.done} disabled={!mayWork || !active} onChange={e => run(() => api.launches.line(launch._id, stage._id, row._id, { done: e.target.checked }))} />
            {row.says}
          </SimpleCheckbox>
          {row.stands && <SecondaryText>{`${row.stands.says}: ${row.stands.ok ? t('record.stands.ok') : t('record.stands.notYet')}`}</SecondaryText>}
        </Line>
      ))}
      {mayWork && active && (
        <Line>
          <Input aria-label={t('record.lineSays')} maxLength={200} value={newLine} onChange={e => setNewLine(e.target.value)} />
          <Button type="button" $size="sm" $variant="outline" disabled={!newLine.trim()} onClick={addLine}>{t('record.addLine')}</Button>
        </Line>
      )}

      {(stage.signoffs || []).length > 0 && (
        <>
          <strong>{t('record.signed')}</strong>
          <ul>{stage.signoffs.map(one => <li key={one.function}>{t('record.signedBy', { fn: functions.nameOf(one.function), name: one.by?.name || '', when: formatDate(one.at, 'dateTime') })}</li>)}</ul>
        </>
      )}
      {stage.missing?.length > 0 && !stage.doneAt && <SecondaryText as="p">{t('record.toSign', { functions: stage.missing.map(one => functions.nameOf(one)).join(', ') })}</SecondaryText>}

      {stage.current && active && maySign && stage.missing?.length > 0 && (
        <div data-testid={`sign-${stage.key}`}>
          <FormGroup>
            <InputLabel htmlFor={`sign-fn-${stage._id}`}>{t('record.signFor')}</InputLabel>
            <Select id={`sign-fn-${stage._id}`} value={fn} onChange={e => setFn(e.target.value)}>
              <option value="">{t('form.pick')}</option>
              {stage.missing.map(one => <option key={one} value={one}>{functions.nameOf(one)}</option>)}
            </Select>
          </FormGroup>
          <FormGroup>
            <InputLabel htmlFor={`sign-points-${stage._id}`}>{t('record.openPointsField')}</InputLabel>
            <TextArea id={`sign-points-${stage._id}`} rows={2} value={points} onChange={e => setPoints(e.target.value)} />
          </FormGroup>
          <Button type="button" disabled={!fn} onClick={sign}>{t('record.sign')}</Button>
        </div>
      )}
      {mayRunAgain && launch.state !== 'cancelled' && (stage.current || lastDone) && (stage.signoffs || []).length > 0 && (
        <ButtonGroup>
          <Button type="button" $size="sm" $variant="ghost" onClick={() => run(() => api.launches.again(launch._id, stage._id))}>{t('record.again')}</Button>
        </ButtonGroup>
      )}
    </DashboardSection>
  );
}

StageCard.propTypes = {
  launch: PropTypes.object.isRequired,
  stage: PropTypes.object.isRequired,
  index: PropTypes.number.isRequired,
  mayWork: PropTypes.bool,
  maySign: PropTypes.bool,
  mayRunAgain: PropTypes.bool,
  onChanged: PropTypes.func.isRequired
};

export default StageCard;
