// client/src/components/app/ComplianceReporting/components/SecurityEventsTab.js
// The Security Events tab: totals, filters, the events and acknowledging one in its row.
// Data and actions in hooks/useSecurityEvents.js.

import React from 'react';

import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import styled, { useTheme } from 'styled-components';

import { Download, Search, CheckCircle2, X } from 'lucide-react';

import { Button, LoadingSpinner, Table, Th, Td, Badge, Pagination } from '../../common';

import {
  FilterRow,
  FilterGroup,
  FilterLabel,
  SmallInput,
  SmallSelect,
  SummaryCards,
  SummaryCard,
  SummaryValue,
  SummaryLabel,
  EmptyRow
} from './complianceStyles';
import { formatDate } from '../utils/format';

const SEVERITIES = ['critical', 'warning', 'info'];

// The kinds of security event the server raises (its utils/securityEventEmitter.js callers)
const EVENT_TYPES = ['FAILED_LOGIN', 'ACCOUNT_LOCKED', 'ACCOUNT_UNLOCKED', 'BRUTE_FORCE_DETECTED', 'ACCESS_DENIED', 'PERMISSION_ESCALATION_ATTEMPT', 'FAILED_ELECTRONIC_SIGNATURE', 'RATE_LIMIT_EXCEEDED', 'SUSPICIOUS_REQUEST', 'CONFIGURATION_CHANGE', 'DATA_EXPORT', 'ROLE_CREATED', 'ROLE_UPDATED', 'ROLE_DELETED', 'ROLE_ASSIGNED', 'ROLE_REMOVED', 'USER_CREATED', 'USER_DEACTIVATED', 'USER_TERMINATED', 'PASSWORD_CHANGED', 'PASSWORD_ADMIN_RESET', 'TWO_FACTOR_ENABLED', 'TWO_FACTOR_DISABLED', 'TWO_FACTOR_ADMIN_RESET', 'ACCESS_REVIEW_INITIATED', 'ACCESS_REVOCATION', 'SUPER_ADMIN_ACTION'];

const SeverityBadge = styled(Badge)`
  font-size: 11px;
  padding: 2px 8px;
  background: ${({ theme, $severity }) => {
    switch ($severity) {
      case 'critical': return theme.colors.status.error + '20';
      case 'warning': return theme.colors.status.warning + '20';
      default: return theme.colors.status.info + '20';
    }
  }};
  color: ${({ theme, $severity }) => {
    switch ($severity) {
      case 'critical': return theme.colors.status.error;
      case 'warning': return theme.colors.status.warning;
      default: return theme.colors.status.info;
    }
  }};
`;

const TruncatedTd = styled(Td)`
  max-width: 300px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export function SecurityEventsTab({ security, loading, canManage, canExport }) {
  const {
    securityEvents,
    securityPagination,
    securitySummary,
    securityFilters,
    setSecurityFilters,
    fetchSecurityEvents,
    handleExportSecurityEvents,
    acknowledgingEvent,
    setAcknowledgingEvent,
    acknowledgingResolution,
    setAcknowledgingResolution,
    handleAcknowledgeEvent
  } = security;
  const { t } = useTranslation('compliance');
  const theme = useTheme();

  return (
    loading ? <LoadingSpinner /> : (
      <>
        <SummaryCards>
          <SummaryCard>
            <SummaryValue>{securitySummary.total || 0}</SummaryValue>
            <SummaryLabel>{t('security.total')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.error}>{securitySummary.bySeverity?.critical || 0}</SummaryValue>
            <SummaryLabel>{t('security.severities.critical')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.warning}>{securitySummary.bySeverity?.warning || 0}</SummaryValue>
            <SummaryLabel>{t('security.severities.warning')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.info}>{securitySummary.unacknowledged || 0}</SummaryValue>
            <SummaryLabel>{t('security.open')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue>{securitySummary.last24h || 0}</SummaryValue>
            <SummaryLabel>{t('security.last24')}</SummaryLabel>
          </SummaryCard>
        </SummaryCards>

        <FilterRow>
          <FilterGroup>
            <FilterLabel>{t('security.type')}</FilterLabel>
            <SmallSelect value={securityFilters.eventType} onChange={e => setSecurityFilters(f => ({ ...f, eventType: e.target.value }))}>
              <option value="">{t('security.allTypes')}</option>
              {EVENT_TYPES.map(type => <option key={type} value={type}>{t(`security.types.${type}`)}</option>)}
            </SmallSelect>
          </FilterGroup>
          <FilterGroup>
            <FilterLabel>{t('security.severity')}</FilterLabel>
            <SmallSelect value={securityFilters.severity} onChange={e => setSecurityFilters(f => ({ ...f, severity: e.target.value }))}>
              <option value="">{t('security.all')}</option>
              {SEVERITIES.map(one => <option key={one} value={one}>{t(`security.severities.${one}`)}</option>)}
            </SmallSelect>
          </FilterGroup>
          <FilterGroup>
            <FilterLabel>{t('common.status')}</FilterLabel>
            <SmallSelect value={securityFilters.acknowledged} onChange={e => setSecurityFilters(f => ({ ...f, acknowledged: e.target.value }))}>
              <option value="">{t('security.all')}</option>
              <option value="false">{t('security.open')}</option>
              <option value="true">{t('security.acknowledgedState')}</option>
            </SmallSelect>
          </FilterGroup>
          <Button $variant="outline" onClick={() => fetchSecurityEvents(1)} style={{ height: 36 }}>
            <Search size={14} /> {t('security.filter')}
          </Button>
          {canExport && (
            <Button $variant="outline" onClick={handleExportSecurityEvents} style={{ height: 36 }}>
              <Download size={14} /> {t('security.export')}
            </Button>
          )}
        </FilterRow>

        <Table>
          <thead>
            <tr>
              <Th>{t('signIns.when')}</Th>
              <Th>{t('security.type')}</Th>
              <Th>{t('security.severity')}</Th>
              <Th>{t('signIns.who')}</Th>
              <Th>{t('security.description')}</Th>
              <Th>{t('common.status')}</Th>
              <Th>{t('common.actions')}</Th>
            </tr>
          </thead>
          <tbody>
            {securityEvents.length === 0 ? (
              <tr><EmptyRow colSpan={7}>{t('security.none')}</EmptyRow></tr>
            ) : securityEvents.map(event => (
              <tr key={event._id}>
                <Td>{formatDate(event.createdAt)}</Td>
                <Td><Badge>{t(`security.types.${event.eventType}`, { defaultValue: (event.eventType || '').replace(/_/g, ' ') })}</Badge></Td>
                <Td><SeverityBadge $severity={event.severity}>{t(`security.severities.${event.severity}`, { defaultValue: event.severity })}</SeverityBadge></Td>
                <Td>{event.userName || event.userId?.name || '-'}</Td>
                <TruncatedTd title={event.description}>{event.description || '-'}</TruncatedTd>
                <Td>{event.acknowledged ? t('security.acknowledgedState') : t('security.open')}</Td>
                <Td>
                  {!event.acknowledged && canManage && (
                    acknowledgingEvent === event._id ? (
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <SmallInput
                          placeholder={t('security.notes')}
                          value={acknowledgingResolution}
                          onChange={e => setAcknowledgingResolution(e.target.value)}
                          style={{ width: 140 }}
                        />
                        <Button $size="sm" $variant="primary" onClick={() => { handleAcknowledgeEvent(event._id, acknowledgingResolution); setAcknowledgingEvent(null); setAcknowledgingResolution(''); }}>
                          <CheckCircle2 size={12} />
                        </Button>
                        <Button $size="sm" $variant="outline" onClick={() => { setAcknowledgingEvent(null); setAcknowledgingResolution(''); }}>
                          <X size={12} />
                        </Button>
                      </div>
                    ) : (
                      <Button $size="sm" $variant="outline" onClick={() => setAcknowledgingEvent(event._id)} title={t('security.acknowledge')}>
                        <CheckCircle2 size={12} />
                      </Button>
                    )
                  )}
                  {event.acknowledged && event.resolution && (
                    <span style={{ fontSize: 11, color: theme.colors.neutral.text.secondary }} title={event.resolution}>
                      {event.resolution.length > 30 ? event.resolution.slice(0, 30) + '...' : event.resolution}
                    </span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {securityPagination.pages > 1 && (
          <Pagination
            currentPage={securityPagination.page}
            totalPages={securityPagination.pages}
            onPageChange={(p) => fetchSecurityEvents(p)}
          />
        )}
      </>
    )
  );
}

SecurityEventsTab.propTypes = {
  // What useSecurityEvents returns
  security: PropTypes.object.isRequired,
  loading: PropTypes.bool.isRequired,
  canManage: PropTypes.bool.isRequired,
  canExport: PropTypes.bool.isRequired
};

export default SecurityEventsTab;
