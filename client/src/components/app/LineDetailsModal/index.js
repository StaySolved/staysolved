// client/src/components/app/LineDetailsModal/index.js
// The line window: opened from a line on the board to report a problem and to work on
// the line's issues (start, note, watch a fix, defer, resolve, edit).
// The window itself only wires the pieces together:
//   hooks/useReportForm.js    the report form's state and sending
//   hooks/useIssueActions.js  what an issue's buttons do, and the smaller windows they open
//   hooks/useIssueOrder.js    which issues are listed, in what order
//   components/               the report form, one issue, and the smaller windows
// The issues themselves (loading, live updates, saving) come from hooks/useLineIssues.

// 1. React and React hooks
import React, { useState, useCallback, useEffect, useRef } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons (lucide-react ONLY)
import { CheckCircle } from 'lucide-react';

// 6. Custom hooks
import { useLineIssues, useLocalName } from '../../../hooks';
import { hasPermission } from '../../../utils/permissions';

// 7. Common components
import {
  Button,
  MessageBanner,
  SecondaryText,
  IssuesList,
  ErrorMessage,
  EmptyState,
  LoadingSpinner,
  ConfirmationModal
} from '../common';
import Modal from '../common/Modal/Modal';

// 8. Theme/mixins
import { mixins } from '../../../styles/app/theme';

// 9. Local/child components
import ResolutionModal from '../ResolutionModal';
import DeferModal from '../DeferModal';
import QualityHoldModal from '../QualityHoldModal';
import { ReportForm } from './components/ReportForm';
import { IssueCard } from './components/IssueCard';
import { EditIssueModal } from './components/EditIssueModal';
import { PhotoViewer } from './components/PhotoViewer';
import { useReportForm } from './hooks/useReportForm';
import { useIssueActions } from './hooks/useIssueActions';
import { useIssueOrder } from './hooks/useIssueOrder';
import { useLineRun } from './hooks/useLineRun';
import RunStrip from './components/RunStrip';
import { LineNote } from './components/LineNote';

// ==================== STYLED COMPONENTS ====================

// Modal content wrapper with flex column layout
const ModalContentWrapper = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

// How long "Sent" or "Fixed" stays on screen
const CONFIRMATION_MS = 8000;

const Confirmation = styled.p`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin: 0 0 ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => `${theme.colors.status.success}1a`};
  border: 1px solid ${({ theme }) => theme.colors.status.success};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

// Wider than the default window
const WideModalContent = styled(Modal.Content)`
  max-width: 700px;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    max-width: 100%;
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    max-width: 800px;
  }
`;

const ModalSectionHeader = styled.div`
  ${mixins.flexBetween};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const ModalSectionTitleText = styled.h2`
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

// Info banner for "all resolved" state
const AllResolvedBanner = styled(MessageBanner)`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const ACTIVE_STATUSES = ['open', 'in_progress', 'long_term_action'];

// ==================== MAIN COMPONENT ====================

function LineDetailsModal({
  line,
  issues: initialIssues = [],
  onClose,
  user = null,
  onIssueStatusChange = () => {},
  onIssueAdded = () => {},
  onIssueUpdated = () => {},
  onIssueDeleted = () => {},
  focusIssueId = null
}) {
  const { t } = useTranslation('issues');
  // The plant's names in the person's language; the plant's own names stay the values
  const localName = useLocalName();

  // ==================== THE ISSUES ====================

  const issuesHook = useLineIssues({
    line,
    user,
    initialIssues,
    onIssueStatusChange,
    onIssueAdded,
    onIssueUpdated,
    onIssueDeleted
  });

  // ==================== WHAT THE WINDOW SAYS BACK ====================

  // Shared by the report form and the smaller windows
  const [submitState, setSubmitState] = useState({
    isSubmitting: false,
    isProcessingImages: false,
    error: null
  });

  const updateSubmitState = useCallback((updates) => {
    setSubmitState(prev => ({ ...prev, ...updates }));
  }, []);

  // What just happened, said on screen and to screen readers:
  // "Sent: Product jam on Line 3", "Fixed: Product jam". It fades after a while.
  const [confirmation, setConfirmation] = useState('');
  const confirmationRef = useRef(null);
  useEffect(() => {
    if (!confirmation) return undefined;
    confirmationRef.current?.scrollIntoView?.({ block: 'nearest' });
    const timer = setTimeout(() => setConfirmation(''), CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [confirmation]);

  // History: resolved issues are listed too
  const [showResolved, setShowResolved] = useState(false);

  // ==================== THE FORM, THE BUTTONS, THE LIST ====================

  const actions = useIssueActions({
    line,
    issuesHook,
    updateSubmitState,
    onIssueUpdated,
    onDone: setConfirmation
  });

  // What the line is making (a run): shown above the report form
  const making = useLineRun(line?._id);

  const report = useReportForm({
    line,
    user,
    issuesHook,
    submitState,
    updateSubmitState,
    // (a report held on this device says so as a warning, not as sent)
    onReported: (words, how) => setConfirmation(how?.held ? { words, held: true } : words),
    onQualityHold: actions.askQualityHold
  });

  const shownIssues = useIssueOrder(issuesHook.issues, showResolved);

  // Opened from an issue on the board: bring that issue into view once it's listed
  const focusedOnce = useRef(false);
  useEffect(() => {
    if (!focusIssueId || focusedOnce.current) return;
    const item = document.querySelector(`[data-issue-id="${focusIssueId}"]`);
    if (!item) return;
    focusedOnce.current = true;
    item.scrollIntoView({ block: 'start' });
  });

  // Escape closes only the window on top (a photo, the edit form, Resolve, Defer, then the
  // line window): the shared Modal.Background does it for every window (dialogStack.js)

  // An older active issue for the same problem and station, if this one repeats it
  const olderDuplicateOf = useCallback(issue => issuesHook.issues.find(other => other._id !== issue._id
    && other.description === issue.description
    && ACTIVE_STATUSES.includes(other.status)
    && String(other.station?._id || other.station || '') === String(issue.station?._id || issue.station || '')
    && new Date(other.createdAt) < new Date(issue.createdAt)) || null, [issuesHook.issues]);

  const combinedError = issuesHook.error || submitState.error;

  // Affected products are stored by name; show them in the person's language when the line's products say how
  const productNames = new Map(report.quality.toolings.flatMap(tl => tl.products || []).map(p => [p.productName, p]));
  const productNameOf = name => localName(productNames.get(name), 'productName') || name;

  const { modal } = actions;

  // ==================== EARLY RETURN ====================

  if (!line) {
    return null;
  }

  // ==================== RENDER ====================

  return (
    <Modal.Background onClick={onClose}>
      <WideModalContent onClick={(e) => e.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>{localName(line, 'name')}</Modal.Title>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>

        <ModalContentWrapper>
          {combinedError && <ErrorMessage>{combinedError}</ErrorMessage>}
          <div role="status" ref={confirmationRef}>
            {confirmation && (confirmation.held
              ? <MessageBanner $variant="warning" data-testid="report-held">{confirmation.words}</MessageBanner>
              : (
                <Confirmation>
                  <CheckCircle size={22} aria-hidden="true" />
                  {confirmation}
                </Confirmation>
              ))}
          </div>

          {/* What the line is making: its run, what is next, and its last runs */}
          <RunStrip line={line} making={making} products={report.quality.runProducts} canManage={hasPermission(user, 'MANAGE_RUNS')} />

          {/* Problem Submission Form */}
          {user && <ReportForm line={line} report={report} />}

          {/* Issues List */}
          <div>
            <ModalSectionHeader>
              <ModalSectionTitleText>
                {!showResolved ? t('list.activeIssues') : t('list.allIssues')}
                {issuesHook.loading && shownIssues.length > 0 && <SecondaryText>{t('list.updating')}</SecondaryText>}
              </ModalSectionTitleText>

              {issuesHook.issueCounts.resolved > 0 && (
                <Button
                  $variant="secondary"
                  $size="sm"
                  onClick={() => setShowResolved(!showResolved)}
                  title={showResolved ? t('list.hideResolved') : t('list.showResolved')}
                >
                  {showResolved ? t('list.active') : t('list.history')}
                </Button>
              )}
            </ModalSectionHeader>

            {!showResolved && issuesHook.issueCounts.resolved > 0 && issuesHook.issueCounts.active === 0 && (
              <AllResolvedBanner $variant="info">
                <CheckCircle size={18} />
                {t('list.allResolved')}
              </AllResolvedBanner>
            )}

            {shownIssues.length === 0 && issuesHook.loading ? (
              <LoadingSpinner message={t('list.loading')} />
            ) : shownIssues.length > 0 ? (
              <IssuesList>
                {shownIssues.map((issue) => (
                  <IssueCard
                    key={issue._id}
                    issue={issue}
                    lineId={line._id}
                    user={user}
                    focused={issue._id === focusIssueId}
                    canEdit={issuesHook.canUserEditIssue(issue)}
                    statusBusy={!!issuesHook.statusChangeLoading[issue._id]}
                    deferBusy={!!issuesHook.deferLoading[issue._id]}
                    olderDuplicate={olderDuplicateOf(issue)}
                    productNameOf={productNameOf}
                    actions={actions}
                  />
                ))}
              </IssuesList>
            ) : (
              <EmptyState
                icon={CheckCircle}
                title={!showResolved ? t('list.noActive') : t('list.noIssues')}
                message={!showResolved && issuesHook.issueCounts.resolved > 0 
                  ? t('list.seeHistory', { count: issuesHook.issueCounts.resolved })
                  : undefined
                }
              />
            )}
          </div>

          {/* A note on the line with no problem behind it: it goes on the line's timeline */}
          {user && <LineNote line={line} onAdded={setConfirmation} />}

          {/* Edit Modal */}
          {modal.showEditModal && modal.editingIssue && (
            <EditIssueModal
              issue={modal.editingIssue}
              problems={report.problems.problems}
              error={submitState.error}
              isSubmitting={submitState.isSubmitting}
              onSubmit={actions.submitEdit}
              onClose={actions.closeEdit}
            />
          )}

          {/* Image Viewer Modal */}
          {modal.viewingImage && (
            <PhotoViewer image={modal.viewingImage} onClose={actions.closeImage} />
          )}

          {/* Resolution Modal */}
          {modal.showResolutionModal && (
            <ResolutionModal
              isOpen={modal.showResolutionModal}
              onClose={actions.closeResolution}
              onSubmit={actions.submitResolution}
              isSubmitting={issuesHook.statusChangeLoading[modal.resolvingIssueId]}
              submitError={modal.resolutionError}
              correcting={modal.correctingIssue}
              lineId={line._id}
              issueId={modal.resolvingIssueId}
            />
          )}

          {/* Defer Modal */}
          {modal.showDeferModal && modal.deferringIssue && (
            <DeferModal
              isOpen={modal.showDeferModal}
              onClose={actions.closeDeferral}
              onSubmit={actions.submitDeferral}
              isSubmitting={issuesHook.deferLoading[modal.deferringIssue?._id]}
              issueDescription={modal.deferringIssue?.description}
              lineId={line._id}
              issue={modal.deferringIssue}
            />
          )}

          {/* Quality Hold Modal */}
          {modal.showQualityHoldModal && modal.qualityHoldIssue && (
            <QualityHoldModal
              isOpen={modal.showQualityHoldModal}
              onClose={actions.closeQualityHold}
              onSubmit={actions.submitQualityHold}
              onSkip={actions.closeQualityHold}
              isSubmitting={modal.qualityHoldSubmitting}
              lineId={line._id}
              issueDescription={modal.qualityHoldIssue?.description}
              issueProblem={modal.qualityHoldIssue?._problemName || modal.qualityHoldIssue?.description}
            />
          )}

          {/* Confirmation Dialog */}
          <ConfirmationModal
            isOpen={!!actions.confirmDialog}
            onClose={actions.closeConfirm}
            onConfirm={actions.confirmDialog?.onConfirm || (() => {})}
            title={actions.confirmDialog?.title || t('common:actions.confirm')}
            message={actions.confirmDialog?.message || t('common:actions.areYouSure')}
            itemName={actions.confirmDialog?.itemName}
            variant={actions.confirmDialog?.variant || 'danger'}
            confirmText={actions.confirmDialog?.confirmText || t('common:actions.confirm')}
          />
        </ModalContentWrapper>
      </WideModalContent>
    </Modal.Background>
  );
}

// ==================== PROP TYPES ====================

LineDetailsModal.propTypes = {
  line: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    priorityScore: PropTypes.number,
    priorityLevel: PropTypes.oneOf(['critical', 'high', 'medium', 'normal']),
    priorityBreakdown: PropTypes.object,
    adminRank: PropTypes.number
  }),
  issues: PropTypes.arrayOf(
    PropTypes.shape({
      _id: PropTypes.string.isRequired,
      description: PropTypes.string.isRequired,
      additionalComments: PropTypes.string,
      attachments: PropTypes.arrayOf(PropTypes.shape({
        filename: PropTypes.string.isRequired,
        originalName: PropTypes.string.isRequired,
        size: PropTypes.number.isRequired
      })),
      hasBeenEdited: PropTypes.bool,
      editInfo: PropTypes.shape({
        editedBy: PropTypes.object,
        editedAt: PropTypes.string
      }),
      status: PropTypes.oneOf(['open', 'in_progress', 'long_term_action', 'resolved']).isRequired,
      createdAt: PropTypes.string.isRequired,
      createdBy: PropTypes.shape({
        _id: PropTypes.string.isRequired,
        name: PropTypes.string.isRequired,
      }).isRequired,
      inProgressBy: PropTypes.arrayOf(
        PropTypes.shape({
          _id: PropTypes.string.isRequired,
          name: PropTypes.string.isRequired,
        })
      ),
      resolvedBy: PropTypes.arrayOf(
        PropTypes.shape({
          _id: PropTypes.string.isRequired,
          name: PropTypes.string.isRequired,
        })
      ),
      resolution: PropTypes.shape({
        rootCause: PropTypes.string,
        actionsTaken: PropTypes.arrayOf(PropTypes.string),
        additionalComments: PropTypes.string,
      }),
    })
  ),
  onClose: PropTypes.func.isRequired,
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.arrayOf(PropTypes.string),
  }),
  onIssueStatusChange: PropTypes.func,
  onIssueAdded: PropTypes.func,
  onIssueUpdated: PropTypes.func,
  onIssueDeleted: PropTypes.func,
  focusIssueId: PropTypes.string,
};

// Re-export clearProblemsCache from hooks for backward compatibility
export { clearProblemsCache } from '../../../hooks';

export default React.memo(LineDetailsModal);
