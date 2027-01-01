// client/src/components/app/ProblemSolving/index.js
// Problem solving (the server's services/problemCaseService.js): the open records, a person's
// own, and the closed ones, and opening a record. Opened from a problem that keeps coming back
// (the offer in "Seen before"), the address names the problem and the line, and the form
// starts with them.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { errorMessage } from '../../../i18n/errors';
import { formatDate } from '../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../hooks/useList';
import { useProblemsCache } from '../../../hooks/useProblemsCache';
import { useLocalName } from '../../../hooks';

// 7. Common components
import KindsSetup from './components/KindsSetup';
import {
  Badge, Button, ButtonGroup, Content, DashboardSection, EmptyState, ErrorMessage, FormGroup, Input, InputLabel, LoadingSpinner,
  PageContainer, PageHeader, PageHeaderActions, PageTitle, SecondaryText, Select, Tab, TabList
} from '../common';

const Row = styled.div`
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const SOURCES = ['floor', 'customer', 'supplier'];
const TABS = ['open', 'mine', 'closed'];
// Whoever manages problem solving also sets the kinds' days and questions

function ProblemSolving({ user }) {
  const { t } = useTranslation('problemSolving');
  const navigate = useNavigate();
  const localName = useLocalName();
  const [params] = useSearchParams();
  const kinds = useList('problem_solving_kinds');
  const { problems } = useProblemsCache();
  const mayOpen = hasPermission(user, 'OPEN_PROBLEM_SOLVING') || hasPermission(user, 'MANAGE_PROBLEM_SOLVING');
  const tabs = [...TABS, ...(hasPermission(user, 'MANAGE_PROBLEM_SOLVING') ? ['kinds'] : [])];
  const [tab, setTab] = useState('open');
  const [records, setRecords] = useState(null);
  const [failed, setFailed] = useState(false);
  const [lines, setLines] = useState([]);
  const linked = { problem: params.get('problem') || '', line: params.get('line') || '' };
  const [form, setForm] = useState(linked.problem ? { kind: '', title: '', source: 'floor', from: '', ...linked } : null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await api.problemSolving.list({ state: tab === 'closed' ? 'closed' : 'open', ...(tab === 'mine' && { mine: true }) });
      setRecords((response.data || response).records || []);
    } catch (err) {
      setRecords([]);
      setFailed(true);
    }
  }, [tab]);
  useEffect(() => { if (tab === 'kinds') return; setRecords(null); load(); }, [load, tab]);
  useEffect(() => { api.lines.getAll({ fields: 'basic' }).then(res => setLines(res.data?.lines || [])).catch(() => {}); }, []);

  const set = changes => setForm(prev => ({ ...prev, ...changes }));
  const open = async () => {
    setError('');
    try {
      const response = await api.problemSolving.open({
        kind: form.kind, title: form.title.trim(), source: form.source, from: form.from.trim(),
        ...(form.problem && { problem: form.problem }), ...(form.line && { line: form.line })
      });
      navigate(`/problem-solving/${(response.data || response)._id}`);
    } catch (err) {
      setError(errorMessage(err, 'problemSolving:form.failed'));
    }
  };

  return (
    <PageContainer>
      <Content>
        <PageHeader>
          <PageTitle>{t('page.title')}</PageTitle>
          {mayOpen && !form && (
            <PageHeaderActions>
              <Button type="button" onClick={() => setForm({ kind: '', title: '', source: 'floor', from: '', problem: '', line: '' })}>{t('page.open')}</Button>
            </PageHeaderActions>
          )}
        </PageHeader>

        {form && mayOpen && (
          <DashboardSection data-testid="open-record">
            {error && <ErrorMessage>{error}</ErrorMessage>}
            <FormGroup>
              <InputLabel htmlFor="ps-kind">{t('form.kind')}</InputLabel>
              <Select id="ps-kind" value={form.kind} onChange={e => set({ kind: e.target.value })}>
                <option value="">{t('form.pick')}</option>
                {kinds.entries.map(entry => <option key={entry.key} value={entry.key}>{kinds.nameOf(entry.key)}</option>)}
              </Select>
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor="ps-title">{t('form.title')}</InputLabel>
              <Input id="ps-title" maxLength={200} value={form.title} onChange={e => set({ title: e.target.value })} />
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor="ps-source">{t('form.source')}</InputLabel>
              <Select id="ps-source" value={form.source} onChange={e => set({ source: e.target.value })}>
                {SOURCES.map(one => <option key={one} value={one}>{t(`form.sources.${one}`)}</option>)}
              </Select>
            </FormGroup>
            {form.source !== 'floor' && (
              <FormGroup>
                <InputLabel htmlFor="ps-from">{t('form.from')}</InputLabel>
                <Input id="ps-from" maxLength={200} value={form.from} onChange={e => set({ from: e.target.value })} />
              </FormGroup>
            )}
            <FormGroup>
              <InputLabel htmlFor="ps-problem">{t('form.problem')}</InputLabel>
              <Select id="ps-problem" value={form.problem} onChange={e => set({ problem: e.target.value })}>
                <option value="">{t('form.pick')}</option>
                {problems.filter(problem => problem.isActive !== false || problem._id === form.problem).map(problem => <option key={problem._id} value={problem._id}>{localName(problem, 'problemName')}</option>)}
              </Select>
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor="ps-line">{t('form.line')}</InputLabel>
              <Select id="ps-line" value={form.line} onChange={e => set({ line: e.target.value })}>
                <option value="">{t('form.wholePlant')}</option>
                {lines.map(line => <option key={line._id} value={line._id}>{localName(line, 'name')}</option>)}
              </Select>
            </FormGroup>
            <ButtonGroup>
              <Button type="button" $variant="secondary" onClick={() => setForm(null)}>{t('form.cancel')}</Button>
              <Button type="button" disabled={!form.kind || !form.title.trim()} onClick={open}>{t('form.open')}</Button>
            </ButtonGroup>
          </DashboardSection>
        )}

        <TabList role="tablist">
          {tabs.map(one => (
            <Tab key={one} type="button" role="tab" $active={tab === one} aria-selected={tab === one} onClick={() => setTab(one)}>{t(`page.tabs.${one}`)}</Tab>
          ))}
        </TabList>

        {tab === 'kinds' ? <KindsSetup /> : (
        <DashboardSection data-testid={`records-${tab}`}>
          {failed && <ErrorMessage>{t('page.loadFailed')}</ErrorMessage>}
          {records === null && <LoadingSpinner />}
          {records && records.length === 0 && !failed && <EmptyState titleAs="h2" title={t('page.none')} message="" />}
          {(records || []).map(record => (
            <Row key={record._id} data-record={record._id}>
              <Link to={`/problem-solving/${record._id}`}><strong>{record.number}</strong> {record.title}</Link>
              {' '}<Badge $variant="neutral">{kinds.nameOf(record.kind) || record.kindName}</Badge>
              {record.late && <Badge $variant="error">{t('page.late')}</Badge>}
              <SecondaryText as="p">
                {[
                  record.problem ? localName(record.problem, 'problemName') : null,
                  record.line ? localName(record.line, 'name') : null,
                  t('page.calls', { count: record.calls }),
                  record.owner?.name,
                  formatDate(record.createdAt, 'longDate'),
                  record.waitingOn ? t('page.waiting', { what: record.waitingOn }) : null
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

ProblemSolving.propTypes = {
  user: PropTypes.object
};

export default ProblemSolving;
