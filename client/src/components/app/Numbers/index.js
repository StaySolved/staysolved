// client/src/components/app/Numbers/index.js
// One page of the plant's numbers (the server's services/numberService.js): each number
// over the period picked, what it was the period before, the plant's target and whether it
// is met. Whoever manages the plant's settings sets the targets here. The period lives in
// the page's address, so the page opens the way the person left it (useViews).

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 2. React Router
import { useSearchParams } from 'react-router-dom';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { hasPermission } from '../../../utils/permissions';
import { saveCsvFile, toCsv } from '../../../utils/csv';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { useViews } from '../../../hooks';

// 7. Common components
import { Badge, Button, ButtonGroup, Content, DashboardSection, FilterBar, FilterGroup, FilterLabel, Input, LoadingSpinner, PageContainer, PageTitle, SecondaryText, Select, StatusCard, StatusCardDetail, StatusCardHeader, StatusCardTitle, ViewBar } from '../common';

const Grid = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[3]};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  }
`;

const Value = styled.p`
  margin: ${({ theme }) => `${theme.spacing[1]} 0`};
  font-size: ${({ theme }) => theme.typography.fontSizes['3xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const PERIODS = ['7', '28', '90'];
const PAGE = '/numbers';

function Numbers({ user }) {
  const { t } = useTranslation('analytics');
  const { showNotification } = useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();
  const views = useViews(PAGE);
  const days = PERIODS.includes(searchParams.get('days')) ? searchParams.get('days') : '28';
  const [state, setState] = useState(null);
  // Targets being typed, by number, while they are set
  const [targets, setTargets] = useState(null);
  const [saving, setSaving] = useState(false);
  const maySet = hasPermission(user, 'MANAGE_PLANT_SETTINGS');

  const load = useCallback(() => {
    api.numbers.get(days).then(res => setState(res?.data || { numbers: [] })).catch(() => setState({ numbers: [] }));
  }, [days]);
  useEffect(() => { load(); }, [load]);

  // A number in words, by its unit
  const says = (number, value) => (value === null || value === undefined ? t('numbers.none') : t(`numbers.units.${number.unit}`, { value, count: value }));
  const save = async () => {
    setSaving(true);
    try {
      const sent = Object.fromEntries(Object.entries(targets).map(([key, value]) => [key, value === '' ? null : Number(value)]));
      const res = await api.numbers.setTargets(sent, days);
      setState(res?.data || state);
      setTargets(null);
      showNotification({ type: 'success', message: t('numbers.saved') });
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'analytics:numbers.failed') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('numbers.title')}</PageTitle>
        <ViewBar page={PAGE} views={views} user={user} />
        <FilterBar>
          <FilterGroup>
            <FilterLabel>{t('numbers.period')}</FilterLabel>
            <Select value={days} onChange={event => setSearchParams(event.target.value === '28' ? {} : { days: event.target.value }, { replace: true })}>
              {PERIODS.map(one => <option key={one} value={one}>{t('numbers.lastDays', { count: Number(one) })}</option>)}
            </Select>
          </FilterGroup>
        </FilterBar>
        {!state ? <LoadingSpinner /> : (
          <DashboardSection data-testid="numbers">
            <Grid>
              {state.numbers.map(number => (
                <StatusCard key={number.key} data-number={number.key}>
                  <StatusCardHeader>
                    <StatusCardTitle as="h2">{t(`numbers.names.${number.key}`, { defaultValue: number.says })}</StatusCardTitle>
                    {number.meets === true && <Badge $variant="success">{t('numbers.met')}</Badge>}
                    {number.meets === false && <Badge $variant="error">{t('numbers.notMet')}</Badge>}
                  </StatusCardHeader>
                  <Value>{says(number, number.value)}</Value>
                  <SecondaryText>{number.now ? t('numbers.rightNow') : t('numbers.lastDays', { count: Number(days) })}</SecondaryText>
                  {!number.now && number.before !== null && <StatusCardDetail>{t('numbers.before', { value: says(number, number.before) })}</StatusCardDetail>}
                  {targets ? (
                    <Input
                      type="number"
                      min={0}
                      step="any"
                      aria-label={t('numbers.targetFor', { name: t(`numbers.names.${number.key}`, { defaultValue: number.says }) })}
                      placeholder={t('numbers.noTarget')}
                      value={targets[number.key] ?? ''}
                      disabled={saving}
                      onChange={event => setTargets(prev => ({ ...prev, [number.key]: event.target.value }))}
                    />
                  ) : number.target !== null && (
                    <StatusCardDetail>{t(number.better === 'lower' ? 'numbers.targetAtMost' : 'numbers.targetAtLeast', { value: says(number, number.target) })}</StatusCardDetail>
                  )}
                </StatusCard>
              ))}
            </Grid>
            <ButtonGroup>
              <Button type="button" $variant="outline" $size="sm" onClick={() => saveCsvFile(`plant-numbers-${days}-days`, toCsv([
                [t('numbers.sheet.number'), t('numbers.sheet.value'), t('numbers.sheet.before'), t('numbers.sheet.target')],
                ...state.numbers.map(number => [t(`numbers.names.${number.key}`, { defaultValue: number.says }), number.value, number.now ? '' : number.before, number.target])
              ]))}
              >
                {t('numbers.download')}
              </Button>
            </ButtonGroup>
            {maySet && (
              <ButtonGroup>
                {targets ? (
                  <>
                    <Button type="button" disabled={saving} onClick={save}>{t('numbers.saveTargets')}</Button>
                    <Button type="button" $variant="ghost" disabled={saving} onClick={() => setTargets(null)}>{t('numbers.cancel')}</Button>
                  </>
                ) : (
                  <Button type="button" $variant="outline" onClick={() => setTargets(Object.fromEntries(state.numbers.map(number => [number.key, number.target ?? ''])))}>{t('numbers.setTargets')}</Button>
                )}
              </ButtonGroup>
            )}
          </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

Numbers.propTypes = {
  user: PropTypes.object
};

export default Numbers;
