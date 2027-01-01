// client/src/components/app/QualityManagement/QualityDashboard.js
// Quality Dashboard - displays quality issues needing attention, holds, and dispositions
// Three columns on a computer, one under the other on a phone

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// Icons removed per design requirements

import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { usePlantTerms } from '../../../hooks';

import { useQualityDashboard } from './hooks';
import DispositionModal from './DispositionModal';
import PlaceHold from './PlaceHold';
import CheckAgain from './CheckAgain';
import QualityCalls from './QualityCalls';
import { useHoldWords } from './HoldWhere';
import ResolutionModal from '../ResolutionModal';
import QualityHoldModal from '../QualityHoldModal';

import { 
  PageContainer, 
  Content,
  PageTitle,
  ErrorMessage,
  LoadingSpinner,
  Button,
  ListContainer,
  ListItemCard,
  Badge,
  DashboardContainer,
  DashboardSection,
  MainContent,
  SecondaryText,
  // Stats components
  StatsContainer,
  StatCardComponent,
  useSignature
} from '../common';
import i18n from '../../../i18n';

// ==================== STYLED COMPONENTS ====================
// Only styles specific to Quality Dashboard

/**
 * ThreeColumnGrid - 3 columns on large desktop, 2 on medium, 1 on mobile
 * Each column is a self-contained scrollable section
 */
const ThreeColumnGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[3]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: repeat(2, 1fr);
  }
  
  @media (min-width: ${({ theme }) => theme.breakpoints.xl}) {
    grid-template-columns: repeat(3, 1fr);
    gap: ${({ theme }) => theme.spacing[4]};
  }
`;

/**
 * IssueColumn - A column container for each issue type
 * Has max-height on desktop/tablet for scrolling within column
 */
const IssueColumn = styled(DashboardSection)`
  display: flex;
  flex-direction: column;
  min-height: 200px;
  overflow: hidden; /* Prevent column from growing beyond max-height */
  
  /* Tablet: 2-column layout with capped height */
  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    max-height: 500px;
  }
  
  /* Desktop: 3-column layout with viewport-based height */
  @media (min-width: ${({ theme }) => theme.breakpoints.xl}) {
    max-height: calc(100vh - 300px);
    min-height: 400px;
  }
`;

const ColumnHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[2]};
  padding-bottom: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  flex-shrink: 0; /* Prevent header from shrinking */
  border-bottom: 2px solid ${({ $variant, theme }) => {
    switch ($variant) {
      case 'warning': return theme.colors.status.warning;
      case 'info': return theme.colors.status.info;
      case 'success': return theme.colors.status.success;
      default: return theme.colors.primary.main;
    }
  }};
`;

const ColumnTitle = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};

  svg {
    color: ${({ $variant, theme }) => {
      switch ($variant) {
        case 'warning': return theme.colors.status.warning;
        case 'info': return theme.colors.status.info;
        case 'success': return theme.colors.status.success;
        default: return theme.colors.primary.text;
      }
    }};
  }
`;

const CountBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  padding: 0 ${({ theme }) => theme.spacing[2]};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  background-color: ${({ $variant, theme }) => {
    switch ($variant) {
      case 'warning': return theme.colors.status.warning;
      case 'info': return theme.colors.status.info;
      case 'success': return theme.colors.status.success;
      default: return theme.colors.primary.main;
    }
  }};
  color: white;
`;

const ScrollableList = styled(ListContainer)`
  flex: 1;
  overflow-y: auto;
  min-height: 0; /* Critical for flex children to allow shrinking */
  padding-right: ${({ theme }) => theme.spacing[1]}; /* Space for scrollbar */
  
  /* Custom scrollbar for better UX */
  &::-webkit-scrollbar {
    width: 6px;
  }
  
  &::-webkit-scrollbar-track {
    background: ${({ theme }) => theme.colors.neutral.background.main};
    border-radius: 3px;
  }
  
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.neutral.border.main};
    border-radius: 3px;
    
    &:hover {
      background: ${({ theme }) => theme.colors.neutral.fill.soft};
    }
  }
`;

const IssueCardContainer = styled(ListItemCard)`
  border-left: 3px solid ${({ $variant, theme }) => {
    switch ($variant) {
      case 'needsFollowup': return theme.colors.status.warning;
      case 'notOnHold': return theme.colors.status.info;
      case 'pending': return theme.colors.primary.main;
      default: return theme.colors.neutral.border.main;
    }
  }};
`;

const IssueTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  
  /* Truncate long titles */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;

const LineBadge = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.primary.text};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const DetailsGrid = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[2]};
  border-top: 1px dashed ${({ theme }) => theme.colors.neutral.border.light};
`;

const DetailItem = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};

  svg {
    flex-shrink: 0;
    margin-top: 1px;
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }
`;

const ProductsList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[1]};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

const IssueFooter = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[2]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const TimestampText = styled(SecondaryText)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
`;

const NotOnHoldReason = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-style: italic;
  border-left: 2px solid ${({ theme }) => theme.colors.status.info};
`;

const EmptyColumnState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[6]} ${({ theme }) => theme.spacing[4]};
  text-align: center;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  flex: 1;
  
  svg {
    margin-bottom: ${({ theme }) => theme.spacing[2]};
    opacity: 0.5;
  }
`;

const EmptyTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const EmptyMessage = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

// ==================== ISSUE CARD COMPONENT ====================

function QualityIssueCard({ issue, variant, onAction, may = {} }) {
  const { t } = useTranslation('quality');
  const terms = usePlantTerms();
  const qualityHold = issue.qualityHold || {};
  const holdDetails = qualityHold.holdDetails || {};
  // How much and where, in the plant's units (a hold from before places says its location)
  const holdWords = useHoldWords()(qualityHold);

  const formatDate = (dateString) => {
    if (!dateString) return 'Unknown';
    return new Date(dateString).toLocaleDateString(i18n.language, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  };

  return (
    <IssueCardContainer $variant={variant}>
      <IssueTitle>{issue.description}</IssueTitle>
      <LineBadge>
        {issue.line?.name || (issue.standalone ? t(`placeHold.sources.${qualityHold.source || 'other'}`) : t('qualityDashboard.unknown', { line: terms.line }))}
      </LineBadge>

      {/* Show hold details for pending disposition */}
      {variant === 'pending' && (holdDetails.holdTagNumber || holdDetails.location || qualityHold.places?.length > 0 || qualityHold.affectedProductNames?.length > 0) && (
        <DetailsGrid>
          {holdDetails.holdTagNumber && (
            <DetailItem>
              <span><strong>{t('qualityDashboard.tag')}</strong> {holdDetails.holdTagNumber}</span>
            </DetailItem>
          )}
          {holdWords.quantity && (
            <DetailItem data-hold-quantity>
              <span><strong>{t('qualityDashboard.quantity')}</strong> {holdWords.quantity}</span>
            </DetailItem>
          )}
          {(holdWords.places || holdDetails.location) && (
            <DetailItem data-hold-places>
              <span><strong>{t('qualityDashboard.location')}</strong> {holdWords.places || holdDetails.location}</span>
            </DetailItem>
          )}
          {qualityHold.affectedProductNames && qualityHold.affectedProductNames.length > 0 && (
            <DetailItem>
              <div>
                <strong>{terms.products}:</strong>
                <ProductsList>
                  {qualityHold.affectedProductNames.slice(0, 3).map((product, idx) => (
                    <Badge key={idx} $variant="info" style={{ fontSize: '10px', padding: '2px 6px' }}>{product}</Badge>
                  ))}
                  {qualityHold.affectedProductNames.length > 3 && (
                    <Badge $variant="secondary" style={{ fontSize: '10px', padding: '2px 6px' }}>
                      +{qualityHold.affectedProductNames.length - 3}
                    </Badge>
                  )}
                </ProductsList>
              </div>
            </DetailItem>
          )}
        </DetailsGrid>
      )}

      {/* Show reason for not on hold */}
      {variant === 'notOnHold' && qualityHold.notOnHoldReason && (
        <NotOnHoldReason>
          {qualityHold.notOnHoldReason}
        </NotOnHoldReason>
      )}

      <IssueFooter>
        <TimestampText>
          {formatDate(issue.createdAt)}
        </TimestampText>
        
        {/* Each button for whoever's role lets them use it: the server asks the same */}
        {variant === 'needsFollowup' && may.complete && (
          <Button $variant="primary" $size="sm" onClick={() => onAction && onAction(issue, 'complete')}>
            {t('qualityDashboard.complete')}
          </Button>
        )}
        
        {variant === 'pending' && may.disposition && (
          <Button $variant="primary" $size="sm" onClick={() => onAction && onAction(issue, 'disposition')}>
            {t('qualityDashboard.disposition')}
          </Button>
        )}
        {/* The hold's whole record, to read or print */}
        {issue.hold && <Link to={`/quality/holds/${issue.hold}`} data-record>{t('holdRecord.openRecord')}</Link>}
      </IssueFooter>
    </IssueCardContainer>
  );
}

QualityIssueCard.propTypes = {
  issue: PropTypes.object.isRequired,
  variant: PropTypes.oneOf(['needsFollowup', 'notOnHold', 'pending']).isRequired,
  onAction: PropTypes.func,
  may: PropTypes.shape({ complete: PropTypes.bool, disposition: PropTypes.bool })
};

// ==================== MAIN COMPONENT ====================

function QualityDashboard({ user = null }) {
  // Completing a hold's information and deciding what happens to held product are each a permission
  const may = { complete: hasPermission(user, 'QUALITY_HOLD_RESPONSIBLE'), disposition: hasPermission(user, 'APPROVE_QUALITY_HOLD') };
  const sign = useSignature();
  const { t } = useTranslation('quality');
  // Use custom hook for data management
  const {
    summary,
    calls,
    issuesNeedingFollowup,
    issuesNotOnHold,
    issuesPendingDisposition,
    rootCauses,
    actionsTakenOptions,
    loading,
    error,
    refresh
  } = useQualityDashboard();

  // Modal state - consolidated
  const [modals, setModals] = useState({
    disposition: { isOpen: false, issue: null, isSubmitting: false },
    resolution: { isOpen: false, issue: null, isSubmitting: false, pendingDisposition: null },
    qualityHold: { isOpen: false, issue: null, isSubmitting: false }
  });

  // Handle issue action
  const handleIssueAction = useCallback((issue, action) => {
    if (action === 'disposition') {
      setModals(prev => ({
        ...prev,
        disposition: { isOpen: true, issue, isSubmitting: false }
      }));
    } else if (action === 'complete') {
      setModals(prev => ({
        ...prev,
        qualityHold: { isOpen: true, issue, isSubmitting: false }
      }));
    }
  }, []);

  // Disposition modal handlers
  const handleDispositionClose = useCallback(() => {
    setModals(prev => ({
      ...prev,
      disposition: { isOpen: false, issue: null, isSubmitting: false }
    }));
  }, []);

  const handleDispositionSubmit = useCallback(async (formData) => {
    const issue = modals.disposition.issue;
    if (!issue) return;

    setModals(prev => ({
      ...prev,
      disposition: { ...prev.disposition, isSubmitting: true }
    }));

    try {
      // Signed, where the plant's rule says a disposition is (no dialog otherwise)
      const signature = await sign({ rule: 'signDispositions', description: t('qualityDashboard.signDisposition') });
      if (!signature) {
        setModals(prev => ({ ...prev, disposition: { ...prev.disposition, isSubmitting: false } }));
        return;
      }
      await api.quality.dispositionHold(issue._id, { ...formData, ...signature });
      handleDispositionClose();
      refresh(true);
    } catch (err) {
      console.error('Failed to disposition issue:', err);
      setModals(prev => ({
        ...prev,
        disposition: { ...prev.disposition, isSubmitting: false }
      }));
    }
  }, [modals.disposition.issue, handleDispositionClose, refresh, sign, t]);

  // Handle when Quality wants to close an issue (opens Resolution Modal)
  const handleResolveAndDisposition = useCallback((dispositionData) => {
    const issue = modals.disposition.issue;
    setModals(prev => ({
      ...prev,
      resolution: {
        isOpen: true,
        issue,
        isSubmitting: false,
        pendingDisposition: dispositionData
      },
      disposition: { ...prev.disposition, isOpen: false }
    }));
  }, [modals.disposition.issue]);

  // Resolution modal handlers
  const handleResolutionClose = useCallback(() => {
    const pendingDisposition = modals.resolution.pendingDisposition;
    const issue = modals.resolution.issue;
    
    if (pendingDisposition && issue) {
      setModals(prev => ({
        ...prev,
        disposition: { isOpen: true, issue, isSubmitting: false },
        resolution: { isOpen: false, issue: null, isSubmitting: false, pendingDisposition: null }
      }));
    } else {
      setModals(prev => ({
        ...prev,
        resolution: { isOpen: false, issue: null, isSubmitting: false, pendingDisposition: null }
      }));
    }
  }, [modals.resolution.pendingDisposition, modals.resolution.issue]);

  const handleResolutionSubmit = useCallback(async (resolutionData) => {
    const issue = modals.resolution.issue;
    const pendingDisposition = modals.resolution.pendingDisposition;
    if (!issue) return;

    setModals(prev => ({
      ...prev,
      resolution: { ...prev.resolution, isSubmitting: true }
    }));

    try {
      const lineId = issue.line?._id || issue.line;
      
      const formData = new FormData();
      formData.append('status', 'resolved');
      formData.append('resolution[rootCause]', resolutionData.rootCause);
      formData.append('resolution[additionalComments]', resolutionData.additionalComments || '');
      
      resolutionData.actionsTaken.forEach((action, index) => {
        formData.append(`resolution[actionsTaken][${index}]`, action);
      });
      
      // The plant's own fields on the resolve form
      if (resolutionData.answers) formData.append('answers', JSON.stringify(resolutionData.answers));

      if (resolutionData.attachments && resolutionData.attachments.length > 0) {
        resolutionData.attachments.forEach(file => {
          formData.append('images', file);
        });
      }

      await api.lines.resolveIssueWithAttachments(lineId, issue._id, formData);

      if (pendingDisposition) {
        const signature = await sign({ rule: 'signDispositions', description: t('qualityDashboard.signDisposition') });
        if (signature) await api.quality.dispositionHold(issue._id, { ...pendingDisposition, ...signature });
      }

      setModals(prev => ({
        ...prev,
        resolution: { isOpen: false, issue: null, isSubmitting: false, pendingDisposition: null },
        disposition: { isOpen: false, issue: null, isSubmitting: false }
      }));
      refresh(true);
    } catch (err) {
      console.error('Failed to resolve issue:', err);
      setModals(prev => ({
        ...prev,
        resolution: { ...prev.resolution, isSubmitting: false }
      }));
    }
  }, [modals.resolution.issue, modals.resolution.pendingDisposition, refresh, sign, t]);

  // Quality Hold Modal handlers
  const handleQualityHoldClose = useCallback(() => {
    setModals(prev => ({
      ...prev,
      qualityHold: { isOpen: false, issue: null, isSubmitting: false }
    }));
  }, []);

  const handleQualityHoldSubmit = useCallback(async (holdData) => {
    const issue = modals.qualityHold.issue;
    if (!issue) return;

    setModals(prev => ({
      ...prev,
      qualityHold: { ...prev.qualityHold, isSubmitting: true }
    }));

    try {
      const lineId = issue.line?._id || issue.line;
      await api.quality.updateQualityHold(lineId, issue._id, holdData);
      handleQualityHoldClose();
      refresh(true);
    } catch (err) {
      console.error('Failed to save quality hold info:', err);
      setModals(prev => ({
        ...prev,
        qualityHold: { ...prev.qualityHold, isSubmitting: false }
      }));
    }
  }, [modals.qualityHold.issue, handleQualityHoldClose, refresh]);

  const handleQualityHoldSkip = useCallback(() => {
    handleQualityHoldClose();
  }, [handleQualityHoldClose]);

  // Loading state
  if (loading) {
    return (
      <PageContainer>
        <Content>
          <LoadingSpinner message={t('qualityDashboard.loadingQualityDashboard')} />
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        {/* Header */}
        <PageTitle>{t('nav:menu.qualityOverview')}</PageTitle>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        {/* A hold that comes from no issue: stock, a supplier's material, a customer complaint */}
        {may.complete && <PlaceHold onPlaced={() => refresh(true)} />}

        {/* Calls the floor sent for quality, waiting now */}
        <QualityCalls calls={calls} />

        {/* Product sorted or reworked, waiting to be checked again */}
        <CheckAgain canAct={may.disposition} onChanged={() => refresh(true)} />

        <DashboardContainer>
          <MainContent>
            {/* Summary Statistics */}
            <StatsContainer>
              <StatCardComponent
                title={t('qualityDashboard.needsFollowUp')}
                value={summary.needsFollowUp || 0}
                variant="orange"
              />
              <StatCardComponent
                title={t('qualityDashboard.notOnHold')}
                value={summary.notOnHold || 0}
                variant="orange"
              />
              <StatCardComponent
                title={t('qualityDashboard.pendingDisposition')}
                value={summary.pendingDisposition || 0}
                variant="blue"
              />
            </StatsContainer>

            {/* Three Column Layout for Issue Sections */}
            <ThreeColumnGrid>
              {/* Column 1: Needs Follow-up */}
              <IssueColumn>
                <ColumnHeader $variant="warning">
                  <ColumnTitle $variant="warning">
                    {t('qualityDashboard.needsFollowUp')}
                  </ColumnTitle>
                  <CountBadge $variant="warning">{issuesNeedingFollowup.length}</CountBadge>
                </ColumnHeader>
                
                {issuesNeedingFollowup.length > 0 ? (
                  <ScrollableList>
                    {issuesNeedingFollowup.map(issue => (
                      <QualityIssueCard
                        may={may}
                        key={issue._id} 
                        issue={issue} 
                        variant="needsFollowup"
                        onAction={handleIssueAction}
                      />
                    ))}
                  </ScrollableList>
                ) : (
                  <EmptyColumnState>
                    <EmptyTitle>{calls.length ? t('qualityDashboard.nothingToComplete') : t('qualityDashboard.allCaughtUp')}</EmptyTitle>
                    <EmptyMessage>{t('qualityDashboard.noIssuesNeedFollowUp')}</EmptyMessage>
                  </EmptyColumnState>
                )}
              </IssueColumn>

              {/* Column 2: Not On Hold */}
              <IssueColumn>
                <ColumnHeader $variant="info">
                  <ColumnTitle $variant="info">
                    {t('qualityDashboard.notOnHold')}
                  </ColumnTitle>
                  <CountBadge $variant="info">{issuesNotOnHold.length}</CountBadge>
                </ColumnHeader>
                
                {issuesNotOnHold.length > 0 ? (
                  <ScrollableList>
                    {issuesNotOnHold.map(issue => (
                      <QualityIssueCard
                        may={may}
                        key={issue._id} 
                        issue={issue} 
                        variant="notOnHold"
                        onAction={handleIssueAction}
                      />
                    ))}
                  </ScrollableList>
                ) : (
                  <EmptyColumnState>
                    <EmptyTitle>{t('qualityDashboard.noItems')}</EmptyTitle>
                    <EmptyMessage>{t('qualityDashboard.noProductReleasedWithoutHold')}</EmptyMessage>
                  </EmptyColumnState>
                )}
              </IssueColumn>

              {/* Column 3: Pending Disposition */}
              <IssueColumn>
                <ColumnHeader $variant="info">
                  <ColumnTitle $variant="info">
                    {t('qualityDashboard.pendingDisposition')}
                  </ColumnTitle>
                  <CountBadge $variant="info">{issuesPendingDisposition.length}</CountBadge>
                </ColumnHeader>
                
                {issuesPendingDisposition.length > 0 ? (
                  <ScrollableList>
                    {issuesPendingDisposition.map(issue => (
                      <QualityIssueCard
                        may={may}
                        key={issue._id} 
                        issue={issue} 
                        variant="pending"
                        onAction={handleIssueAction}
                      />
                    ))}
                  </ScrollableList>
                ) : (
                  <EmptyColumnState>
                    <EmptyTitle>{t('qualityDashboard.noPendingItems')}</EmptyTitle>
                    <EmptyMessage>{t('qualityDashboard.noIssuesAwaitingDisposition')}</EmptyMessage>
                  </EmptyColumnState>
                )}
              </IssueColumn>
            </ThreeColumnGrid>
          </MainContent>
        </DashboardContainer>

        {/* Modals */}
        <DispositionModal
          isOpen={modals.disposition.isOpen}
          onClose={handleDispositionClose}
          onSubmit={handleDispositionSubmit}
          onResolveAndDisposition={handleResolveAndDisposition}
          isSubmitting={modals.disposition.isSubmitting}
          issue={modals.disposition.issue}
          rootCauses={rootCauses}
          actionsTaken={actionsTakenOptions}
        />

        <ResolutionModal
          isOpen={modals.resolution.isOpen}
          onClose={handleResolutionClose}
          onSubmit={handleResolutionSubmit}
          isSubmitting={modals.resolution.isSubmitting}
          lineId={modals.resolution.issue?.line?._id || modals.resolution.issue?.line || null}
          issueId={modals.resolution.issue?._id || null}
        />

        {modals.qualityHold.issue && (
          <QualityHoldModal
            isOpen={modals.qualityHold.isOpen}
            onClose={handleQualityHoldClose}
            onSubmit={handleQualityHoldSubmit}
            onSkip={handleQualityHoldSkip}
            isSubmitting={modals.qualityHold.isSubmitting}
            lineId={modals.qualityHold.issue.line?._id || modals.qualityHold.issue.line}
            issueDescription={modals.qualityHold.issue.description}
            issueProblem={modals.qualityHold.issue.description}
          />
        )}
      </Content>
    </PageContainer>
  );
}

QualityDashboard.propTypes = {
  // The person signed in: the page shows the buttons their role lets them use
  user: PropTypes.object
};

export default QualityDashboard;
