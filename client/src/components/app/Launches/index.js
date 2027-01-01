// client/src/components/app/Launches/index.js
// Launches (the server's services/launchService.js): every launch with its stage, its dates
// and how often they moved, its open points and its owner; opening one; and, for whoever
// manages launches, the kinds' stages and the functions that sign them.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { errorMessage } from '../../../i18n/errors';
import { formatDay } from '../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../hooks/useList';
import { useLocalName } from '../../../hooks';

// 7. Common components
import KindsSetup from './components/KindsSetup';
import {
  Badge, Button, ButtonGroup, Content, DashboardSection, EmptyState, ErrorMessage, FormGroup, FormRow, Input, InputLabel, LoadingSpinner,
  PageContainer, PageHeader, PageHeaderActions, PageTitle, SecondaryText, Select, Tab, TabList
} from '../common';

const Row = styled.div`
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const STATE_BADGE = { active: 'info', on_hold: 'warning', cancelled: 'neutral', released: 'success' };
const TABS = ['launches', 'kinds'];
const EMPTY = { kind: '', title: '', products: [], toolings: [], lines: [], plantDate: '', customerDate: '' };
// What a launch covers, and the field each is named by
const COVERS = [['products', 'productName'], ['toolings', 'name'], ['lines', 'name']];
const picked = event => [...event.target.selectedOptions].map(option => option.value);

function Launches({ user }) {
  const { t } = useTranslation('launches');
  const navigate = useNavigate();
  const localName = useLocalName();
  const kinds = useList('launch_kinds');
  const manages = hasPermission(user, 'MANAGE_LAUNCHES');
  const [launches, setLaunches] = useState(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [things, setThings] = useState({ products: [], toolings: [], lines: [] });
  // Whoever manages launches also sets the kinds' stages
  const [tab, setTab] = useState('launches');

  const load = useCallback(async () => {
    try {
      const response = await api.launches.list();
      setLaunches((response.data || response).launches || []);
    } catch (err) {
      setLaunches([]);
      setFailed(true);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  // What a launch can cover, once someone opens one
  useEffect(() => {
    if (!form) return;
    Promise.all([api.products.getAll(), api.toolings.getAll(), api.lines.getAll({ fields: 'basic' })])
      .then(([products, toolings, lines]) => setThings({ products: products.data?.products || [], toolings: toolings.data?.toolings || [], lines: lines.data?.lines || [] }))
      .catch(() => {});
  }, [form !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = changes => setForm(prev => ({ ...prev, ...changes }));
  const open = async () => {
    setError('');
    try {
      const response = await api.launches.open({ ...form, title: form.title.trim(), plantDate: form.plantDate || null, customerDate: form.customerDate || null });
      navigate(`/launches/${(response.data || response)._id}`);
    } catch (err) {
      setError(errorMessage(err, 'launches:form.failed'));
    }
  };

  return (
    <PageContainer>
      <Content>
        <PageHeader>
          <PageTitle>{t('page.title')}</PageTitle>
          {manages && !form && (
            <PageHeaderActions>
              <Button type="button" onClick={() => setForm(EMPTY)}>{t('page.open')}</Button>
            </PageHeaderActions>
          )}
        </PageHeader>

        {form && (
          <DashboardSection data-testid="open-launch">
            {error && <ErrorMessage>{error}</ErrorMessage>}
            <FormGroup>
              <InputLabel htmlFor="la-kind">{t('form.kind')}</InputLabel>
              <Select id="la-kind" value={form.kind} onChange={e => set({ kind: e.target.value })}>
                <option value="">{t('form.pick')}</option>
                {kinds.entries.map(entry => <option key={entry.key} value={entry.key}>{kinds.nameOf(entry.key)}</option>)}
              </Select>
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor="la-title">{t('form.title')}</InputLabel>
              <Input id="la-title" maxLength={200} value={form.title} onChange={e => set({ title: e.target.value })} />
            </FormGroup>
            <FormRow columns={3}>
              {COVERS.map(([field, nameField]) => (
                <FormGroup key={field}>
                  <InputLabel htmlFor={`la-${field}`}>{t(`form.${field}`)}</InputLabel>
                  <Select id={`la-${field}`} multiple size={5} value={form[field]} onChange={e => set({ [field]: picked(e) })}>
                    {things[field].map(thing => <option key={thing._id} value={thing._id}>{localName(thing, nameField)}</option>)}
                  </Select>
                </FormGroup>
              ))}
            </FormRow>
            <FormRow columns={2}>
              <FormGroup>
                <InputLabel htmlFor="la-plant-date">{t('form.plantDate')}</InputLabel>
                <Input id="la-plant-date" type="date" value={form.plantDate} onChange={e => set({ plantDate: e.target.value })} />
              </FormGroup>
              <FormGroup>
                <InputLabel htmlFor="la-customer-date">{t('form.customerDate')}</InputLabel>
                <Input id="la-customer-date" type="date" value={form.customerDate} onChange={e => set({ customerDate: e.target.value })} />
              </FormGroup>
            </FormRow>
            <ButtonGroup>
              <Button type="button" $variant="secondary" onClick={() => setForm(null)}>{t('form.cancel')}</Button>
              <Button type="button" disabled={!form.kind || !form.title.trim()} onClick={open}>{t('form.open')}</Button>
            </ButtonGroup>
          </DashboardSection>
        )}

        {manages && (
          <TabList role="tablist">
            {TABS.map(one => (
              <Tab key={one} type="button" role="tab" $active={tab === one} aria-selected={tab === one} onClick={() => setTab(one)}>{t(`page.tabs.${one}`)}</Tab>
            ))}
          </TabList>
        )}

        {tab === 'kinds' ? <KindsSetup /> : (
        <DashboardSection data-testid="launch-list">
          {failed && <ErrorMessage>{t('page.loadFailed')}</ErrorMessage>}
          {launches === null && <LoadingSpinner />}
          {launches && launches.length === 0 && !failed && <EmptyState titleAs="h2" title={t('page.none')} message="" />}
          {(launches || []).map(launch => (
            <Row key={launch._id} data-launch={launch._id}>
              <Link to={`/launches/${launch._id}`}><strong>{launch.number}</strong> {launch.title}</Link>
              {' '}<Badge $variant={STATE_BADGE[launch.state] || 'neutral'}>{t(`states.${launch.state}`)}</Badge>
              {' '}<Badge $variant="neutral">{kinds.nameOf(launch.kind) || launch.kindName}</Badge>
              <SecondaryText as="p">
                {[
                  launch.stage ? t('page.at', { stage: launch.stage }) : t('page.stagesDone'),
                  launch.plantDate ? t('page.plantDay', { day: formatDay(launch.plantDate) }) : null,
                  launch.customerDate ? t('page.customerDay', { day: formatDay(launch.customerDate) }) : null,
                  launch.moves ? t('page.moved', { count: launch.moves }) : null,
                  t('page.openPoints', { count: launch.openPoints }),
                  launch.owner?.name
                ].filter(Boolean).join(' · ')}
              </SecondaryText>
            </Row>
          ))}
        </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

Launches.propTypes = {
  user: PropTypes.object
};

export default Launches;
