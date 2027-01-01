// client/src/components/app/ComplianceReporting/components/LoginHistoryTab.js
// The Login History tab: sign-ins, sign-outs and failed attempts, a page at a time.

import React from 'react';

import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import { LoadingSpinner, Table, Th, Td, Badge, Pagination } from '../../common';

import {
  EmptyRow
} from './complianceStyles';
import { formatDate } from '../utils/format';

export function LoginHistoryTab({ loginHistory, pagination, onPage, loading }) {
  const { t } = useTranslation('compliance');
  const loginPagination = pagination;
  const fetchLoginHistory = onPage;

  return (
    loading ? <LoadingSpinner /> : (
      <>
        <Table>
          <thead>
            <tr>
              <Th>{t('signIns.when')}</Th>
              <Th>{t('signIns.what')}</Th>
              <Th>{t('signIns.who')}</Th>
              <Th>{t('access.role')}</Th>
              <Th>{t('signIns.ip')}</Th>
              <Th>{t('signIns.details')}</Th>
            </tr>
          </thead>
          <tbody>
            {loginHistory.length === 0 ? (
              <tr><EmptyRow colSpan={6}>{t('signIns.none')}</EmptyRow></tr>
            ) : loginHistory.map(log => (
              <tr key={log._id}>
                <Td>{formatDate(log.createdAt)}</Td>
                <Td><Badge>{t(`signIns.actions.${log.action}`, { defaultValue: log.action })}</Badge></Td>
                <Td>{log.performedByName || log.entityName || '-'}</Td>
                <Td>{log.performedByRole || '-'}</Td>
                <Td>{log.metadata?.ip || '-'}</Td>
                <Td>{log.after?.loginCount ? t('signIns.signInNumber', { number: log.after.loginCount }) : log.after?.loginAttempts ? t('signIns.attemptNumber', { number: log.after.loginAttempts }) : '-'}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {loginPagination.pages > 1 && (
          <Pagination
            currentPage={loginPagination.page}
            totalPages={loginPagination.pages}
            onPageChange={(p) => fetchLoginHistory(p)}
          />
        )}
      </>
    )
  );
}

LoginHistoryTab.propTypes = {
  loginHistory: PropTypes.array.isRequired,
  pagination: PropTypes.object.isRequired,
  onPage: PropTypes.func.isRequired,
  loading: PropTypes.bool.isRequired
};

export default LoginHistoryTab;
