// client/src/components/app/ComplianceReporting/components/PasswordStatusTab.js
// The Password Status tab: accounts whose password has expired, is about to, or must be changed.

import React from 'react';

import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import styled, { useTheme } from 'styled-components';

import { LoadingSpinner, Table, Th, Td, Badge } from '../../common';

import {
  SummaryCards,
  SummaryCard,
  SummaryValue,
  SummaryLabel,
  EmptyRow
} from './complianceStyles';
import { formatDateShort } from '../utils/format';

const StatusBadge = styled(Badge)`
  font-size: 11px;
  padding: 2px 8px;
  background: ${({ theme, $status }) => {
    switch ($status) {
      case 'expired': return theme.colors.status.error + '20';
      case 'expiring_soon': return theme.colors.status.warning + '20';
      case 'must_change': return theme.colors.status.error + '20';
      case 'no_expiry_set': return theme.colors.neutral.background;
      default: return theme.colors.status.info + '20';
    }
  }};
  color: ${({ theme, $status }) => {
    switch ($status) {
      case 'expired': case 'must_change': return theme.colors.status.error;
      case 'expiring_soon': return theme.colors.status.warning;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
`;

export function PasswordStatusTab({ passwordData, loading }) {
  const { t } = useTranslation('compliance');
  const theme = useTheme();
  return (
    loading ? <LoadingSpinner /> : (
      <>
        <SummaryCards>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.error}>{passwordData.summary?.expired || 0}</SummaryValue>
            <SummaryLabel>{t('passwords.statuses.expired')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.warning}>{passwordData.summary?.expiringSoon || 0}</SummaryValue>
            <SummaryLabel>{t('passwords.statuses.expiring_soon')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.error}>{passwordData.summary?.mustChange || 0}</SummaryValue>
            <SummaryLabel>{t('passwords.statuses.must_change')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue>{passwordData.summary?.noExpirySet || 0}</SummaryValue>
            <SummaryLabel>{t('passwords.statuses.no_expiry_set')}</SummaryLabel>
          </SummaryCard>
        </SummaryCards>

        <Table>
          <thead>
            <tr>
              <Th>{t('common.name')}</Th>
              <Th>{t('common.email')}</Th>
              <Th>{t('access.role')}</Th>
              <Th>{t('common.status')}</Th>
              <Th>{t('passwords.daysLeft')}</Th>
              <Th>{t('passwords.lastChanged')}</Th>
            </tr>
          </thead>
          <tbody>
            {(passwordData.users || []).length === 0 ? (
              <tr><EmptyRow colSpan={6}>{t('passwords.none')}</EmptyRow></tr>
            ) : (passwordData.users || []).map(user => (
              <tr key={user.id}>
                <Td>{user.name}</Td>
                <Td>{user.email}</Td>
                <Td>{user.role}</Td>
                <Td>
                  <StatusBadge $status={user.status}>
                    {t(`passwords.statuses.${user.status}`, { defaultValue: user.status })}
                  </StatusBadge>
                </Td>
                <Td>{user.daysRemaining !== null ? user.daysRemaining : '-'}</Td>
                <Td>{formatDateShort(user.passwordChangedAt)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </>
    )
  );
}

PasswordStatusTab.propTypes = {
  // { users, summary }
  passwordData: PropTypes.object.isRequired,
  loading: PropTypes.bool.isRequired
};

export default PasswordStatusTab;
