// client/src/components/app/KaizenManagement/KaizenItem.js
// Individual Kaizen suggestion card with voting and management actions

// 1. React and React hooks
import React, { useState, useCallback, useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useList } from '../../../hooks/useList';
import { useConfirm } from '../common/Modal/ConfirmProvider';

// 4. Icons (lucide-react ONLY)
import {
  ThumbsUp,
  Heart,
  ThumbsDown,
  Calendar,
  User,
  Trash2,
  CheckCircle,
  Clock,
  DollarSign,
  Shield,
  Zap,
  Award
} from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';

// 6. Common components
import {
  Button,
  SuccessMessage,
  ErrorMessage,
  ListItemCard,
  Badge,
  SecondaryText,
  ContextBox,
  ContextTitle,
  ModalFormActions,
  Input,
  InputLabel,
  FormGroup,
  FormRow
} from '../common';
import { errorMessage } from '../../../i18n/errors';
import { formatDate, formatDay } from '../../../i18n/format';


// ============= CONSTANTS =============
const ICON_SIZES = {
  header: 20,
  action: 16,
  small: 14
};

// A colour and an icon for the impact areas a plant starts with (its own get the plain
// ones); the name comes from the plant's list
const IMPACT_AREA_CONFIG = {
  cost: {
    color: '#10B981', // green
    icon: DollarSign
  },
  quality: {
    color: '#3B82F6', // blue
    icon: Award
  },
  safety: {
    color: '#EF4444', // red
    icon: Shield
  },
  productivity: {
    color: '#8B5CF6', // purple
    icon: Zap
  }
};

// Status configuration with colors
const STATUS_CONFIG = {
  pending: { variant: 'neutral', borderColor: '#9CA3AF' },
  approved: { variant: 'success', borderColor: '#10B981' },
  in_progress: { variant: 'warning', borderColor: '#F59E0B' },
  completed: { variant: 'success', borderColor: '#059669' },
  rejected: { variant: 'error', borderColor: '#EF4444' }
};

// ============= STYLED COMPONENTS =============
// Only truly unique display components

const StyledCard = styled(ListItemCard)`
  border-left: 4px solid ${({ $statusColor }) => $statusColor || '#9CA3AF'};
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    transform: translateY(-2px);
    box-shadow: ${({ theme }) => theme.shadows.md};
  }
`;

const ItemHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const Title = styled.h3`
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0;
  flex: 1;
  min-width: 200px;
`;

const BadgesRow = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
`;

const ImpactBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  background-color: ${({ $color }) => `${$color}15`};
  color: ${({ $color }) => $color};
  border: 1px solid ${({ $color }) => `${$color}30`};
`;

const MetadataContainer = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};
  margin: ${({ theme }) => theme.spacing[2]} 0;
`;

const MetadataItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const VoteContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

const VoteButton = styled(Button)`
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  background-color: ${({ theme, $voteType, $hasVoted }) => {
    if ($hasVoted) return theme.colors.neutral.background.dark;
    switch ($voteType) {
      case 'like': return theme.colors.status.success;
      case 'love': return theme.colors.status.warning;
      case 'dislike': return theme.colors.status.error;
      default: return theme.colors.primary.main;
    }
  }};

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

const VoteCount = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

const ActionButtons = styled(ModalFormActions)`
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

// ============= COMPONENT =============

function KaizenItem({
  kaizen,
  currentUser = null,
  onVoteComplete = null,
  onDelete = null,
  onStatusChange = null
}) {
  const { t } = useTranslation('improve');
  const confirm = useConfirm();
  // ============= STATE =============
  const [state, setState] = useState({
    isVoting: false,
    isDeleting: false,
    isUpdatingStatus: false,
    error: '',
    success: ''
  });

  // ============= MEMOIZED VALUES =============
  const canVote = useMemo(() => {
    return currentUser && hasPermission(currentUser, 'CREATE_KAIZEN');
  }, [currentUser]);

  const canManage = useMemo(() => {
    return currentUser && hasPermission(currentUser, 'MANAGE_KAIZEN');
  }, [currentUser]);

  // What it saved, once it is done: said by whoever manages kaizen or put it forward
  const maySaySaved = Boolean(currentUser) && (canManage || String(kaizen.submittedBy?._id || kaizen.submittedBy) === String(currentUser?.id));
  const [savedForm, setSavedForm] = useState(null);
  const saySaved = async () => {
    try {
      const response = await api.kaizen.saved(kaizen._id, { what: savedForm.what.trim(), ...(savedForm.amount !== '' && { amount: Number(savedForm.amount), unit: savedForm.unit.trim() }) });
      setSavedForm(null);
      onStatusChange?.(response.data || response);
    } catch (error) {
      setState(prev => ({ ...prev, error: errorMessage(error, 'improve:kaizenItem.savedFailed') }));
    }
  };

  const hasVoted = useMemo(() => {
    return kaizen.voters?.some(vote =>
      vote.user.toString() === currentUser?.id
    );
  }, [kaizen.voters, currentUser?.id]);

  const statusConfig = useMemo(() => {
    return STATUS_CONFIG[kaizen.status] || STATUS_CONFIG.pending;
  }, [kaizen.status]);

  const formattedStatus = useMemo(() => {
    return t(`kaizenItem.status.${kaizen.status}`, kaizen.status.replace('_', ' '));
  }, [kaizen.status, t]);

  const { nameOf: areaName } = useList('kaizen_impact_areas');
  const impactConfig = useMemo(() => ({
    color: '#6B7280',
    icon: Award,
    ...IMPACT_AREA_CONFIG[kaizen.impactArea],
    label: areaName(kaizen.impactArea)
  }), [kaizen.impactArea, areaName]);

  const formattedDate = useMemo(() => {
    return formatDate(kaizen.createdAt, 'longDate');
  }, [kaizen.createdAt]);

  // ============= STATUS ICON =============
  const statusIcon = useMemo(() => {
    switch (kaizen.status) {
      case 'approved':
      case 'completed':
        return <CheckCircle size={14} />;
      case 'in_progress':
        return <Clock size={14} />;
      default:
        return null;
    }
  }, [kaizen.status]);

  // ============= HANDLERS =============
  const clearMessages = useCallback(() => {
    setState(prev => ({ ...prev, error: '', success: '' }));
  }, []);

  const setError = useCallback((message) => {
    setState(prev => ({ ...prev, error: message, success: '' }));
  }, []);

  const setSuccess = useCallback((message) => {
    setState(prev => ({ ...prev, success: message, error: '' }));
    setTimeout(() => {
      setState(prev => ({ ...prev, success: '' }));
    }, 2000);
  }, []);

  const handleVote = useCallback(async (voteType) => {
    if (!canVote) {
      setError(t('kaizenItem.youDoNotHavePermission'));
      return;
    }

    setState(prev => ({ ...prev, isVoting: true }));
    clearMessages();

    try {
      const response = await api.kaizen.vote(kaizen._id, voteType);
      onVoteComplete?.(response.kaizen || response.data?.kaizen);
      setSuccess(t('kaizenItem.yourVoteHasBeenUpdated', { voteType: t(`kaizenItem.voteNames.${voteType}`) }));
    } catch (err) {
      console.error('Vote error:', err);
      setError(errorMessage(err, 'improve:kaizenItem.failedToSubmitVotePlease'));
    } finally {
      setState(prev => ({ ...prev, isVoting: false }));
    }
  }, [canVote, kaizen._id, onVoteComplete, clearMessages, setError, setSuccess, t]);

  const handleDelete = useCallback(async () => {
    if (!canManage) {
      setError(t('kaizenItem.youDoNotHavePermission2'));
      return;
    }

    if (!(await confirm({ message: t('kaizenItem.areYouSureYouWant'), itemName: kaizen.title, confirmText: t('kaizenItem.delete') }))) {
      return;
    }

    setState(prev => ({ ...prev, isDeleting: true }));
    clearMessages();

    try {
      await api.kaizen.delete(kaizen._id);
      onDelete?.(kaizen._id);
    } catch (err) {
      console.error('Delete error:', err);
      setError(errorMessage(err, 'improve:kaizenItem.failedToDeleteSuggestion'));
    } finally {
      setState(prev => ({ ...prev, isDeleting: false }));
    }
  }, [canManage, kaizen._id, kaizen.title, onDelete, clearMessages, setError, t, confirm]);

  const handleStatusChange = useCallback(async (newStatus) => {
    if (!canManage) {
      setError(t('kaizenItem.youDoNotHavePermission3'));
      return;
    }

    setState(prev => ({ ...prev, isUpdatingStatus: true }));
    clearMessages();

    try {
      const response = await api.kaizen.updateStatus(kaizen._id, { status: newStatus });
      onStatusChange?.(response.kaizen || response.data?.kaizen);
      setSuccess(t('kaizenItem.statusUpdatedTo', { value: t(`kaizenItem.status.${newStatus}`) }));
    } catch (err) {
      console.error('Status update error:', err);
      setError(errorMessage(err, 'improve:kaizenItem.failedToUpdateStatus'));
    } finally {
      setState(prev => ({ ...prev, isUpdatingStatus: false }));
    }
  }, [canManage, kaizen._id, onStatusChange, clearMessages, setError, setSuccess, t]);

  // Get the impact icon component
  const ImpactIcon = impactConfig.icon;

  // ============= RENDER =============
  return (
    <StyledCard
      data-testid={`kaizen-item-${kaizen._id}`}
      $statusColor={statusConfig.borderColor}
    >
      {/* Header with Title and Badges */}
      <ItemHeader>
        <Title>{kaizen.title}</Title>
        <BadgesRow>
          <ImpactBadge $color={impactConfig.color}>
            <ImpactIcon size={12} />
            {impactConfig.label}
          </ImpactBadge>
          <Badge $variant={statusConfig.variant}>
            {statusIcon}
            {formattedStatus}
          </Badge>
        </BadgesRow>
      </ItemHeader>

      {/* Description */}
      <SecondaryText>{kaizen.description}</SecondaryText>

      {/* Putting it in place is an action: whose it is, and by when where a day was said */}
      {kaizen.action?.owner?.name && kaizen.status === 'in_progress' && (
        <SecondaryText data-testid={`kaizen-action-${kaizen._id}`}>
          {kaizen.action.due?.date
            ? t('kaizenItem.inPlaceByOn', { name: kaizen.action.owner.name, day: formatDay(kaizen.action.due.date, 'longDate') })
            : t('kaizenItem.inPlaceBy', { name: kaizen.action.owner.name })}
        </SecondaryText>
      )}

      {/* Metadata */}
      <MetadataContainer>
        <MetadataItem>
          <User size={ICON_SIZES.small} />
          {kaizen.submittedBy.name}
        </MetadataItem>
        <MetadataItem>
          <Calendar size={ICON_SIZES.small} />
          {formattedDate}
        </MetadataItem>
      </MetadataContainer>

      {/* Expected Outcome */}
      {kaizen.expectedOutcome && (
        <ContextBox $color={impactConfig.color}>
          <ContextTitle>{t('kaizenItem.expectedOutcome')}</ContextTitle>
          <SecondaryText>{kaizen.expectedOutcome}</SecondaryText>
        </ContextBox>
      )}

      {/* What it saved, once it is done */}
      {kaizen.saved?.what && (
        <ContextBox $color={impactConfig.color} data-testid={`kaizen-saved-${kaizen._id}`}>
          <ContextTitle>{t('kaizenItem.whatItSaved')}</ContextTitle>
          <SecondaryText>{kaizen.saved.what}{kaizen.saved.amount != null ? ` (${kaizen.saved.amount} ${kaizen.saved.unit})` : ''}</SecondaryText>
        </ContextBox>
      )}
      {kaizen.status === 'completed' && !kaizen.saved?.what && maySaySaved && (
        !savedForm
          ? <Button type="button" $variant="outline" $size="sm" onClick={() => setSavedForm({ what: '', amount: '', unit: '' })}>{t('kaizenItem.saySaved')}</Button>
          : (
            <div data-testid={`kaizen-saved-form-${kaizen._id}`}>
              <FormGroup>
                <InputLabel htmlFor={`saved-what-${kaizen._id}`}>{t('kaizenItem.savedWhat')}</InputLabel>
                <Input id={`saved-what-${kaizen._id}`} maxLength={300} value={savedForm.what} onChange={e => setSavedForm(prev => ({ ...prev, what: e.target.value }))} />
              </FormGroup>
              <FormRow columns={2}>
                <FormGroup>
                  <InputLabel htmlFor={`saved-amount-${kaizen._id}`}>{t('kaizenItem.savedAmount')}</InputLabel>
                  <Input id={`saved-amount-${kaizen._id}`} type="number" min="0" step="any" value={savedForm.amount} onChange={e => setSavedForm(prev => ({ ...prev, amount: e.target.value }))} />
                </FormGroup>
                <FormGroup>
                  <InputLabel htmlFor={`saved-unit-${kaizen._id}`}>{t('kaizenItem.savedUnit')}</InputLabel>
                  <Input id={`saved-unit-${kaizen._id}`} maxLength={40} value={savedForm.unit} onChange={e => setSavedForm(prev => ({ ...prev, unit: e.target.value }))} />
                </FormGroup>
              </FormRow>
              <ModalFormActions>
                <Button type="button" $size="sm" disabled={!savedForm.what.trim() || (savedForm.amount !== '' && !savedForm.unit.trim())} onClick={saySaved}>{t('kaizenItem.savedSave')}</Button>
                <Button type="button" $variant="ghost" $size="sm" onClick={() => setSavedForm(null)}>{t('kaizenItem.savedCancel')}</Button>
              </ModalFormActions>
            </div>
          )
      )}

      {/* Messages */}
      {state.success && <SuccessMessage>{state.success}</SuccessMessage>}
      {state.error && <ErrorMessage>{state.error}</ErrorMessage>}

      {/* Management Actions */}
      {canManage && (
        <ActionButtons>
          {kaizen.status === 'pending' && (
            <>
              <Button
                $variant="primary"
                onClick={() => handleStatusChange('approved')}
                disabled={state.isUpdatingStatus}
                data-testid={`approve-kaizen-${kaizen._id}`}
              >
                <CheckCircle size={ICON_SIZES.action} />
                {t('kaizenItem.approve')}
              </Button>
              <Button
                $variant="outline"
                onClick={() => handleStatusChange('rejected')}
                disabled={state.isUpdatingStatus}
                data-testid={`reject-kaizen-${kaizen._id}`}
              >
                {t('kaizenItem.reject')}
              </Button>
            </>
          )}

          {kaizen.status === 'in_progress' && (
            <Button
              $variant="success"
              onClick={() => handleStatusChange('completed')}
              disabled={state.isUpdatingStatus}
              data-testid={`complete-kaizen-${kaizen._id}`}
            >
              <CheckCircle size={ICON_SIZES.action} />
              {t('kaizenItem.markDone')}
            </Button>
          )}

          {kaizen.status === 'approved' && (
            <Button
              $variant="outline"
              onClick={() => handleStatusChange('in_progress')}
              disabled={state.isUpdatingStatus}
              data-testid={`start-kaizen-${kaizen._id}`}
            >
              <Clock size={ICON_SIZES.action} />
              {t('kaizenItem.startImplementation')}
            </Button>
          )}

          <Button
            $variant="danger"
            onClick={handleDelete}
            disabled={state.isDeleting}
            data-testid={`delete-kaizen-${kaizen._id}`}
          >
            <Trash2 size={ICON_SIZES.action} />
            {t('kaizenItem.delete')}
          </Button>
        </ActionButtons>
      )}

      {/* Voting Section */}
      {canVote && (
        <VoteContainer>
          <VoteButton
            $voteType="like"
            $hasVoted={hasVoted}
            onClick={() => handleVote('like')}
            disabled={state.isVoting}
            title={hasVoted ? t('kaizenItem.clickToChangeYourVote') : t('kaizenItem.worth1Point')}
            aria-label={t('kaizenItem.voteLike', { count: kaizen.votes.like })}
            data-testid={`vote-like-${kaizen._id}`}
          >
            <ThumbsUp size={ICON_SIZES.action} />
            <VoteCount>{kaizen.votes.like}</VoteCount>
          </VoteButton>

          <VoteButton
            $voteType="love"
            $hasVoted={hasVoted}
            onClick={() => handleVote('love')}
            disabled={state.isVoting}
            title={hasVoted ? t('kaizenItem.clickToChangeYourVote') : t('kaizenItem.worth2Points')}
            aria-label={t('kaizenItem.voteLove', { count: kaizen.votes.love })}
            data-testid={`vote-love-${kaizen._id}`}
          >
            <Heart size={ICON_SIZES.action} />
            <VoteCount>{kaizen.votes.love}</VoteCount>
          </VoteButton>

          <VoteButton
            $voteType="dislike"
            $hasVoted={hasVoted}
            onClick={() => handleVote('dislike')}
            disabled={state.isVoting}
            title={hasVoted ? t('kaizenItem.clickToChangeYourVote') : t('kaizenItem.worth1Point2')}
            aria-label={t('kaizenItem.voteDislike', { count: kaizen.votes.dislike })}
            data-testid={`vote-dislike-${kaizen._id}`}
          >
            <ThumbsDown size={ICON_SIZES.action} />
            <VoteCount>{kaizen.votes.dislike}</VoteCount>
          </VoteButton>
        </VoteContainer>
      )}
    </StyledCard>
  );
}

// ============= PROPTYPES =============
KaizenItem.propTypes = {
  kaizen: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired,
    description: PropTypes.string.isRequired,
    impactArea: PropTypes.string.isRequired,
    expectedOutcome: PropTypes.string,
    priorityLevel: PropTypes.string.isRequired,
    status: PropTypes.string.isRequired,
    createdAt: PropTypes.string.isRequired,
    submittedBy: PropTypes.shape({
      _id: PropTypes.string,
      name: PropTypes.string.isRequired
    }).isRequired,
    // Putting it in place: an action with its owner and day
    action: PropTypes.shape({
      owner: PropTypes.shape({ name: PropTypes.string }),
      due: PropTypes.shape({ date: PropTypes.string })
    }),
    // What it saved, and how much of what unit
    saved: PropTypes.shape({
      what: PropTypes.string,
      amount: PropTypes.number,
      unit: PropTypes.string
    }),
    votes: PropTypes.shape({
      like: PropTypes.number.isRequired,
      love: PropTypes.number.isRequired,
      dislike: PropTypes.number.isRequired
    }).isRequired,
    voters: PropTypes.arrayOf(PropTypes.shape({
      user: PropTypes.string.isRequired,
      voteType: PropTypes.string.isRequired,
      votedAt: PropTypes.string
    })).isRequired
  }).isRequired,
  currentUser: PropTypes.shape({
    id: PropTypes.string.isRequired,
    permissions: PropTypes.array
  }),
  onVoteComplete: PropTypes.func,
  onDelete: PropTypes.func,
  onStatusChange: PropTypes.func
};

export default KaizenItem;
