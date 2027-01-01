// client/src/components/app/SMED/ChangeoverList.js
// Changeover list with date-based navigation and card-based display
// UPDATED: Card design matches ChangeoverDashboard for visual consistency

import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { 
  Play,
  CheckCircle,
  Clock,
  Calendar,
  Trash2,
  ClipboardList,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  ArrowDown,
  Plus,
  XCircle
} from 'lucide-react';

import { api, ApiError } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';

import { usePlantTerms, usePlantSettings, useLocalName } from '../../../hooks';
import {
  formatDuration,
  getToolingsArray,
  getStatusVariant,
  getStatusLabel,
  kindSays,
  namesToolings,
  nextSays,
  truncateText,
  formatDate
} from './utils/changeoverUtils';

import { useNotifications } from '../../../hooks/useNotifications';
import { CHANGEOVER_PAGE_LIMIT, SCROLL_ANIMATION_DELAY_MS } from '../../../constants/changeoverConstants';

import { 
  PageContainer, 
  Content, 
  PageTitle,
  ErrorMessage, 
  SuccessMessage,
  Button,
  DashboardSection,
  MainContent,
  EmptyState,
  LoadingSpinner,
  ModalBackground,
  ModalContent,
  ModalHeader,
  ModalTitle,
  CloseButton,
  Grid,
  MessageBanner,
  MetaBadge,
  // Card status components (same as Dashboard)
  StatusBanner,
  StatusBannerLabel,
  StatusBannerValue,
  NotesDisplay,
  // Transition display components (same as Dashboard)
  TransitionContainer,
  TransitionRow,
  TransitionLabel,
  TransitionValue,
  TransitionArrow,
  // Progress components
  ProgressBarContainer,
  ProgressBarFill,
  IconActionButton,
  ConfirmationModal,
  ElectronicSignatureModal
} from '../common';

import ChangeoverChecks from './ChangeoverChecks';

import {
  ChangeoverCard,
  ChangeoverCardBody,
  LineName,
  TransitionSection,
  ProgressSection,
  ProgressLabel,
  CardActions
} from './components';
import { errorMessage } from '../../../i18n/errors';
import AbandonWindow from './AbandonWindow';
import i18n from '../../../i18n';

// ==================== STYLED COMPONENTS ====================
// Only create what's truly unique to this page

// Calendar Navigation Components
const CalendarNavigationWrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-bottom: ${({ theme }) => theme.spacing[4]};
  }
`;

const CalendarNavigation = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  padding: ${({ theme }) => theme.spacing[2]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    gap: ${({ theme }) => theme.spacing[2]};
  }
  
  &::-webkit-scrollbar {
    height: 6px;
  }
  
  &::-webkit-scrollbar-track {
    background: ${({ theme }) => theme.colors.neutral.background.main};
  }
  
  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.neutral.border.main};
    border-radius: ${({ theme }) => theme.borderRadius.full};
  }
`;

const DateNavButton = styled.button`
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[2]};
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  transition: all ${({ theme }) => theme.transitions.base};
  flex-shrink: 0;
  
  &:hover:not(:disabled) {
    background-color: ${({ theme }) => theme.colors.neutral.background.hover};
    border-color: ${({ theme }) => theme.colors.primary.light};
  }
  
  &:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }
`;

const DateButtonsContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[1]};
  align-items: center;
  overflow-x: auto;
  padding: ${({ theme }) => theme.spacing[1]} 0;
  min-width: 0;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

const TodayButtonWrapper = styled.div`
  display: flex;
  justify-content: center;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: none;
  }
`;

const DesktopTodayButtonWrapper = styled.div`
  display: none;
  flex-shrink: 0;
  min-width: 90px;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    display: flex;
    justify-content: flex-start;
  }
`;

const DateButton = styled.button`
  background: ${({ $isSelected, $isToday, theme }) => 
    $isSelected ? theme.colors.primary.main : 
    $isToday ? theme.colors.primary.light + '20' : 
    theme.colors.neutral.background.light};
  color: ${({ $isSelected, theme }) => 
    $isSelected ? theme.colors.neutral.white : theme.colors.neutral.text.primary};
  border: 2px solid ${({ $isToday, $isSelected, theme }) => 
    $isSelected ? theme.colors.primary.main :
    $isToday ? theme.colors.primary.main : 
    theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[2]}`};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  flex-shrink: 0;
  min-width: 85px;
  position: relative;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
    min-width: 120px;
  }
  
  &:hover:not(:disabled) {
    background-color: ${({ $isSelected, theme }) => 
      $isSelected ? theme.colors.primary.dark : theme.colors.neutral.background.hover};
    transform: translateY(-2px);
    box-shadow: ${({ theme }) => theme.shadows.sm};
  }
  
  .date-label {
    font-size: ${({ theme }) => theme.typography.fontSizes.xs};
    font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
    text-transform: uppercase;
    margin-bottom: ${({ theme }) => theme.spacing[1]};
    opacity: 0.7;
  }
  
  .date-day {
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    margin-bottom: ${({ theme }) => theme.spacing[1]};
    
    @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
      font-size: ${({ theme }) => theme.typography.fontSizes.lg};
    }
  }
  
  .date-month {
    font-size: ${({ theme }) => theme.typography.fontSizes.xs};
    
    @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
      font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    }
  }
  
  /* How many changeovers that day: a count, not an alarm, so not red */
  .count-badge {
    position: absolute;
    top: -4px;
    right: -4px;
    background: ${({ theme }) => theme.colors.primary.main};
    color: white;
    font-size: 10px;
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    padding: 2px 6px;
    border-radius: ${({ theme }) => theme.borderRadius.full};
    min-width: 16px;
    text-align: center;
    
    @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
      top: -8px;
      right: -8px;
      font-size: ${({ theme }) => theme.typography.fontSizes.xs};
      padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
      min-width: 20px;
    }
  }
`;

const DateHeader = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    gap: ${({ theme }) => theme.spacing[3]};
    margin-bottom: ${({ theme }) => theme.spacing[3]};
    padding: ${({ theme }) => theme.spacing[3]};
  }
  
  h2 {
    font-size: ${({ theme }) => theme.typography.fontSizes.lg};
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    margin: 0;
    
    @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
      font-size: ${({ theme }) => theme.typography.fontSizes.xl};
    }
  }
`;

const StatusSummary = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-wrap: nowrap;
    gap: ${({ theme }) => theme.spacing[3]};
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  }
`;

const StatusSummaryItem = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  
  &.scheduled { color: ${({ theme }) => theme.colors.status.warning}; }
  &.in-progress { color: ${({ theme }) => theme.colors.status.info}; }
  &.completed { color: ${({ theme }) => theme.colors.status.success}; }
`;

// ==================== CHANGEOVER CARD COMPONENTS ====================
// Card components imported from ./components/ChangeoverCardComponents.js
// Local extensions only below

const ActionButton = styled(Button)`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  
  ${({ $pulse, theme }) => $pulse && `
    animation: pulse 2s ease-in-out infinite;
    
    @keyframes pulse {
      0% { box-shadow: 0 0 0 0 ${theme.colors.primary.main}40; }
      70% { box-shadow: 0 0 0 10px ${theme.colors.primary.main}00; }
      100% { box-shadow: 0 0 0 0 ${theme.colors.primary.main}00; }
    }
  `}
`;

const CardErrorBanner = styled(MessageBanner)`
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const WideModalContent = styled(ModalContent)`
  max-width: 1200px;
`;

// ==================== COMPONENT ====================

function ChangeoverList({ user }) {
  const { t } = useTranslation('smed');
  const localName = useLocalName();
  const terms = usePlantTerms();
  const { rules } = usePlantSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  
  const canSchedule = hasPermission(user, 'MANAGE_SMED');
  const canExecute = hasPermission(user, 'EXECUTE_SMED');
  const isSuperAdmin = hasPermission(user, 'SUPER_ADMIN');
  const canView = canSchedule || canExecute;

  const [changeovers, setChangeovers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [checklistModal, setChecklistModal] = useState(null);
  const [cardErrors, setCardErrors] = useState({});
  // The changeover being abandoned (its id), while the window that asks why is open
  const [abandoning, setAbandoning] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [signatureModal, setSignatureModal] = useState({ isOpen: false, changeoverId: null, action: null, error: '' });
  const { showNotification } = useNotifications();

  const [selectedDate, setSelectedDate] = useState(() => {
    const dateParam = searchParams.get('date');
    if (dateParam) {
      const parsedDate = new Date(dateParam + 'T00:00:00');
      if (!isNaN(parsedDate.getTime())) return parsedDate;
    }
    return new Date();
  });
  const [dateRange, setDateRange] = useState([]);
  const [changeoverCounts, setChangeoverCounts] = useState({});

  const buildDateRange = useCallback((centerDate) => {
    const normalizedBase = new Date(centerDate);
    normalizedBase.setHours(0, 0, 0, 0);
    const range = [];
    for (let i = -3; i <= 3; i++) {
      const date = new Date(normalizedBase);
      date.setDate(normalizedBase.getDate() + i);
      range.push(date);
    }
    return range;
  }, []);
  
  const fetchChangeovers = useCallback(async () => {
    if (!canView) return;
    try {
      setLoading(true);
      setError(null);
      const startOfDay = new Date(selectedDate);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(selectedDate);
      endOfDay.setHours(23, 59, 59, 999);

      const response = await api.changeovers.getAll({
        limit: CHANGEOVER_PAGE_LIMIT,
        sortBy: 'scheduledStart',
        sortOrder: 'asc',
        dateFrom: startOfDay.toISOString(),
        dateTo: endOfDay.toISOString()
      });
      setChangeovers(response.data.changeovers || []);
    } catch (err) {
      console.error('Error fetching changeovers:', err);
      setError(err instanceof ApiError ? err.message : t('changeoverList.failedToLoadChangeovers'));
    } finally {
      setLoading(false);
    }
  }, [canView, selectedDate, t]);
  
  const fetchChangeoverCounts = useCallback(async () => {
    if (!canView || dateRange.length === 0) return;
    try {
      const counts = {};
      await Promise.all(dateRange.map(async (date) => {
        const startOfDay = new Date(date);
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(date);
        endOfDay.setHours(23, 59, 59, 999);
        const response = await api.changeovers.getAll({
          limit: 1,
          dateFrom: startOfDay.toISOString(),
          dateTo: endOfDay.toISOString()
        });
        counts[date.toDateString()] = response.data.pagination?.totalCount || 0;
      }));
      setChangeoverCounts(counts);
    } catch (err) {
      console.error('Error fetching changeover counts:', err);
    }
  }, [canView, dateRange]);

  useEffect(() => {
    const dateParam = searchParams.get('date');
    let targetDate;
    if (dateParam) {
      const parsedDate = new Date(dateParam + 'T00:00:00');
      if (!isNaN(parsedDate.getTime())) {
        parsedDate.setHours(0, 0, 0, 0);
        targetDate = parsedDate;
      }
    }
    if (!targetDate) {
      targetDate = new Date();
      targetDate.setHours(0, 0, 0, 0);
    }
    setDateRange(buildDateRange(targetDate));
    setSelectedDate(targetDate);
    setTimeout(() => {
      const selectedButton = document.querySelector('[data-selected="true"]');
      if (selectedButton) {
        selectedButton.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
      }
    }, 200);
  }, [searchParams, buildDateRange]);
  
  useEffect(() => { fetchChangeovers(); }, [fetchChangeovers]);
  useEffect(() => { fetchChangeoverCounts(); }, [fetchChangeoverCounts]);

  const navigateDate = (direction) => {
    const newDate = new Date(selectedDate);
    newDate.setDate(newDate.getDate() + direction);
    newDate.setHours(0, 0, 0, 0);
    setSelectedDate(newDate);
    const firstDate = dateRange[0];
    const lastDate = dateRange[dateRange.length - 1];
    if (newDate < firstDate || newDate > lastDate) {
      setDateRange(buildDateRange(newDate));
    }
    setTimeout(() => {
      const selectedButton = document.querySelector('[data-selected="true"]');
      if (selectedButton) {
        selectedButton.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }, SCROLL_ANIMATION_DELAY_MS);
  };

  const jumpToToday = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    setSelectedDate(today);
    setDateRange(buildDateRange(today));
    setSearchParams({});
    setTimeout(() => {
      const selectedButton = document.querySelector('[data-selected="true"]');
      if (selectedButton) {
        selectedButton.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }, SCROLL_ANIMATION_DELAY_MS);
  };
  
  const formatDateHeader = (date) => {
    return date.toLocaleDateString(i18n.language, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  };
  
  const formatDateButton = (date) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const isToday = date.getTime() === today.getTime();
    return {
      label: isToday ? 'TODAY' : date.toLocaleDateString(i18n.language, { weekday: 'short' }).toUpperCase(),
      day: date.getDate(),
      month: date.toLocaleDateString(i18n.language, { month: 'short' })
    };
  };
  
  const getStatusCounts = () => {
    const counts = { scheduled: 0, in_progress: 0, completed: 0 };
    changeovers.forEach(c => {
      if (c.status === 'scheduled') counts.scheduled++;
      else if (c.status === 'in_progress') counts.in_progress++;
      else if (c.status === 'completed') counts.completed++;
    });
    return counts;
  };

  const handleChangeoverAction = async (changeoverId, action) => {
    setCardErrors(prev => ({ ...prev, [changeoverId]: null }));
    const changeover = changeovers.find(c => c.changeoverId === changeoverId);
    
    try {
      switch (action) {
        case 'complete':
          // Signed, unless the plant's rule says a changeover is not (Plant Settings > Rules)
          if (rules?.signChangeovers === false) await handleSignatureConfirm({}, { changeoverId, action: 'complete' });
          else setSignatureModal({ isOpen: true, changeoverId, action: 'complete', error: '' });
          return;
        // Starting it asks for its checklist, where the plant has one for a changeover
        case 'start':
          await api.changeovers.start(changeoverId, {});
          setSuccess(t('changeoverList.started'));
          fetchChangeovers();
          return;
        case 'checklist':
          setChecklistModal(changeoverId);
          return;
        case 'delete': {
          let confirmMessage = t('changeoverList.areYouSureYouWant');
          let confirmTitle = t('changeoverList.deleteChangeover');
          if (changeover?.status === 'scheduled') {
            confirmMessage = t('changeoverList.areYouSureYouWant2');
            confirmTitle = t('changeoverList.cancelChangeover');
          } else if (changeover?.status === 'in_progress') {
            confirmMessage = t('changeoverList.areYouSureYouWant3');
          } else if (changeover?.status === 'completed') {
            confirmMessage = t('changeoverList.areYouSureYouWant4');
          }
          setConfirmDialog({
            title: confirmTitle,
            message: confirmMessage,
            variant: 'danger',
            confirmText: changeover?.status === 'scheduled' ? t('changeoverList.cancelChangeover') : t('changeoverList.delete'),
            onConfirm: () => {
              setConfirmDialog(null);
              if (rules?.signChangeovers === false) handleSignatureConfirm({}, { changeoverId, action: 'delete', status: changeover?.status });
              else setSignatureModal({ isOpen: true, changeoverId, action: 'delete', status: changeover?.status, error: '' });
            }
          });
          return;
        }
        default:
          return;
      }
    } catch (err) {
      console.error(`Error ${action}ing changeover:`, err);
      if (action === 'complete' && err?.data?.details?.reason === 'CHECKS_OPEN') {
        showNotification({ type: 'error', message: t('changeoverList.allTasksMustBeCompleted') });
      } else {
        setError(err instanceof ApiError ? errorMessage(err, 'smed:changeoverList.failedToUpdate') : t('changeoverList.failedToUpdate'));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  // Its checklist: the checks it asked for as it started (none where the plant has no checklist)
  const hasTasks = changeover => (changeover.checks || []).length > 0;
  const openTasks = changeover => (changeover.checks || []).some(check => check.state === 'open');
  const progress = (changeover) => {
    const total = (changeover.checks || []).reduce((sum, check) => sum + check.asks, 0);
    const completed = (changeover.checks || []).reduce((sum, check) => sum + check.answered, 0);
    return { total, completed, percentage: total ? Math.round((completed / total) * 100) : 0 };
  };

  const canPerformAction = (changeover, action) => {
    switch (action) {
      case 'start': return canExecute && changeover.status === 'scheduled';
      case 'complete': return (isSuperAdmin && (changeover.status === 'in_progress' || changeover.status === 'scheduled'))
        || (canExecute && changeover.status === 'in_progress' && !openTasks(changeover));
      case 'delete': return canSchedule;
      default: return false;
    }
  };

  const handleSignatureConfirm = async (sigFields, target = signatureModal) => {
    const { changeoverId, action, status } = target;
    try {
      if (action === 'complete') {
        await api.changeovers.complete(changeoverId, sigFields);
        setSignatureModal({ isOpen: false, changeoverId: null, action: null, error: '' });
        setSuccess(t('changeoverList.changeoverCompletedSuccessfully'));
      } else {
        await api.changeovers.delete(changeoverId, sigFields);
        setSignatureModal({ isOpen: false, changeoverId: null, action: null, error: '' });
        setSuccess(t(status === 'scheduled' ? 'changeoverList.cancelledOk' : 'changeoverList.deletedOk'));
      }
      fetchChangeovers();
    } catch (err) {
      console.error(`Error ${action}ing changeover:`, err);
      const said = err instanceof ApiError ? err.message : t('changeoverList.verificationFailed');
      // (with no dialog open, the reason is said on the page)
      if (target === signatureModal) setSignatureModal(prev => ({ ...prev, error: said }));
      else setError(said);
    }
  };

  // Give up a changeover that was started; true when it was saved
  const abandon = async (reason) => {
    try {
      await api.changeovers.abandon(abandoning, reason);
      setSuccess(t('abandon.done'));
      fetchChangeovers();
      return true;
    } catch (err) {
      setCardErrors(prev => ({ ...prev, [abandoning]: err instanceof ApiError ? errorMessage(err, 'smed:abandon.failed') : t('abandon.failed') }));
      return false;
    }
  };

  // Render changeover card (matching Dashboard design)
  const renderChangeoverCard = (changeover) => {
    const fromToolings = getToolingsArray(changeover, 'from', localName);
    const toToolings = getToolingsArray(changeover, 'to', localName);
    const statusVariant = getStatusVariant(changeover.status, changeover.isOverdue);
    const statusLabel = getStatusLabel(changeover.status, changeover.isOverdue);
    
    return (
      <ChangeoverCard key={changeover.changeoverId}>
        <StatusBanner $variant={statusVariant}>
          <StatusBannerLabel>{statusLabel}</StatusBannerLabel>
          <StatusBannerValue>{formatDate(changeover.scheduledStart)}</StatusBannerValue>
        </StatusBanner>
        
        <ChangeoverCardBody>
          <LineName>
            {terms.line}: {changeover.lineId?.name || t('changeoverList.unknown')}
          </LineName>
          
          {kindSays(changeover, localName) && <MetaBadge data-testid="changeover-kind">{kindSays(changeover, localName)}</MetaBadge>}
          {/* A space between the badges, so they don't read as one word ("ChangeoverThen:") */}
          {' '}
          {nextSays(changeover, localName) && (
            <MetaBadge data-testid="changeover-next" style={{ marginLeft: '8px' }}>
              {t(changeover.nextRun.trial ? 'nextRun.thenTrial' : 'nextRun.then', { what: nextSays(changeover, localName) })}
            </MetaBadge>
          )}

          {/* A wash-down or a coil change names no tooling: nothing to show from and to */}
          {namesToolings(changeover) && (
            <TransitionSection>
              <TransitionContainer>
                <TransitionRow>
                  <TransitionLabel>{t('changeoverList.from')}</TransitionLabel>
                  <TransitionValue>
                    {fromToolings.map((tooling, i) => (
                      <div key={i}>{truncateText(tooling)}</div>
                    ))}
                  </TransitionValue>
                </TransitionRow>
              
                <TransitionArrow>
                  <ArrowDown size={16} />
                </TransitionArrow>
              
                <TransitionRow>
                  <TransitionLabel>{t('changeoverList.to')}</TransitionLabel>
                  <TransitionValue>
                    {toToolings.map((tooling, i) => (
                      <div key={i}>{truncateText(tooling)}</div>
                    ))}
                  </TransitionValue>
                </TransitionRow>
              </TransitionContainer>
            </TransitionSection>
          )}
          
          {/* Progress bar for in-progress changeovers */}
          {changeover.status === 'in_progress' && hasTasks(changeover) && (
            <ProgressSection>
              <ProgressLabel>
                <span>{t('changeoverList.taskProgress')}</span>
                <span>{progress(changeover).completed} / {progress(changeover).total}</span>
              </ProgressLabel>
              <ProgressBarContainer>
                <ProgressBarFill $percentage={progress(changeover).percentage} />
              </ProgressBarContainer>
            </ProgressSection>
          )}
          
          {/* Duration for completed changeovers */}
          {changeover.status === 'completed' && changeover.actualDuration != null && (
            <MetaBadge style={{ marginTop: '12px' }}>
              {t('changeoverList.duration', { duration: formatDuration(changeover.actualDuration) })}
            </MetaBadge>
          )}
          
          {/* Abandoned: why */}
          {changeover.status === 'abandoned' && changeover.abandonReason && (
            <NotesDisplay style={{ marginTop: '12px' }} data-testid="abandon-reason">
              {t('abandon.because', { reason: changeover.abandonReason })}
            </NotesDisplay>
          )}

          {/* Notes */}
          {changeover.notes && (
            <NotesDisplay style={{ marginTop: '12px' }}>
              {truncateText(changeover.notes, 100)}
            </NotesDisplay>
          )}
          
          {/* Action Buttons */}
          <CardActions>
            {cardErrors[changeover.changeoverId] && (
              <CardErrorBanner $variant="error">
                <AlertTriangle size={16} style={{ display: 'inline', marginRight: '8px' }} />
                {cardErrors[changeover.changeoverId]}
              </CardErrorBanner>
            )}
            
            {canPerformAction(changeover, 'start') && (
              <ActionButton $variant="primary" onClick={() => handleChangeoverAction(changeover.changeoverId, 'start')}>
                <Play size={14} /> {t('changeoverList.start')}
              </ActionButton>
            )}

            {changeover.status === 'in_progress' && canExecute && hasTasks(changeover) && (
              <ActionButton
                $variant="primary"
                $pulse={openTasks(changeover)}
                onClick={() => handleChangeoverAction(changeover.changeoverId, 'checklist')}
              >
                <ClipboardList size={14} /> {t('changeoverList.tasks')}
                <span style={{ marginLeft: '4px', fontSize: '11px' }}>
                  ({progress(changeover).completed}/{progress(changeover).total})
                </span>
              </ActionButton>
            )}

            {canPerformAction(changeover, 'complete') && (
              <ActionButton
                $variant="secondary"
                onClick={() => handleChangeoverAction(changeover.changeoverId, 'complete')}
                title={openTasks(changeover) ? t('changeoverList.superAdminOverrideCompleteWith') : undefined}
              >
                <CheckCircle size={14} /> {t('changeoverList.complete')}
              </ActionButton>
            )}

            {/* Started and not going to be finished: given up, with a reason */}
            {changeover.status === 'in_progress' && canExecute && (
              <ActionButton $variant="secondary" onClick={() => setAbandoning(changeover.changeoverId)}>
                <XCircle size={14} /> {t('abandon.abandon')}
              </ActionButton>
            )}

            {changeover.status !== 'in_progress' && hasTasks(changeover) && (
              <ActionButton $variant="secondary" onClick={() => handleChangeoverAction(changeover.changeoverId, 'checklist')}>
                <Eye size={14} /> {t('changeoverList.viewTasks')}
              </ActionButton>
            )}

            {canPerformAction(changeover, 'delete') && (
              <IconActionButton $variant="danger" onClick={() => handleChangeoverAction(changeover.changeoverId, 'delete')} title={changeover.status === 'scheduled' ? t('changeoverList.cancelChangeover2') : t('changeoverList.deleteChangeover2')}>
                <Trash2 size={15} />
              </IconActionButton>
            )}
          </CardActions>
        </ChangeoverCardBody>
      </ChangeoverCard>
    );
  };

  if (!canView) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('nav:menu.upcomingChangeovers')}</PageTitle>
          <ErrorMessage>{t('changeoverList.youDoNotHavePermission')}</ErrorMessage>
        </Content>
      </PageContainer>
    );
  }

  const statusCounts = getStatusCounts();
  const isToday = selectedDate.toDateString() === new Date().toDateString();
  
  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('nav:menu.upcomingChangeovers')}</PageTitle>
        
        <CalendarNavigationWrapper>
          <CalendarNavigation>
            <DesktopTodayButtonWrapper>
              {!isToday && (
                <Button onClick={jumpToToday} $variant="secondary">
                  <Calendar size={16} /> {t('changeoverList.today')}
                </Button>
              )}
            </DesktopTodayButtonWrapper>
            
            <DateNavButton onClick={() => navigateDate(-1)} aria-label={t('changeoverList.earlierDays')}>
              <ChevronLeft size={20} aria-hidden="true" />
            </DateNavButton>
            
            <DateButtonsContainer>
              {dateRange.map((date) => {
                const dateStr = date.toDateString();
                const todayStr = new Date().toDateString();
                const isSelected = dateStr === selectedDate.toDateString();
                const isTodayDate = dateStr === todayStr;
                const formatted = formatDateButton(date);
                const count = changeoverCounts[dateStr] || 0;
                
                return (
                  <DateButton
                    key={dateStr}
                    onClick={() => setSelectedDate(date)}
                    $isSelected={isSelected}
                    $isToday={isTodayDate}
                    data-selected={isSelected}
                    data-date={dateStr}
                  >
                    <div className="date-label">{formatted.label}</div>
                    <div className="date-day">{formatted.day}</div>
                    <div className="date-month">{formatted.month}</div>
                    {count > 0 && <div className="count-badge">{count}</div>}
                  </DateButton>
                );
              })}
            </DateButtonsContainer>
            
            <DateNavButton onClick={() => navigateDate(1)} aria-label={t('changeoverList.laterDays')}>
              <ChevronRight size={20} aria-hidden="true" />
            </DateNavButton>
          </CalendarNavigation>
          
          {!isToday && (
            <TodayButtonWrapper>
              <Button onClick={jumpToToday} $variant="secondary">
                <Calendar size={16} /> {t('changeoverList.jumpToToday')}
              </Button>
            </TodayButtonWrapper>
          )}
        </CalendarNavigationWrapper>
        
        <MainContent>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {success && <SuccessMessage>{success}</SuccessMessage>}
          
          <DateHeader>
            <h2>{formatDateHeader(selectedDate)}</h2>
            <StatusSummary>
              {statusCounts.scheduled > 0 && (
                <StatusSummaryItem className="scheduled">
                  <Clock size={16} /> {t('changeoverList.scheduled', { scheduled: statusCounts.scheduled })}
                </StatusSummaryItem>
              )}
              {statusCounts.in_progress > 0 && (
                <StatusSummaryItem className="in-progress">
                  <Play size={16} /> {t('changeoverList.inProgress', { in_progress: statusCounts.in_progress })}
                </StatusSummaryItem>
              )}
              {statusCounts.completed > 0 && (
                <StatusSummaryItem className="completed">
                  <CheckCircle size={16} /> {t('changeoverList.completed', { completed: statusCounts.completed })}
                </StatusSummaryItem>
              )}
            </StatusSummary>
          </DateHeader>

          <DashboardSection>
            {loading ? (
              <LoadingSpinner message={t('changeoverList.loadingChangeovers')} />
            ) : changeovers.length === 0 ? (
              <EmptyState
                icon={Calendar}
                title={t(isToday ? 'changeoverList.noneToday' : 'changeoverList.noneOnDate')}
                message={canSchedule
                  ? t('changeoverList.scheduleOneToPlanThe')
                  : t(isToday ? 'changeoverList.nothingToday' : 'changeoverList.nothingOnDate')}
              >
                {canSchedule && (
                  <Button as={Link} to="/changeovers/schedule" $variant="primary">
                    <Plus size={16} /> {t('changeoverList.scheduleAChangeover')}
                  </Button>
                )}
              </EmptyState>
            ) : (
              <Grid $minWidth="320px">
                {changeovers.map(renderChangeoverCard)}
              </Grid>
            )}
          </DashboardSection>
        </MainContent>
      </Content>
      
      {checklistModal && (
        <ModalBackground onClick={() => setChecklistModal(null)}>
          <WideModalContent onClick={(e) => e.stopPropagation()}>
            <ModalHeader>
              <ModalTitle>{t('changeoverList.changeoverTasks')}</ModalTitle>
              <CloseButton onClick={() => setChecklistModal(null)}>×</CloseButton>
            </ModalHeader>
            <ChangeoverChecks
              checkIds={((changeovers.find(one => one.changeoverId === checklistModal) || {}).checks || []).map(check => check._id)}
              me={user?.id}
              onChanged={fetchChangeovers}
              onClose={() => setChecklistModal(null)}
            />
          </WideModalContent>
        </ModalBackground>
      )}
      
      {abandoning && (
        <AbandonWindow changeoverId={abandoning} onAbandon={abandon} onClose={() => setAbandoning(null)} />
      )}

      <ConfirmationModal
        isOpen={!!confirmDialog}
        onClose={() => setConfirmDialog(null)}
        onConfirm={confirmDialog?.onConfirm || (() => {})}
        title={confirmDialog?.title || t('changeoverList.confirm')}
        message={confirmDialog?.message || t('changeoverList.areYouSure')}
        variant={confirmDialog?.variant || 'danger'}
        confirmText={confirmDialog?.confirmText || t('changeoverList.confirm')}
      />

      <ElectronicSignatureModal
        isOpen={signatureModal.isOpen}
        onClose={() => setSignatureModal({ isOpen: false, changeoverId: null, action: null, error: '' })}
        onConfirm={handleSignatureConfirm}
        title={signatureModal.action === 'complete' ? t('changeoverList.confirmChangeoverCompletion') : t('changeoverList.confirmChangeoverCancellation')}
        description={signatureModal.action === 'complete'
          ? t('changeoverList.completingAChangeoverRequiresRe')
          : t('changeoverList.cancellingAChangeoverRequiresRe')}
        error={signatureModal.error}
      />
    </PageContainer>
  );
}

ChangeoverList.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    permissions: PropTypes.array
  }).isRequired
};

export default ChangeoverList;
