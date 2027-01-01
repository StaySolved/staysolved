// client/src/components/app/ComplianceReporting/components/UserAccessTab.js
// The User Access tab: every account with its role, two-factor state and last sign-in.

import React from 'react';

import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import { LoadingSpinner, Table, Th, Td } from '../../common';

import {
  EmptyRow
} from './complianceStyles';
import { formatDate, formatDateShort } from '../utils/format';

export function UserAccessTab({ users, loading }) {
  const { t } = useTranslation('compliance');
  const userAccessData = users;

  return (
    loading ? <LoadingSpinner /> : (
      <Table>
        <thead>
          <tr>
            <Th>{t('common.name')}</Th>
            <Th>{t('common.email')}</Th>
            <Th>{t('access.role')}</Th>
            <Th>{t('access.twoFactor')}</Th>
            <Th>{t('access.lastSignIn')}</Th>
            <Th>{t('access.passwordExpires')}</Th>
          </tr>
        </thead>
        <tbody>
          {userAccessData.length === 0 ? (
            <tr><EmptyRow colSpan={6}>{t('access.none')}</EmptyRow></tr>
          ) : userAccessData.map(user => (
            <tr key={user.id}>
              <Td>{user.name}</Td>
              <Td>{user.email}</Td>
              <Td>{user.primaryRole?.name || t('access.noRole')}</Td>
              <Td>{user.twoFactorEnabled ? t('encryption.on') : t('encryption.off')}</Td>
              <Td>{formatDate(user.lastLoginAt)}</Td>
              <Td>{formatDateShort(user.passwordExpiresAt)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    )
  );
}

UserAccessTab.propTypes = {
  users: PropTypes.array.isRequired,
  loading: PropTypes.bool.isRequired
};

export default UserAccessTab;
