// client/src/components/app/PreventiveMaintenance/PMSuggestions.js
// Suggested PM tasks, on the PM page for whoever can manage PM areas. When a root cause is
// fixed three times or more on one line within four weeks, the app suggests a PM task for it:
// "Worn infeed guide was fixed 9 times on Line 3 in 4 weeks." A rule, no AI. The person picks
// a PM check (or a new one) and its form opens with the task added, or dismisses the suggestion
// (remembered for that cause and line). Four weeks after a task was added, its row says
// whether the cause came back less.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

// 2. React Router

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';

// 4. Icons
import { Lightbulb } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { formatDay } from '../../../i18n/format';
import { localLabel } from '../../../i18n/names';

// 6. Custom hooks
import { useLanguage, useProblemName } from '../../../hooks';

// 7. Common components
import {
  Button,
  ButtonGroup,
  DashboardSection,
  ErrorMessage,
  ModalSelect,
  SectionTitle,
  SecondaryText,
  StatusCard,
  StatusCardDetail,
  StatusCardTitle,
  useConfirm,
  useNotifications
} from '../common';

// The suggestions shown before "Show all": the causes that came back most often come first
const SHOWN = 3;

const Cards = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

const TitleWithIcon = styled(SectionTitle)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const AreaPick = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[2]};

  select {
    flex: 1 1 200px;
    max-width: 320px;
  }
`;

// Picked in place of a PM check: the suggested task starts a new one
const NEW_CHECK = 'new';

function PMSuggestions({ onAdd, refresh = 0 }) {
  const { t } = useTranslation('pm');
  const { language } = useLanguage();
  const problemName = useProblemName();
  const confirm = useConfirm();
  const { showNotification } = useNotifications();
  const [state, setState] = useState({ open: [], added: [], days: 28, loading: true });
  const [areas, setAreas] = useState([]);
  const [picked, setPicked] = useState({});
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.pm.suggestions.get()
      .then(res => setState({ open: res.data?.open || [], added: res.data?.added || [], days: res.data?.days || 28, loading: false }))
      // Only a help: when it can't be read the page shows its lists as before
      .catch(() => setState(prev => ({ ...prev, loading: false })));
  }, []);

  useEffect(() => {
    load();
    // The PM checks a suggested task can be added to
    api.checks.plans(false, 'pm').then(res => setAreas(res.data?.plans || [])).catch(() => setAreas([]));
  }, [load, refresh]);

  const names = suggestion => ({
    line: localLabel(suggestion.line.name, suggestion.line.names, language),
    cause: localLabel(suggestion.rootCause.label, suggestion.rootCause.names, language)
  });
  const keyOf = suggestion => `${suggestion.line._id}|${suggestion.rootCause.key}`;

  const dismiss = async (suggestion) => {
    const ok = await confirm({
      title: t('suggestions.dismissTitle'),
      message: t('suggestions.dismissMessage', names(suggestion)),
      confirmText: t('suggestions.dismiss'),
      variant: 'warning'
    });
    if (!ok) return;
    setError('');
    try {
      await api.pm.suggestions.dismiss({ lineId: suggestion.line._id, rootCause: suggestion.rootCause.key });
      showNotification({ type: 'success', message: t('suggestions.dismissed') });
      load();
    } catch (err) {
      setError(errorMessage(err, 'pm:suggestions.failed'));
    }
  };

  if (state.loading || (!state.open.length && !state.added.length)) return null;

  return (
    <DashboardSection aria-label={t('suggestions.title')}>
      <TitleWithIcon><Lightbulb size={20} aria-hidden="true" /> {t('suggestions.title')}</TitleWithIcon>
      <SecondaryText>{t('suggestions.intro', { days: state.days })}</SecondaryText>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Cards>
        {(showAll ? state.open : state.open.slice(0, SHOWN)).map((suggestion) => {
          const key = keyOf(suggestion);
          const words = names(suggestion);
          const areaId = picked[key] || '';
          return (
            <StatusCard key={key} $status="warning">
              <StatusCardTitle>{t('suggestions.cameBack', { ...words, count: suggestion.times, days: state.days })}</StatusCardTitle>
              {suggestion.problem && <StatusCardDetail>{t('suggestions.shownAs', { problem: problemName(suggestion.problem) })}</StatusCardDetail>}
              <StatusCardDetail>{t(`suggestions.check.${suggestion.frequency}`)}</StatusCardDetail>
              <AreaPick>
                <ModalSelect
                  aria-label={t('suggestions.pickArea')}
                  value={areaId}
                  onChange={e => setPicked(prev => ({ ...prev, [key]: e.target.value }))}
                >
                  <option value="">{t('suggestions.pickArea')}</option>
                  {areas.map(area => <option key={area._id} value={area._id}>{area.name}</option>)}
                  <option value={NEW_CHECK}>{t('suggestions.newCheck')}</option>
                </ModalSelect>
                <ButtonGroup>
                  <Button
                    type="button"
                    $size="sm"
                    disabled={!areaId}
                    onClick={() => onAdd(suggestion, t('suggestions.taskText', words), areas.find(area => area._id === areaId) || null)}
                  >
                    {t('suggestions.add')}
                  </Button>
                  <Button type="button" $variant="outline" $size="sm" onClick={() => dismiss(suggestion)}>{t('suggestions.dismiss')}</Button>
                </ButtonGroup>
              </AreaPick>
            </StatusCard>
          );
        })}
        {!showAll && state.open.length > SHOWN && (
          <ButtonGroup>
            <Button type="button" $variant="outline" $size="sm" onClick={() => setShowAll(true)}>
              {t('suggestions.showAll', { count: state.open.length })}
            </Button>
          </ButtonGroup>
        )}
        {state.added.map((row) => {
          const words = names(row);
          return (
            <StatusCard key={`added-${keyOf(row)}`} $status={row.settled && row.timesNow < row.timesBefore ? 'success' : 'info'}>
              <StatusCardTitle>{t('suggestions.addedTitle', words)}</StatusCardTitle>
              <StatusCardDetail>
                {t(row.plan ? 'suggestions.addedTo' : 'suggestions.addedOn', { area: row.plan?.name, date: formatDay(row.addedAt, 'shortDate') })}
              </StatusCardDetail>
              <StatusCardDetail>
                {row.settled
                  ? t('suggestions.result', { before: row.timesBefore, now: row.timesNow, days: state.days })
                  : t('suggestions.resultLater', { before: row.timesBefore, days: state.days })}
              </StatusCardDetail>
            </StatusCard>
          );
        })}
      </Cards>
    </DashboardSection>
  );
}

PMSuggestions.propTypes = {};

PMSuggestions.propTypes = {
  // (suggestion, the task in words, the PM check picked or null for a new one)
  onAdd: PropTypes.func.isRequired,
  // Changes when the page wants the suggestions read again
  refresh: PropTypes.number
};

export default PMSuggestions;
