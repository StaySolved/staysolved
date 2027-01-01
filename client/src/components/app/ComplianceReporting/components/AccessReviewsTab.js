// client/src/components/app/ComplianceReporting/components/AccessReviewsTab.js
// The Access Reviews tab: totals, starting a review cycle, the reviews with their
// decisions, and the dormant and over-privileged accounts.
// Data and actions in hooks/useAccessReviews.js.

import React from 'react';

import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import styled, { useTheme } from 'styled-components';

import { Shield, CheckCircle2, X } from 'lucide-react';

import { formatDay } from '../../../../i18n/format';

import { Button, LoadingSpinner, Table, Th, Td, Badge, Pagination } from '../../common';

import {
  FilterGroup,
  FilterLabel,
  SmallInput,
  SummaryCards,
  SummaryCard,
  SummaryValue,
  SummaryLabel,
  EmptyRow,
  RetentionStatusBadge,
  ActionButtonGroup,
  SectionTitle,
  SubSection
} from './complianceStyles';
import { formatDate } from '../utils/format';

const DecisionBadge = styled(Badge)`
  font-size: 11px;
  padding: 2px 8px;
  background: ${({ theme, $decision }) => {
    switch ($decision) {
      case 'approved': return theme.colors.status.success + '20';
      case 'revoke': return theme.colors.status.error + '20';
      case 'reduce': return theme.colors.status.warning + '20';
      default: return theme.colors.neutral.background;
    }
  }};
  color: ${({ theme, $decision }) => {
    switch ($decision) {
      case 'approved': return theme.colors.status.success;
      case 'revoke': return theme.colors.status.error;
      case 'reduce': return theme.colors.status.warning;
      default: return theme.colors.neutral.text.secondary;
    }
  }};
`;

const InitiateForm = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  align-items: flex-end;
`;

export function AccessReviewsTab({ reviews, loading, canManage, canConductAccessReviews }) {
  const {
    reviewDashboard,
    reviewList,
    reviewPagination,
    dormantAccounts,
    excessivePrivileges,
    fetchAccessReviews,
    showInitiateForm,
    setShowInitiateForm,
    initiateForm,
    setInitiateForm,
    handleInitiateReview,
    reviewDecision,
    setReviewDecision,
    handleReviewDecision,
    setShowSignatureModal
  } = reviews;
  const { t } = useTranslation('compliance');
  const theme = useTheme();
  // What a row reviews: a person (one with no sign-in, a wall display's account), a token, a tablet
  const what = (review) => {
    const snap = review.accessSnapshot || {};
    const name = review.reviewedUserName || review.reviewedUser?.name || '-';
    if (review.subject?.kind === 'token') return t('reviews.token', { name, kind: t(`reviews.tokenKinds.${snap.tokenKind}`, { defaultValue: snap.tokenKind || '' }) });
    if (review.subject?.kind === 'tablet') return t('reviews.tablet', { name });
    return [name, snap.noSignIn && t('reviews.noSignIn'), snap.displayAccount && t('reviews.display')].filter(Boolean).join(' · ');
  };
  const holds = (review) => {
    const snap = review.accessSnapshot || {};
    if (review.subject?.kind === 'token') return snap.actsAs ? t('reviews.actsAs', { name: snap.actsAs }) : '-';
    if (review.subject?.kind === 'tablet') return snap.place || '-';
    return snap.primaryRole?.name || '-';
  };

  return (
    loading ? <LoadingSpinner /> : (
      <>
        <SummaryCards>
          <SummaryCard>
            <SummaryValue>{reviewDashboard.byStatus?.pending || 0}</SummaryValue>
            <SummaryLabel>{t('reviews.statuses.pending')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.info}>{reviewDashboard.byStatus?.in_progress || 0}</SummaryValue>
            <SummaryLabel>{t('reviews.statuses.in_progress')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.success}>{reviewDashboard.byStatus?.completed || 0}</SummaryValue>
            <SummaryLabel>{t('reviews.statuses.completed')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue $color={theme.colors.status.error}>{reviewDashboard.overdue || 0}</SummaryValue>
            <SummaryLabel>{t('reviews.overdue')}</SummaryLabel>
          </SummaryCard>
          <SummaryCard>
            <SummaryValue>{reviewDashboard.total || 0}</SummaryValue>
            <SummaryLabel>{t('reviews.total')}</SummaryLabel>
          </SummaryCard>
        </SummaryCards>

        <div style={{ marginBottom: 16 }}>
          {!showInitiateForm ? (
            canManage && (
              <Button $variant="primary" onClick={() => setShowInitiateForm(true)}>
                {t('reviews.start')}
              </Button>
            )
          ) : (
            <InitiateForm>
              <FilterGroup>
                <FilterLabel>{t('reviews.period')}</FilterLabel>
                <SmallInput
                  placeholder={t('reviews.periodExample')}
                  value={initiateForm.reviewPeriod}
                  onChange={e => setInitiateForm(f => ({ ...f, reviewPeriod: e.target.value }))}
                />
              </FilterGroup>
              <FilterGroup>
                <FilterLabel>{t('reviews.due')}</FilterLabel>
                <SmallInput
                  type="date"
                  value={initiateForm.dueDate}
                  onChange={e => setInitiateForm(f => ({ ...f, dueDate: e.target.value }))}
                />
              </FilterGroup>
              <Button $variant="primary" onClick={handleInitiateReview} style={{ height: 36 }}>{t('reviews.create')}</Button>
              <Button $variant="outline" onClick={() => setShowInitiateForm(false)} style={{ height: 36 }}>{t('common.cancel')}</Button>
            </InitiateForm>
          )}
        </div>

        <SectionTitle>{t('reviews.list')}</SectionTitle>
        <Table>
          <thead>
            <tr>
              <Th>{t('reviews.what')}</Th>
              <Th>{t('reviews.periodShort')}</Th>
              <Th>{t('reviews.holds')}</Th>
              <Th>{t('reviews.permissions')}</Th>
              <Th>{t('common.status')}</Th>
              <Th>{t('reviews.decision')}</Th>
              <Th>{t('reviews.due')}</Th>
              {canConductAccessReviews && <Th>{t('common.actions')}</Th>}
            </tr>
          </thead>
          <tbody>
            {reviewList.length === 0 ? (
              <tr><EmptyRow colSpan={canConductAccessReviews ? 8 : 7}>{t('reviews.none')}</EmptyRow></tr>
            ) : reviewList.map(review => {
              const isEditing = reviewDecision[review._id];
              return (
                <tr key={review._id}>
                  <Td>{what(review)}</Td>
                  <Td>{review.reviewPeriod}</Td>
                  <Td>{holds(review)}</Td>
                  <Td>{review.subject?.kind === 'person' || !review.subject ? (review.accessSnapshot?.permissionCount || '-') : '-'}</Td>
                  <Td>
                    <RetentionStatusBadge $status={review.status === 'completed' ? 'healthy' : review.status === 'in_progress' ? 'approaching_expiry' : 'unknown'}>
                      {t(`reviews.statuses.${review.status}`, { defaultValue: review.status })}
                    </RetentionStatusBadge>
                  </Td>
                  <Td><DecisionBadge $decision={review.decision}>{t(`reviews.decisions.${review.decision}`, { defaultValue: review.decision })}</DecisionBadge></Td>
                  {/* A day, not a moment: the shared formatter keeps it from showing a day early west of UTC */}
                  <Td>{formatDay(review.dueDate) || '-'}</Td>
                  {canConductAccessReviews && (
                    <Td>
                      {review.status !== 'completed' ? (
                        isEditing ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 200 }}>
                            <SmallInput
                              placeholder={t('reviews.notes')}
                              value={reviewDecision[review._id]?.notes || ''}
                              onChange={e => setReviewDecision(prev => ({ ...prev, [review._id]: { ...prev[review._id], notes: e.target.value } }))}
                              style={{ width: '100%' }}
                            />
                            <ActionButtonGroup>
                              <Button $size="sm" $variant="primary" onClick={() => handleReviewDecision(review._id, 'approved', reviewDecision[review._id]?.notes)} title={t('reviews.keepIt')}>
                                <CheckCircle2 size={12} /> {t('reviews.decisions.approved')}
                              </Button>
                              <Button $size="sm" $variant="outline" onClick={() => handleReviewDecision(review._id, 'reduce', reviewDecision[review._id]?.notes)} title={t('reviews.reduceIt')} style={{ color: theme.colors.status.warning }}>
                                {t('reviews.decisions.reduce')}
                              </Button>
                              <Button $size="sm" $variant="outline" onClick={() => handleReviewDecision(review._id, 'revoke', reviewDecision[review._id]?.notes)} title={t('reviews.revokeIt')} style={{ color: theme.colors.status.error }}>
                                {t('reviews.decisions.revoke')}
                              </Button>
                              <Button $size="sm" $variant="outline" onClick={() => setReviewDecision(prev => { const n = { ...prev }; delete n[review._id]; return n; })}>
                                <X size={12} />
                              </Button>
                            </ActionButtonGroup>
                          </div>
                        ) : (
                          <ActionButtonGroup>
                            {review.decision === 'pending' ? (
                              <Button $size="sm" $variant="outline" onClick={() => setReviewDecision(prev => ({ ...prev, [review._id]: { notes: '' } }))}>
                                {t('reviews.review')}
                              </Button>
                            ) : (
                              <Button $size="sm" $variant="primary" onClick={() => setShowSignatureModal(review._id)} title={t('reviews.signToFinish')}>
                                <Shield size={12} /> {t('reviews.sign')}
                              </Button>
                            )}
                          </ActionButtonGroup>
                        )
                      ) : (
                        <span style={{ fontSize: 11, color: theme.colors.status.success }}>
                          {review.signature?.signedByName ? t('reviews.signedBy', { name: review.signature.signedByName }) : t('reviews.signedDone')}
                        </span>
                      )}
                    </Td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </Table>
        {reviewPagination.pages > 1 && (
          <Pagination
            currentPage={reviewPagination.page}
            totalPages={reviewPagination.pages}
            onPageChange={(p) => fetchAccessReviews(p)}
          />
        )}

        {dormantAccounts.length > 0 && (
          <SubSection>
            <SectionTitle>{t('reviews.dormant', { count: dormantAccounts.length })}</SectionTitle>
            <Table>
              <thead>
                <tr>
                  <Th>{t('common.name')}</Th>
                  <Th>{t('common.email')}</Th>
                  <Th>{t('access.role')}</Th>
                  <Th>{t('access.lastSignIn')}</Th>
                  <Th>{t('access.twoFactor')}</Th>
                </tr>
              </thead>
              <tbody>
                {dormantAccounts.map(acc => (
                  <tr key={acc._id}>
                    <Td>{acc.name}</Td>
                    <Td>{acc.email}</Td>
                    <Td>{acc.dynamicRole?.name || '-'}</Td>
                    <Td>{formatDate(acc.lastLoginAt)}</Td>
                    <Td>{acc.twoFactorEnabled ? t('encryption.on') : t('encryption.off')}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </SubSection>
        )}

        {excessivePrivileges.length > 0 && (
          <SubSection>
            <SectionTitle>{t('reviews.wide', { count: excessivePrivileges.length })}</SectionTitle>
            <Table>
              <thead>
                <tr>
                  <Th>{t('common.name')}</Th>
                  <Th>{t('common.email')}</Th>
                  <Th>{t('access.role')}</Th>
                  <Th>{t('reviews.moreRoles')}</Th>
                  <Th>{t('reviews.permissions')}</Th>
                  <Th>{t('reviews.administrator')}</Th>
                </tr>
              </thead>
              <tbody>
                {excessivePrivileges.map(acc => (
                  <tr key={acc._id}>
                    <Td>{acc.name}</Td>
                    <Td>{acc.email}</Td>
                    <Td>{acc.primaryRole || '-'}</Td>
                    <Td>{acc.additionalRoleCount || 0}</Td>
                    <Td>{acc.permissionCount}</Td>
                    <Td>{acc.isSuperAdmin ? t('encryption.yes') : t('reviews.no')}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </SubSection>
        )}
      </>
    )
  );
}

AccessReviewsTab.propTypes = {
  // What useAccessReviews returns
  reviews: PropTypes.object.isRequired,
  loading: PropTypes.bool.isRequired,
  canManage: PropTypes.bool.isRequired,
  canConductAccessReviews: PropTypes.bool.isRequired
};

export default AccessReviewsTab;
