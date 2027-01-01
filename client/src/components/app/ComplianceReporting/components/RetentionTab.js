// client/src/components/app/ComplianceReporting/components/RetentionTab.js
// The Retention tab: the policies with their state, the row that adds one, and the
// encryption status. Data and actions in hooks/useRetention.js.

import React from 'react';

import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import styled, { useTheme } from 'styled-components';

import { Edit3, CheckCircle2 } from 'lucide-react';

import { Button, LoadingSpinner, Table, Th, Td, Input } from '../../common';

import { EncryptionStatus } from './EncryptionStatus';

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
  EmptyRow,
  RetentionStatusBadge,
  ActionButtonGroup
} from './complianceStyles';
import { formatDateShort } from '../utils/format';
import { formatNumber } from '../../../../i18n/format';

const InlineInput = styled(Input)`
  height: 28px;
  font-size: 12px;
  width: 60px;
  padding: 2px 6px;
`;

export function RetentionTab({ retention, loading, canManage }) {
  const {
    retentionStatus,
    encryptionStatus,
    editingPolicyId,
    editForm,
    setEditForm,
    handleStartEdit,
    handleSaveEdit,
    handleCancelEdit,
    handleReviewPolicy,
    newPolicy,
    setNewPolicy,
    recordTypes,
    handleStartNewPolicy,
    handleSaveNewPolicy
  } = retention;
  const { t } = useTranslation('compliance');
  const theme = useTheme();

  return (
    loading ? <LoadingSpinner /> : (
      <>
        <SummaryCards>
          <SummaryCard>
            <SummaryValue>{retentionStatus.summary?.total || 0}</SummaryValue>
            <SummaryLabel>{t('retention.total')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.success}>{retentionStatus.summary?.healthy || 0}</SummaryValue>
            <SummaryLabel>{t('retention.healthy')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.warning}>{retentionStatus.summary?.approaching || 0}</SummaryValue>
            <SummaryLabel>{t('retention.approaching')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.error}>{retentionStatus.summary?.pastRetention || 0}</SummaryValue>
            <SummaryLabel>{t('retention.past')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.info}>{retentionStatus.summary?.overallScore != null ? `${retentionStatus.summary.overallScore}%` : '-'}</SummaryValue>
            <SummaryLabel>{t('retention.score')}</SummaryLabel>
          </SummaryCard>
        </SummaryCards>

        {canManage && !newPolicy && (
          <FilterRow>
            <Button $variant="primary" onClick={handleStartNewPolicy}>{t('retention.add')}</Button>
          </FilterRow>
        )}
        {canManage && newPolicy && (
          <FilterRow>
            <FilterGroup>
              <FilterLabel>{t('retention.kind')}</FilterLabel>
              <SmallSelect value={newPolicy.modelName} onChange={e => setNewPolicy(f => ({ ...f, modelName: e.target.value }))}>
                {recordTypes.length === 0 && <option value="">{t('retention.allHave')}</option>}
                {recordTypes.map(type => <option key={type.modelName} value={type.modelName}>{type.label}</option>)}
              </SmallSelect>
            </FilterGroup>
            <FilterGroup>
              <FilterLabel>{t('retention.years')}</FilterLabel>
              <SmallInput type="number" min={1} max={99} value={newPolicy.retentionYears} onChange={e => setNewPolicy(f => ({ ...f, retentionYears: parseInt(e.target.value, 10) || '' }))} />
            </FilterGroup>
            <FilterGroup>
              <FilterLabel>{t('retention.basisOptional')}</FilterLabel>
              <SmallInput value={newPolicy.regulatoryBasis} onChange={e => setNewPolicy(f => ({ ...f, regulatoryBasis: e.target.value }))} />
            </FilterGroup>
            <Button $variant="primary" onClick={handleSaveNewPolicy} disabled={recordTypes.length === 0} style={{ height: 36 }}>{t('common.save')}</Button>
            <Button $variant="outline" onClick={() => setNewPolicy(null)} style={{ height: 36 }}>{t('common.cancel')}</Button>
          </FilterRow>
        )}

        <Table>
          <thead>
            <tr>
              <Th>{t('retention.kind')}</Th>
              <Th>{t('retention.keptYears')}</Th>
              <Th>{t('retention.basis')}</Th>
              <Th>{t('retention.records')}</Th>
              <Th>{t('retention.oldest')}</Th>
              <Th>{t('common.status')}</Th>
              <Th>{t('retention.lastReviewed')}</Th>
              <Th>{t('common.actions')}</Th>
            </tr>
          </thead>
          <tbody>
            {(retentionStatus.policies || []).length === 0 ? (
              <tr><EmptyRow colSpan={8}>{t('retention.none')}</EmptyRow></tr>
            ) : (retentionStatus.policies || []).map(policy => {
              const isEditing = editingPolicyId === (policy.policyId || policy._id);
              return (
                <tr key={policy.policyId || policy._id || policy.entityType}>
                  <Td style={{ fontWeight: 500 }}>{policy.entityType}</Td>
                  <Td>
                    {isEditing ? (
                      <InlineInput
                        type="number"
                        min="1"
                        max="99"
                        value={editForm.retentionYears}
                        onChange={e => setEditForm(f => ({ ...f, retentionYears: parseInt(e.target.value) || '' }))}
                      />
                    ) : (
                      t('retention.yearsOf', { count: policy.retentionYears })
                    )}
                  </Td>
                  <Td>{isEditing ? (
                    <SmallInput
                      value={editForm.regulatoryBasis}
                      onChange={e => setEditForm(f => ({ ...f, regulatoryBasis: e.target.value }))}
                      style={{ width: 160 }}
                    />
                  ) : (
                    policy.regulatoryBasis || '-'
                  )}</Td>
                  <Td>{policy.totalRecords != null ? formatNumber(policy.totalRecords) : '-'}</Td>
                  <Td>{formatDateShort(policy.oldestRecordDate)}</Td>
                  <Td>
                    <RetentionStatusBadge $status={policy.status}>
                      {t(`retention.statuses.${policy.status || 'unknown'}`)}
                    </RetentionStatusBadge>
                  </Td>
                  <Td>{policy.lastReviewedAt ? formatDateShort(policy.lastReviewedAt) : t('retention.never')}</Td>
                  <Td>
                    <ActionButtonGroup>
                      {isEditing ? (
                        <>
                          <Button $size="sm" $variant="primary" onClick={handleSaveEdit}>{t('common.save')}</Button>
                          <Button $size="sm" $variant="outline" onClick={handleCancelEdit}>{t('common.cancel')}</Button>
                        </>
                      ) : canManage ? (
                        <>
                          <Button $size="sm" $variant="outline" onClick={() => handleStartEdit(policy)} title={t('retention.edit')}>
                            <Edit3 size={12} />
                          </Button>
                          <Button $size="sm" $variant="outline" onClick={() => handleReviewPolicy(policy.policyId || policy._id)} title={t('retention.markReviewed')}>
                            <CheckCircle2 size={12} />
                          </Button>
                        </>
                      ) : null}
                    </ActionButtonGroup>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>

        {encryptionStatus && <EncryptionStatus encryptionStatus={encryptionStatus} />}
      </>
    )
  );
}

RetentionTab.propTypes = {
  // What useRetention returns
  retention: PropTypes.object.isRequired,
  loading: PropTypes.bool.isRequired,
  canManage: PropTypes.bool.isRequired
};

export default RetentionTab;
