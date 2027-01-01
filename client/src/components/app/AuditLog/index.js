// client/src/components/app/AuditLog/index.js
// The audit log: who changed what, when and why. The app writes the trail whatever is
// switched on; this page reads it (Setup > Audit log). Nothing here changes a record.

// 1. React and React hooks
import React, { useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { Download, History, Search } from 'lucide-react';

// 5. API and utilities
import { hasPermission } from '../../../utils/permissions';
import { formatDate } from '../../../i18n/format';

// 6. Custom hooks
import { usePlantTerms } from '../../../hooks';

// 7. Common components
import {
  PageContainer, Content, PageTitle, Button, ErrorMessage, LoadingSpinner, EmptyState,
  CollapsibleFilterBar, FilterBar, FilterGroup, FilterLabel, FilterSelect, FilterInput, FilterRow,
  Table, Th, Td, Badge, Pagination,
  ResponsiveTableContainer, MobileCardsList, StatusCard, StatusCardHeader, StatusCardTitle, StatusCardDetail, StatusCardLabel
} from '../common';

// 9. Local components
import { useAuditLog } from './hooks/useAuditLog';
import { changesOf } from './utils/changes';

// ==================== STYLED COMPONENTS ====================

const Intro = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const FilterActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ChangeList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  overflow-wrap: anywhere;
`;

const Field = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ==================== SUB-COMPONENTS ====================

/** What a record changed: each field, what it was and what it became */
function Changes({ log }) {
  const { t } = useTranslation('admin');
  const changes = useMemo(() => changesOf(log.before, log.after), [log]);
  if (!changes.length) return null;
  return (
    <ChangeList>
      {changes.map(change => (
        <li key={change.field}>
          <Field>{change.field}: </Field>
          {change.added
            ? [
              change.added.length > 0 && t('auditLog.added', { items: change.added.join(', ') }),
              change.removed.length > 0 && t('auditLog.removed', { items: change.removed.join(', ') })
            ].filter(Boolean).join('; ')
            : t('auditLog.change', { before: change.before || t('auditLog.nothing'), after: change.after || t('auditLog.nothing') })}
        </li>
      ))}
    </ChangeList>
  );
}

Changes.propTypes = {
  log: PropTypes.shape({ before: PropTypes.object, after: PropTypes.object }).isRequired
};

// ==================== COMPONENT ====================

function AuditLog({ user = null }) {
  const { t } = useTranslation('admin');
  const {
    logs, pagination, loading, error, choices, filters, activeFilterCount,
    updateFilter, applyFilters, clearFilters, goToPage, exportRange
  } = useAuditLog();
  const terms = usePlantTerms();
  const canExport = hasPermission(user, 'EXPORT_AUDIT_LOG');

  // An action or a category in words, or as the app records it where it has no words yet
  const actionWords = action => t(`auditLog.actions.${action}`, { defaultValue: action });
  const categoryWords = category => t(`auditLog.categories.${category}`, { defaultValue: category, lines: terms.lines, setupSheets: terms.setupSheets });
  const what = log => [log.entityType, log.entityName].filter(Boolean).join(': ');
  const who = log => (log.isSuperAdmin ? t('auditLog.byAdministrator', { name: log.performedByName }) : log.performedByName);

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('auditLog.title')}</PageTitle>
        <Intro>{t('auditLog.intro')}</Intro>

        <CollapsibleFilterBar title={t('auditLog.filters')} activeFilterCount={activeFilterCount}>
          <FilterBar>
            <FilterGroup>
              <FilterLabel htmlFor="audit-action">{t('auditLog.action')}</FilterLabel>
              <FilterSelect id="audit-action" value={filters.action} onChange={e => updateFilter('action', e.target.value)}>
                <option value="">{t('auditLog.allActions')}</option>
                {choices.actions.map(action => <option key={action} value={action}>{actionWords(action)}</option>)}
              </FilterSelect>
            </FilterGroup>
            <FilterGroup>
              <FilterLabel htmlFor="audit-category">{t('auditLog.category')}</FilterLabel>
              <FilterSelect id="audit-category" value={filters.category} onChange={e => updateFilter('category', e.target.value)}>
                <option value="">{t('auditLog.allCategories')}</option>
                {choices.categories.map(category => <option key={category} value={category}>{categoryWords(category)}</option>)}
              </FilterSelect>
            </FilterGroup>
            <FilterRow>
              <FilterGroup>
                <FilterLabel htmlFor="audit-from">{t('auditLog.from')}</FilterLabel>
                <FilterInput id="audit-from" type="date" value={filters.startDate} onChange={e => updateFilter('startDate', e.target.value)} />
              </FilterGroup>
              <FilterGroup>
                <FilterLabel htmlFor="audit-to">{t('auditLog.to')}</FilterLabel>
                <FilterInput id="audit-to" type="date" value={filters.endDate} onChange={e => updateFilter('endDate', e.target.value)} />
              </FilterGroup>
            </FilterRow>
            <FilterGroup>
              <FilterLabel htmlFor="audit-search">{t('auditLog.search')}</FilterLabel>
              <FilterInput
                id="audit-search"
                type="search"
                placeholder={t('auditLog.searchHint')}
                value={filters.search}
                onChange={e => updateFilter('search', e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') applyFilters(); }}
              />
            </FilterGroup>
            <FilterActions>
              <Button type="button" $variant="primary" onClick={applyFilters}>
                <Search size={14} aria-hidden="true" /> {t('auditLog.show')}
              </Button>
              {activeFilterCount > 0 && (
                <Button type="button" $variant="outline" onClick={clearFilters}>{t('auditLog.clear')}</Button>
              )}
              {canExport && (
                <Button type="button" $variant="outline" onClick={exportRange}>
                  <Download size={14} aria-hidden="true" /> {t('auditLog.export')}
                </Button>
              )}
            </FilterActions>
          </FilterBar>
        </CollapsibleFilterBar>

        {error && <ErrorMessage>{error}</ErrorMessage>}
        {loading && <LoadingSpinner />}

        {!loading && !error && logs.length === 0 && (
          <EmptyState icon={History} title={t('auditLog.empty')} message={activeFilterCount ? t('auditLog.emptyFiltered') : t('auditLog.emptyNew')} />
        )}

        {!loading && logs.length > 0 && (
          <>
            {/* On a phone: a card for each record */}
            <MobileCardsList>
              {logs.map(log => (
                <StatusCard key={log._id}>
                  <StatusCardHeader>
                    <StatusCardTitle>{what(log)}</StatusCardTitle>
                    <Badge>{actionWords(log.action)}</Badge>
                  </StatusCardHeader>
                  <StatusCardDetail><StatusCardLabel>{t('auditLog.when')}</StatusCardLabel>{formatDate(log.createdAt, 'dateTime')}</StatusCardDetail>
                  <StatusCardDetail><StatusCardLabel>{t('auditLog.who')}</StatusCardLabel>{who(log)}</StatusCardDetail>
                  {log.metadata?.reason && (
                    <StatusCardDetail><StatusCardLabel>{t('auditLog.why')}</StatusCardLabel>{log.metadata.reason}</StatusCardDetail>
                  )}
                  <Changes log={log} />
                </StatusCard>
              ))}
            </MobileCardsList>

            <ResponsiveTableContainer>
              <Table>
                <thead>
                  <tr>
                    <Th>{t('auditLog.when')}</Th>
                    <Th>{t('auditLog.action')}</Th>
                    <Th>{t('auditLog.what')}</Th>
                    <Th>{t('auditLog.who')}</Th>
                    <Th>{t('auditLog.why')}</Th>
                    <Th>{t('auditLog.changed')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map(log => (
                    <tr key={log._id}>
                      <Td>{formatDate(log.createdAt, 'dateTime')}</Td>
                      <Td><Badge>{actionWords(log.action)}</Badge> {categoryWords(log.category)}</Td>
                      <Td>{what(log)}</Td>
                      <Td>{who(log)}</Td>
                      <Td>{log.metadata?.reason || ''}</Td>
                      <Td><Changes log={log} /></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </ResponsiveTableContainer>

            {pagination.pages > 1 && (
              <Pagination currentPage={pagination.page} totalPages={pagination.pages} onPageChange={goToPage} />
            )}
          </>
        )}
      </Content>
    </PageContainer>
  );
}

AuditLog.propTypes = {
  user: PropTypes.shape({ permissions: PropTypes.array })
};

export default AuditLog;
