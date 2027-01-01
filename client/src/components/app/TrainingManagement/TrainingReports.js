// client/src/components/app/TrainingManagement/TrainingReports.js
// Training reports with two tabs: Training Overview (by training) and Team Compliance (by user)
// Consolidated User Progress + User History into single Team Compliance tab

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { api } from '../../../utils/apiClient';
import { hasAnyPermission } from '../../../utils/permissions';
import QuizAttemptDetailsModal from './QuizAttemptDetailsModal';

import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  SuccessMessage,
  DashboardContainer,
  Badge,
  LoadingContainer,
  FilterBar,
  FilterGroup,
  FilterLabel,
  FilterSelect,
  SearchInputWrapper,
  FilterInput,
  CollapsibleFilterBar,
  EmptyState,
  Button,
  ProgressBarContainer,
  ProgressBarFill,
  StatsContainer,
  StatCardComponent,
  // Common Tab components
  TabContainer,
  TabList,
  Tab,
  TabContent,
  // Common Card components
  Card as CommonCard,
  CardHeader as CommonCardHeader,
  CardContent as CommonCardContent,
  CardTitle as CommonCardTitle,
  // Common Table components
  Table as CommonTable,
  Th,
  Td,
  // Modal components for waive dialog
  ModalBackground,
  ModalContent,
  ModalHeader,
  ModalTitle,
  CloseButton,
  // Common form components for waive modal
  FormGroup,
  ModalInputLabel,
  TextArea,
  ModalFormActions,
  // InfoBox replaces custom DataWarningBanner/LoadingBanner
  InfoBox,
  DangerButton,
  SecondaryText,
  MetaText
} from '../common';

// Import shared Training helpers
import {
  formatDate,
  getStatusBadgeVariant,
  getStatusText
} from './trainingHelpers';
import { getCurrentESTTime } from '../../../utils/timezone/timezoneUtils';
import { errorMessage } from '../../../i18n/errors';
import { useSignature } from '../common/Modal/SignatureProvider';
import { downloadCsv } from '../../../utils/csv';
import { pressable } from '../../../utils/pressable';

// ==================== STYLED COMPONENTS ====================


// Use common Card components with minimal overrides for this page's specific styling needs
const Card = styled(CommonCard)`
  padding: 0;
  overflow: hidden;
`;

const CardHeader = styled(CommonCardHeader)`
  padding: ${({ theme }) => theme.spacing[4]};
  margin-bottom: 0;
`;

const CardTitle = styled(CommonCardTitle)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const CardContent = styled(CommonCardContent)`
  padding: ${({ theme }) => theme.spacing[4]};
`;

// Container for team members list - flows naturally within page scroll
const ScrollableUserList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

// Table uses common Table/Th/Td
const Table = CommonTable;
const TableHeader = Th;
const TableCell = Td;

const UserInfo = styled.div`
  display: flex;
  flex-direction: column;
`;

const UserName = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const UserRole = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ProgressWrapper = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  min-width: 120px;
`;

const ProgressText = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  min-width: 35px;
`;

// Use common SearchInputWrapper from Filter components
// Local wrapper for max-width constraint specific to this page
const SearchInput = styled(SearchInputWrapper)`
  flex: 1;
  max-width: 300px;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    max-width: none;
    width: 100%;
  }
`;

// Use common FilterInput with left padding for search icon
const StyledInput = styled(FilterInput)`
  padding-left: ${({ theme }) => theme.spacing[10]};
`;

// ==================== TEAM COMPLIANCE STYLED COMPONENTS ====================

const TeamMemberRow = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  overflow: hidden;
`;

const TeamMemberHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  cursor: pointer;
  transition: background-color ${({ theme }) => theme.transitions.base};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

const TeamMemberInfo = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  flex: 1;
`;

const UserAvatar = styled.div`
  width: 40px;
  height: 40px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background-color: ${({ theme }) => theme.colors.primary.main}15;
  color: ${({ theme }) => theme.colors.primary.text};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
`;

const TeamMemberDetails = styled.div`
  flex: 1;
  min-width: 0;
`;

const TeamMemberName = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const TeamMemberRole = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const TeamMemberStats = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    display: none;
  }
`;

const StatItem = styled.div`
  text-align: center;
  min-width: 60px;
`;

const StatItemValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme, $variant }) => {
    switch ($variant) {
      case 'success': return theme.colors.status.success;
      case 'warning': return theme.colors.status.warning;
      case 'error': return theme.colors.status.error;
      default: return theme.colors.neutral.text.primary;
    }
  }};
`;

const StatItemLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ExpandIcon = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  transition: transform ${({ theme }) => theme.transitions.base};
  transform: ${({ $expanded }) => $expanded ? 'rotate(90deg)' : 'rotate(0)'};
`;

const TeamMemberExpanded = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const ExpandedSection = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  &:last-child {
    margin-bottom: 0;
  }
`;

const ExpandedSectionTitle = styled.h4`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const SummaryGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const SummaryCard = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  border-left: 3px solid ${({ theme, $color }) => theme.colors.status[$color] || theme.colors.primary.main};
`;

const SummaryValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const SummaryLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;

const TrainingItem = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[3]};

  &:last-child {
    margin-bottom: 0;
  }
`;

const TrainingItemInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const TrainingItemTitle = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const TrainingItemMeta = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const TrainingItemActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;


const NoDataMessage = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[6]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const AdminBadge = styled(Badge)`
  margin-left: ${({ theme }) => theme.spacing[2]};
`;

// DataWarningBanner and LoadingBanner replaced by common InfoBox ($variant="warning" / $variant="info")

// ==================== HELPER FUNCTIONS ====================
const getProgressVariant = (percentage) => {
  if (percentage >= 80) return 'success';
  if (percentage >= 50) return 'warning';
  return 'error';
};

/**
 * Determine compliance status for a user based on their training history
 * @param {Object} userHistory - The user's training history from cache
 * @returns {'compliant' | 'needs_attention' | 'overdue' | 'no_data'}
 */
const getUserComplianceStatus = (userHistory) => {
  if (!userHistory?.summary) return 'no_data';
  
  const { totalOverdue, overallCompletionRate, totalTrainingsAssigned } = userHistory.summary;
  
  if (totalTrainingsAssigned === 0) return 'no_data';
  if (totalOverdue > 0) return 'overdue';
  if (overallCompletionRate >= 80) return 'compliant';
  return 'needs_attention';
};

// ==================== MAIN COMPONENT ====================

function TrainingReports({ user, embedded = false }) {
  const { t } = useTranslation('training');
  const sign = useSignature();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [overviewData, setOverviewData] = useState(null);
  const [trainings, setTrainings] = useState([]);
  const [trainingStats, setTrainingStats] = useState({}); // Real-time stats from server
  const [activeTab, setActiveTab] = useState('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Team Compliance State
  const [viewableUsers, setViewableUsers] = useState([]);
  const [isAdminView, setIsAdminView] = useState(false);
  const [expandedUsers, setExpandedUsers] = useState({});
  const [userHistoryCache, setUserHistoryCache] = useState({});
  const [loadingUsers, setLoadingUsers] = useState({});
  
  // Server-calculated team summary (accurate for ALL viewable users)
  const [serverTeamSummary, setServerTeamSummary] = useState(null);
  const [teamSummaryLoading, setTeamSummaryLoading] = useState(false);
  
  // Team Compliance Filters
  const [roleFilter, setRoleFilter] = useState('all');
  const [trainingFilter, setTrainingFilter] = useState('all');
  const [complianceFilter, setComplianceFilter] = useState('all');
  
  // Users assigned to selected training (for training filter)
  const [usersAssignedToTraining, setUsersAssignedToTraining] = useState(null);
  const [trainingFilterLoading, setTrainingFilterLoading] = useState(false);
  
  // Bulk loading state for compliance filter
  const [isBulkLoadingUsers, setIsBulkLoadingUsers] = useState(false);
  const [bulkLoadProgress, setBulkLoadProgress] = useState({ loaded: 0, total: 0 });
  
  // Track if we've already loaded all users for compliance filtering
  const allUsersLoadedRef = useRef(false);
  
  // Quiz Attempt Details Modal state
  const [attemptDetailsModal, setAttemptDetailsModal] = useState({
    isOpen: false,
    userId: null,
    attemptId: null,
    assignmentId: null
  });

  // Handler to open the quiz attempt details modal
  const openAttemptDetailsModal = useCallback((userId, attemptId, assignmentId) => {
    setAttemptDetailsModal({ isOpen: true, userId, attemptId, assignmentId: assignmentId || null });
  }, []);

  // Handler to close the quiz attempt details modal
  const closeAttemptDetailsModal = useCallback(() => {
    setAttemptDetailsModal({ isOpen: false, userId: null, attemptId: null, assignmentId: null });
  }, []);

  // Handler called when a review is completed in the details modal
  const handleReviewComplete = useCallback(() => {
    // Refresh the user's history in the cache
    if (attemptDetailsModal.userId) {
      setUserHistoryCache(prev => {
        const next = { ...prev };
        delete next[attemptDetailsModal.userId];
        return next;
      });
      // Re-fetch user history
      fetchUserHistory(attemptDetailsModal.userId);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptDetailsModal.userId]);

  // Waive assignment modal state
  const [waiveModal, setWaiveModal] = useState({ isOpen: false, assignment: null, userId: null });
  const [waiveReason, setWaiveReason] = useState('');
  const [isWaiving, setIsWaiving] = useState(false);
  const [success, setSuccess] = useState(null);

  // Bulk waive state
  const [selectedAssignments, setSelectedAssignments] = useState([]);
  const [bulkWaiveModal, setBulkWaiveModal] = useState({ isOpen: false, userId: null });
  const [bulkWaiveReason, setBulkWaiveReason] = useState('');
  const [isBulkWaiving, setIsBulkWaiving] = useState(false);

  const canWaive = hasAnyPermission(user, ['MANAGE_TRAINING', 'ASSIGN_TRAINING']);

  const openWaiveModal = useCallback((assignmentId, trainingTitle, userId) => {
    setWaiveModal({ isOpen: true, assignment: { id: assignmentId, title: trainingTitle }, userId });
    setWaiveReason('');
  }, []);

  const closeWaiveModal = useCallback(() => {
    setWaiveModal({ isOpen: false, assignment: null, userId: null });
    setWaiveReason('');
  }, []);

  const handleWaive = useCallback(async () => {
    if (!waiveModal.assignment?.id || !waiveReason.trim()) return;
    const signature = await sign({ description: t('common:signature.trainingWaiver') });
    if (!signature) return;
    setIsWaiving(true);
    try {
      await api.training.assignments.waive(waiveModal.assignment.id, { reason: waiveReason.trim(), ...signature });
      setSuccess(t('trainingReports.hasBeenWaived', { title: waiveModal.assignment.title }));
      // Refresh that user's history
      const userId = waiveModal.userId;
      closeWaiveModal();
      if (userId) {
        setUserHistoryCache(prev => {
          const next = { ...prev };
          delete next[userId];
          return next;
        });
      }
    } catch (err) {
      setError(errorMessage(err, 'training:trainingReports.failedToWaiveAssignment'));
    } finally {
      setIsWaiving(false);
    }
  }, [waiveModal, waiveReason, closeWaiveModal, t, sign]);

  const toggleAssignmentSelection = useCallback((assignmentId) => {
    setSelectedAssignments(prev =>
      prev.includes(assignmentId)
        ? prev.filter(id => id !== assignmentId)
        : [...prev, assignmentId]
    );
  }, []);

  const openBulkWaiveModal = useCallback((userId) => {
    setBulkWaiveModal({ isOpen: true, userId });
    setBulkWaiveReason('');
  }, []);

  const closeBulkWaiveModal = useCallback(() => {
    setBulkWaiveModal({ isOpen: false, userId: null });
    setBulkWaiveReason('');
  }, []);

  const handleBulkWaive = useCallback(async () => {
    if (selectedAssignments.length === 0 || !bulkWaiveReason.trim()) return;
    const signature = await sign({ description: t('common:signature.trainingWaiver') });
    if (!signature) return;
    setIsBulkWaiving(true);
    try {
      const results = await Promise.allSettled(
        selectedAssignments.map(id =>
          api.training.assignments.waive(id, { reason: bulkWaiveReason.trim(), ...signature })
        )
      );
      const succeeded = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;
      setSuccess(failed > 0 ? t('trainingReports.bulkWaivedFailed', { count: succeeded, failed }) : t('trainingReports.bulkWaived', { count: succeeded }));
      const userId = bulkWaiveModal.userId;
      closeBulkWaiveModal();
      setSelectedAssignments([]);
      if (userId) {
        setUserHistoryCache(prev => {
          const next = { ...prev };
          delete next[userId];
          return next;
        });
        fetchUserHistory(userId);
      }
    } catch (err) {
      setError(errorMessage(err, 'training:trainingReports.failedToBulkWaiveAssignments'));
    } finally {
      setIsBulkWaiving(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAssignments, bulkWaiveReason, bulkWaiveModal, closeBulkWaiveModal]);

  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  useEffect(() => {
    fetchReportData();
  }, []);

  // Fetch viewable users and team summary when Team Compliance tab is selected
  useEffect(() => {
    if (activeTab === 'teamCompliance') {
      fetchViewableUsers();
      fetchTeamSummary();
    }
  }, [activeTab]);

  // Auto-load user histories for filtered users when any filter is applied
  useEffect(() => {
    // For compliance filter, we need all user histories to filter properly
    if (complianceFilter !== 'all' && viewableUsers.length > 0 && !allUsersLoadedRef.current) {
      loadAllUserHistories();
    }
    // For role/training filters, load histories for filtered users to show accurate summary stats
    else if ((roleFilter !== 'all' || trainingFilter !== 'all') && viewableUsers.length > 0) {
      // Calculate filtered users inline to avoid dependency on filteredUsers memo
      const currentFilteredUsers = viewableUsers.filter(u => {
        const matchesRole = roleFilter === 'all' || u.dynamicRole?._id === roleFilter;
        let matchesTraining = true;
        if (trainingFilter !== 'all' && usersAssignedToTraining !== null) {
          matchesTraining = usersAssignedToTraining.has(u._id);
        }
        return matchesRole && matchesTraining;
      });
      
      // Load histories for filtered users that aren't already cached
      const usersNeedingHistory = currentFilteredUsers.filter(u => !userHistoryCache[u._id]);
      if (usersNeedingHistory.length > 0 && usersNeedingHistory.length <= 20) {
        // Only auto-load if reasonable number of users
        usersNeedingHistory.forEach(u => fetchUserHistory(u._id));
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complianceFilter, roleFilter, trainingFilter, viewableUsers, usersAssignedToTraining]);

  // Fetch users assigned to selected training when training filter changes
  useEffect(() => {
    const fetchUsersForTraining = async () => {
      if (trainingFilter === 'all') {
        setUsersAssignedToTraining(null);
        return;
      }
      
      setTrainingFilterLoading(true);
      try {
        const response = await api.training.reports.getUsersByTraining(trainingFilter);
        const data = response.data || response;
        setUsersAssignedToTraining(new Set(data.assignedUserIds || []));
      } catch (err) {
        console.error('Error fetching users for training:', err);
        setUsersAssignedToTraining(null);
      } finally {
        setTrainingFilterLoading(false);
      }
    };
    
    fetchUsersForTraining();
  }, [trainingFilter]);

  /**
   * Load all user histories in parallel with rate limiting
   * Called when compliance filter is changed to enable accurate filtering
   */
  const loadAllUserHistories = async () => {
    // Get users that haven't been loaded yet
    const usersToLoad = viewableUsers.filter(u => !userHistoryCache[u._id]);
    
    if (usersToLoad.length === 0) {
      allUsersLoadedRef.current = true;
      return;
    }
    
    setIsBulkLoadingUsers(true);
    setBulkLoadProgress({ loaded: 0, total: usersToLoad.length });
    
    // Load in batches of 5 to avoid overwhelming the server
    const BATCH_SIZE = 5;
    let loadedCount = 0;
    
    for (let i = 0; i < usersToLoad.length; i += BATCH_SIZE) {
      const batch = usersToLoad.slice(i, i + BATCH_SIZE);
      
      // Load batch in parallel
      const results = await Promise.allSettled(
        batch.map(async (u) => {
          try {
            const response = await api.training.reports.getUserHistory(u._id);
            const data = response.data || response;
            return { userId: u._id, data };
          } catch (err) {
            console.error(`Error loading history for user ${u._id}:`, err);
            return { userId: u._id, data: null, error: err };
          }
        })
      );
      
      // Update cache with results
      const newCacheEntries = {};
      results.forEach((result) => {
        if (result.status === 'fulfilled' && result.value.data) {
          newCacheEntries[result.value.userId] = result.value.data;
        }
      });
      
      if (Object.keys(newCacheEntries).length > 0) {
        setUserHistoryCache(prev => ({ ...prev, ...newCacheEntries }));
      }
      
      loadedCount += batch.length;
      setBulkLoadProgress({ loaded: loadedCount, total: usersToLoad.length });
    }
    
    allUsersLoadedRef.current = true;
    setIsBulkLoadingUsers(false);
  };

  const fetchReportData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      // Fetch overview, trainings list, AND real-time training stats
      const [overviewResponse, trainingsResponse, trainingStatsResponse] = await Promise.all([
        api.training.reports.getOverview(),
        api.training.getAll({ limit: 100 }),
        api.training.reports.getTrainingStats()
      ]);

      setOverviewData(overviewResponse.data || overviewResponse);
      setTrainings(trainingsResponse.data?.trainings || trainingsResponse.trainings || []);
      
      // Build a map of training ID -> real-time stats
      const statsData = trainingStatsResponse.data?.trainingStats || trainingStatsResponse.trainingStats || [];
      const statsMap = {};
      statsData.forEach(ts => {
        statsMap[ts._id] = ts.stats;
      });
      setTrainingStats(statsMap);
    } catch (err) {
      console.error('Error fetching report data:', err);
      setError(errorMessage(err, 'training:trainingReports.failedToLoadReportData'));
    } finally {
      setIsLoading(false);
    }
  };

  const fetchViewableUsers = async () => {
    try {
      const response = await api.training.reports.getViewableUsers();
      const data = response.data || response;
      setViewableUsers(data.users || []);
      setIsAdminView(data.isAdmin || false);
      // Reset the "all loaded" flag when users list changes
      allUsersLoadedRef.current = false;
    } catch (err) {
      console.error('Error fetching viewable users:', err);
      setViewableUsers([]);
    }
  };

  // Fetch server-calculated team summary (accurate stats for ALL viewable users)
  const fetchTeamSummary = async () => {
    setTeamSummaryLoading(true);
    try {
      const response = await api.training.reports.getTeamSummary();
      const data = response.data || response;
      setServerTeamSummary(data.teamSummary || null);
    } catch (err) {
      console.error('Error fetching team summary:', err);
      setServerTeamSummary(null);
    } finally {
      setTeamSummaryLoading(false);
    }
  };

  const fetchUserHistory = async (userId) => {
    if (userHistoryCache[userId]) return;
    
    setLoadingUsers(prev => ({ ...prev, [userId]: true }));
    try {
      const response = await api.training.reports.getUserHistory(userId);
      const data = response.data || response;
      setUserHistoryCache(prev => ({ ...prev, [userId]: data }));
    } catch (err) {
      console.error('Error fetching user history:', err);
    } finally {
      setLoadingUsers(prev => ({ ...prev, [userId]: false }));
    }
  };

  const toggleUserExpanded = useCallback((userId) => {
    setExpandedUsers(prev => {
      const isExpanding = !prev[userId];
      if (isExpanding && !userHistoryCache[userId]) {
        fetchUserHistory(userId);
      }
      return { ...prev, [userId]: isExpanding };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userHistoryCache]);

  const exportUserHistory = useCallback((userId) => {
    const userHistory = userHistoryCache[userId];
    if (!userHistory) return;

    const { user: userData, summary, trainingHistory } = userHistory;
    
    downloadCsv(`training-history-${userData.name.replace(/\s+/g, '-')}-${new Date().toISOString().split('T')[0]}.csv`, [
      ['Training History Report'],
      ['User', userData.name],
      ['Email', userData.email],
      ['Role', userData.role || 'N/A'],
      ['Generated', getCurrentESTTime()],
      [],
      ['Summary Statistics'],
      ['Total Trainings Assigned', summary.totalTrainingsAssigned],
      ['Completed', summary.totalCompleted],
      ['In Progress', summary.totalInProgress],
      ['Overdue', summary.totalOverdue],
      ['Completion Rate', `${summary.overallCompletionRate}%`],
      [],
      ['Training Details'],
      ['Training', 'Category', 'Status', 'Assigned Date', 'Due Date', 'Completed Date', 'Recurring', 'Score', 'Passed'],
      ...trainingHistory.map(item => [
        item.training?.title || 'Unknown',
        item.training?.category || 'N/A',
        item.assignment?.status || 'N/A',
        formatDate(item.assignment?.assignedAt),
        formatDate(item.assignment?.dueDate),
        formatDate(item.assignment?.completedAt),
        item.isRecurring ? 'Yes' : 'No',
        item.latestAttempt ? `${item.latestAttempt.percentage}%` : 'N/A',
        item.latestAttempt?.passed ? 'Yes' : 'No'
      ])
    ]);
  }, [userHistoryCache]);

  const calculateCompletionRate = (training) => {
    // Prefer real-time stats from server, fall back to denormalized
    const stats = trainingStats[training._id] || training.stats || {};
    if (!stats.totalAssigned || stats.totalAssigned === 0) return 0;
    return Math.round((stats.totalCompleted / stats.totalAssigned) * 100);
  };

  // Extract unique roles from viewable users for the filter dropdown
  const availableRoles = useMemo(() => {
    const roles = new Map();
    viewableUsers.forEach(u => {
      if (u.dynamicRole?._id && u.dynamicRole?.name) {
        roles.set(u.dynamicRole._id, u.dynamicRole.name);
      }
    });
    return Array.from(roles.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [viewableUsers]);

  // Get trainings that have at least one assignment (for training filter dropdown)
  const availableTrainingsForFilter = useMemo(() => {
    // Filter to trainings that have assignments (totalAssigned > 0)
    return trainings
      .filter(t => {
        const stats = trainingStats[t._id] || t.stats || {};
        return stats.totalAssigned > 0;
      })
      .map(t => ({ id: t._id, title: t.title }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [trainings, trainingStats]);

  // Filter trainings for overview tab
  const filteredTrainings = useMemo(() => {
    return trainings.filter(training => {
      const matchesSearch = training.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            training.description?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = categoryFilter === 'all' || training.category === categoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [trainings, searchQuery, categoryFilter]);

  // Filter users for team compliance tab
  const filteredUsers = useMemo(() => {
    return viewableUsers.filter(u => {
      // Search filter
      const matchesSearch = !searchQuery || 
        u.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.dynamicRole?.name?.toLowerCase().includes(searchQuery.toLowerCase());
      
      // Role filter
      const matchesRole = roleFilter === 'all' || u.dynamicRole?._id === roleFilter;
      
      // Training filter (check if user is assigned to selected training)
      let matchesTraining = true;
      if (trainingFilter !== 'all' && usersAssignedToTraining !== null) {
        matchesTraining = usersAssignedToTraining.has(u._id);
      }
      
      // Compliance filter (only works if user history is loaded)
      let matchesCompliance = true;
      if (complianceFilter !== 'all') {
        const userHistory = userHistoryCache[u._id];
        const complianceStatus = getUserComplianceStatus(userHistory);
        matchesCompliance = complianceStatus === complianceFilter;
      }
      
      return matchesSearch && matchesRole && matchesTraining && matchesCompliance;
    });
  }, [viewableUsers, searchQuery, roleFilter, trainingFilter, usersAssignedToTraining, complianceFilter, userHistoryCache]);

  // Check if any filters are applied
  const hasFiltersApplied = roleFilter !== 'all' || trainingFilter !== 'all' || complianceFilter !== 'all' || searchQuery;

  // Calculate filtered team summary based on filteredUsers (when filters are applied)
  const filteredTeamSummary = useMemo(() => {
    if (!hasFiltersApplied) return null;
    
    // Get histories for filtered users only
    const filteredUserIds = new Set(filteredUsers.map(u => u._id));
    const filteredHistories = Object.entries(userHistoryCache)
      .filter(([userId]) => filteredUserIds.has(userId))
      .map(([, history]) => history);
    
    if (filteredHistories.length === 0) {
      return {
        totalAssignments: 0,
        totalCompleted: 0,
        totalInProgress: 0,
        totalOverdue: 0,
        completionRate: 0,
        totalUsers: filteredUsers.length,
        usersLoaded: 0
      };
    }
    
    const totals = filteredHistories.reduce((acc, uh) => ({
      totalAssignments: acc.totalAssignments + (uh.summary?.totalTrainingsAssigned || 0),
      totalCompleted: acc.totalCompleted + (uh.summary?.totalCompleted || 0),
      totalOverdue: acc.totalOverdue + (uh.summary?.totalOverdue || 0),
      totalInProgress: acc.totalInProgress + (uh.summary?.totalInProgress || 0)
    }), { totalAssignments: 0, totalCompleted: 0, totalOverdue: 0, totalInProgress: 0 });
    
    return {
      ...totals,
      completionRate: totals.totalAssignments > 0 
        ? Math.round((totals.totalCompleted / totals.totalAssignments) * 100) 
        : 0,
      totalUsers: filteredUsers.length,
      usersLoaded: filteredHistories.length
    };
  }, [hasFiltersApplied, filteredUsers, userHistoryCache]);

  // Determine which summary to display
  const displayTeamSummary = hasFiltersApplied ? filteredTeamSummary : serverTeamSummary;

  if (isLoading) {
    if (embedded) return <LoadingContainer>{t('trainingReports.loadingReports')}</LoadingContainer>;
    return (
      <PageContainer>
        <Content>
          <LoadingContainer>{t('trainingReports.loadingReports')}</LoadingContainer>
        </Content>
      </PageContainer>
    );
  }

  const stats = overviewData?.overview || {
    totalTrainings: trainings.length,
    totalAssignments: 0,
    completedAssignments: 0,
    overdueAssignments: 0
  };

  const completionRate = stats.totalAssignments > 0 
    ? Math.round((stats.completedAssignments / stats.totalAssignments) * 100) 
    : 0;

  const dashboardContent = (
    <DashboardContainer>
      {!embedded && <PageTitle>{t('trainingReports.trainingReports')}</PageTitle>}

      {error && <ErrorMessage>{error}</ErrorMessage>}
      {success && <SuccessMessage>{success}</SuccessMessage>}

          {/* Overview Stats - Organization-wide */}
          <StatsContainer>
            <StatCardComponent
              title={t('trainingReports.totalTrainings')}
              value={stats.totalTrainings || trainings.length}
              variant="info"
            />
            <StatCardComponent
              title={t('trainingReports.totalAssignments')}
              value={stats.totalAssignments || 0}
              variant="warning"
            />
            <StatCardComponent
              title={t('trainingReports.completionRate')}
              value={`${completionRate}%`}
              variant="success"
            />
            <StatCardComponent
              title={t('trainingReports.overdue')}
              value={stats.overdueAssignments || 0}
              variant="error"
            />
          </StatsContainer>
          <MetaText style={{ textAlign: 'right', marginTop: '-12px', marginBottom: '16px' }}>
            {t('trainingReports.organizationWideStatistics')}
          </MetaText>

          {/* Tabs */}
          <TabContainer style={{ marginBottom: 0 }}>
            <TabList>
              <Tab
                $active={activeTab === 'overview'}
                onClick={() => setActiveTab('overview')}
              >
                {t('trainingReports.trainingOverview')}
              </Tab>
              <Tab
                $active={activeTab === 'teamCompliance'}
                onClick={() => setActiveTab('teamCompliance')}
              >
                {t('trainingReports.teamCompliance')}
              </Tab>
            </TabList>
          </TabContainer>

          <TabContent>
          {/* Filters - Collapsible */}
          <CollapsibleFilterBar
            title={t('trainingReports.filters')}
            activeFilterCount={
              activeTab === 'overview'
                ? (searchQuery ? 1 : 0) + (categoryFilter !== 'all' ? 1 : 0)
                : (searchQuery ? 1 : 0) + (roleFilter !== 'all' ? 1 : 0) + (trainingFilter !== 'all' ? 1 : 0) + (complianceFilter !== 'all' ? 1 : 0)
            }
          >
            <FilterBar>
              <SearchInput>
                <StyledInput
                  aria-label={activeTab === 'teamCompliance' ? t('trainingReports.searchTeamMembers') : t('trainingReports.searchTrainings')}
                  placeholder={activeTab === 'teamCompliance' ? t('trainingReports.searchTeamMembers') : t('trainingReports.searchTrainings')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </SearchInput>
              {activeTab === 'overview' && (
                <FilterGroup>
                  <FilterLabel>{t('trainingReports.category')}</FilterLabel>
                  <FilterSelect
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    <option value="all">{t('trainingReports.allCategories')}</option>
                    <option value="safety">{t('trainingReports.safety')}</option>
                    <option value="quality">{t('trainingReports.quality')}</option>
                    <option value="operations">{t('trainingReports.operations')}</option>
                    <option value="equipment">{t('trainingReports.equipment')}</option>
                    <option value="compliance">{t('trainingReports.compliance')}</option>
                    <option value="onboarding">{t('trainingReports.onboarding')}</option>
                    <option value="other">{t('trainingReports.other')}</option>
                  </FilterSelect>
                </FilterGroup>
              )}
              {activeTab === 'teamCompliance' && (
                <>
                  <FilterGroup>
                    <FilterLabel>{t('trainingReports.role')}</FilterLabel>
                    <FilterSelect
                      value={roleFilter}
                      onChange={(e) => setRoleFilter(e.target.value)}
                    >
                      <option value="all">{t('trainingReports.allRoles')}</option>
                      {availableRoles.map(role => (
                        <option key={role.id} value={role.id}>{role.name}</option>
                      ))}
                    </FilterSelect>
                  </FilterGroup>
                  <FilterGroup>
                    <FilterLabel>{t('trainingReports.training')}</FilterLabel>
                    <FilterSelect
                      value={trainingFilter}
                      onChange={(e) => setTrainingFilter(e.target.value)}
                      disabled={trainingFilterLoading}
                    >
                      <option value="all">{t('trainingReports.allTrainings')}</option>
                      {availableTrainingsForFilter.map(training => (
                        <option key={training.id} value={training.id}>{training.title}</option>
                      ))}
                    </FilterSelect>
                  </FilterGroup>
                  <FilterGroup>
                    <FilterLabel>{t('trainingReports.compliance')}</FilterLabel>
                    <FilterSelect
                      value={complianceFilter}
                      onChange={(e) => setComplianceFilter(e.target.value)}
                    >
                      <option value="all">{t('trainingReports.allStatus')}</option>
                      <option value="compliant">{t('trainingReports.compliant80')}</option>
                      <option value="needs_attention">{t('trainingReports.needsAttention')}</option>
                      <option value="overdue">{t('trainingReports.hasOverdue')}</option>
                      <option value="no_data">{t('trainingReports.noTrainings')}</option>
                    </FilterSelect>
                  </FilterGroup>
                </>
              )}
            </FilterBar>
          </CollapsibleFilterBar>

          {/* Training Overview Tab */}
          {activeTab === 'overview' && (
            <Card>
              <CardHeader>
                <CardTitle>{t('trainingReports.trainingCompletionRates')}</CardTitle>
              </CardHeader>
              <CardContent>
                {filteredTrainings.length === 0 ? (
                  <EmptyState
                    title={t('trainingReports.noTrainingsFound')}
                    message={t('trainingReports.noTrainingsMatchYourSearch')}
                  />
                ) : (
                  <Table>
                    <thead>
                      <tr>
                        <TableHeader>{t('trainingReports.training')}</TableHeader>
                        <TableHeader>{t('trainingReports.category')}</TableHeader>
                        <TableHeader>{t('trainingReports.assigned')}</TableHeader>
                        <TableHeader>{t('trainingReports.completed')}</TableHeader>
                        <TableHeader>{t('trainingReports.completionRate')}</TableHeader>
                        <TableHeader>{t('trainingReports.avgScore')}</TableHeader>
                        <TableHeader>{t('trainingReports.passRate')}</TableHeader>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTrainings.map(training => {
                        const rate = calculateCompletionRate(training);
                        // Prefer real-time stats from server
                        const stats = trainingStats[training._id] || training.stats || {};
                        return (
                          <tr key={training._id}>
                            <TableCell>
                              <UserInfo>
                                <UserName>{training.title}</UserName>
                                <UserRole>{training.type}</UserRole>
                              </UserInfo>
                            </TableCell>
                            <TableCell>
                              <Badge $variant="neutral">
                                {training.category}
                              </Badge>
                            </TableCell>
                            <TableCell>{stats.totalAssigned || 0}</TableCell>
                            <TableCell>{stats.totalCompleted || 0}</TableCell>
                            <TableCell>
                              <ProgressWrapper>
                                <ProgressBarContainer style={{ flex: 1 }}>
                                  <ProgressBarFill $percentage={rate} $variant={getProgressVariant(rate)} />
                                </ProgressBarContainer>
                                <ProgressText>{rate}%</ProgressText>
                              </ProgressWrapper>
                            </TableCell>
                            <TableCell>
                              {stats.avgScore ? `${stats.avgScore}%` : '-'}
                            </TableCell>
                            <TableCell>
                              {stats.passRate != null ? `${stats.passRate}%` : '-'}
                            </TableCell>
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}

          {/* Team Compliance Tab */}
          {activeTab === 'teamCompliance' && (
            <>
              {/* Team Summary - shows filtered stats when filters applied, otherwise server stats */}
              {displayTeamSummary && (displayTeamSummary.totalUsers > 0 || displayTeamSummary.totalAssignments > 0) && (
                <>
                  <SummaryGrid>
                    <SummaryCard $color="info">
                      <SummaryValue>{displayTeamSummary.totalAssignments}</SummaryValue>
                      <SummaryLabel>{t('trainingReports.teamAssignments')}</SummaryLabel>
                    </SummaryCard>
                    <SummaryCard $color="success">
                      <SummaryValue>{displayTeamSummary.totalCompleted}</SummaryValue>
                      <SummaryLabel>{t('trainingReports.completed')}</SummaryLabel>
                    </SummaryCard>
                    <SummaryCard $color="warning">
                      <SummaryValue>{displayTeamSummary.totalInProgress}</SummaryValue>
                      <SummaryLabel>{t('trainingReports.inProgress')}</SummaryLabel>
                    </SummaryCard>
                    <SummaryCard $color="error">
                      <SummaryValue>{displayTeamSummary.totalOverdue}</SummaryValue>
                      <SummaryLabel>{t('trainingReports.overdue')}</SummaryLabel>
                    </SummaryCard>
                    <SummaryCard $color="success">
                      <SummaryValue>{displayTeamSummary.completionRate}%</SummaryValue>
                      <SummaryLabel>{t('trainingReports.teamCompliance')}</SummaryLabel>
                    </SummaryCard>
                  </SummaryGrid>
                  {/* Additional compliance metrics */}
                  <InfoBox $variant="info" style={{ marginBottom: '16px' }}>
                    <span>
                      {hasFiltersApplied ? (
                        // Show filtered stats info
                        displayTeamSummary.usersLoaded < filteredUsers.length
                          ? t('trainingReports.showingStatsForOfFiltered', { usersLoaded: displayTeamSummary.usersLoaded, count: filteredUsers.length })
                          : t('trainingReports.filteredView', { count: filteredUsers.length })
                      ) : (
                        // Show full team overview
                        <>{t('trainingReports.teamOverviewCompliantNeedAttention', { usersCompliant: serverTeamSummary?.usersCompliant || 0, usersNeedingAttention: serverTeamSummary?.usersNeedingAttention || 0, usersWithOverdue: serverTeamSummary?.usersWithOverdue || 0, totalUsers: serverTeamSummary?.totalUsers || 0 })}</>
                      )}
                    </span>
                  </InfoBox>
                </>
              )}
              {teamSummaryLoading && !hasFiltersApplied && (
                <LoadingContainer style={{ marginBottom: '16px' }}>{t('trainingReports.loadingTeamSummary')}</LoadingContainer>
              )}
              
              {/* Bulk loading progress banner */}
              {isBulkLoadingUsers && (
                <InfoBox $variant="info" style={{ marginBottom: '16px' }}>
                  <span>
                    {t('trainingReports.loadingUserDataForCompliance', { loaded: bulkLoadProgress.loaded, total: bulkLoadProgress.total })}
                  </span>
                </InfoBox>
              )}

              <Card>
                <CardHeader>
                  <CardTitle>
                    {isAdminView ? t('trainingReports.allUsers') : t('trainingReports.directReports')}
                    {isAdminView && <AdminBadge $variant="info">{t('trainingReports.adminView')}</AdminBadge>}
                  </CardTitle>
                  <SecondaryText style={{ fontSize: '14px' }}>
                    {t('trainingReports.userCount', { count: filteredUsers.length })}
                    {(roleFilter !== 'all' || trainingFilter !== 'all' || complianceFilter !== 'all') && t('trainingReports.filteredFrom', { count: viewableUsers.length })}
                    {trainingFilterLoading && t('trainingReports.loading')}
                  </SecondaryText>
                </CardHeader>
                <CardContent>
                  {filteredUsers.length === 0 ? (
                    <NoDataMessage>
                      <p>{viewableUsers.length === 0 
                        ? t('trainingReports.noDirectReportsFoundYou')
                        : isBulkLoadingUsers 
                          ? t('trainingReports.loadingUserData')
                          : t('trainingReports.noUsersMatchYourFilter')
                      }</p>
                      {(roleFilter !== 'all' || trainingFilter !== 'all' || complianceFilter !== 'all') && !isBulkLoadingUsers && (
                        <Button 
                          $variant="secondary" 
                          onClick={() => { setRoleFilter('all'); setTrainingFilter('all'); setComplianceFilter('all'); }}
                          style={{ marginTop: '12px' }}
                        >
                          {t('trainingReports.clearFilters')}
                        </Button>
                      )}
                    </NoDataMessage>
                  ) : (
                    <ScrollableUserList>
                      {filteredUsers.map(u => {
                        const isExpanded = expandedUsers[u._id];
                        const userHistory = userHistoryCache[u._id];
                        const isLoadingUser = loadingUsers[u._id];

                        return (
                          <TeamMemberRow key={u._id}>
                          <TeamMemberHeader {...pressable(() => toggleUserExpanded(u._id))}>
                            <TeamMemberInfo>
                              <UserAvatar>
                                {u.name?.charAt(0)?.toUpperCase() || 'U'}
                              </UserAvatar>
                              <TeamMemberDetails>
                                <TeamMemberName>{u.name}</TeamMemberName>
                                <TeamMemberRole>
                                  {u.dynamicRole?.name || t('trainingReports.noRole')} • {u.email}
                                </TeamMemberRole>
                              </TeamMemberDetails>
                            </TeamMemberInfo>

                            {/* Quick stats (only show if we have data) */}
                            {userHistory && (
                              <TeamMemberStats>
                                <StatItem>
                                  <StatItemValue>{userHistory.summary.totalTrainingsAssigned}</StatItemValue>
                                  <StatItemLabel>{t('trainingReports.assigned')}</StatItemLabel>
                                </StatItem>
                                <StatItem>
                                  <StatItemValue $variant="success">{userHistory.summary.totalCompleted}</StatItemValue>
                                  <StatItemLabel>{t('trainingReports.completed')}</StatItemLabel>
                                </StatItem>
                                <StatItem>
                                  <StatItemValue $variant="error">{userHistory.summary.totalOverdue}</StatItemValue>
                                  <StatItemLabel>{t('trainingReports.overdue')}</StatItemLabel>
                                </StatItem>
                                <StatItem>
                                  <StatItemValue $variant={userHistory.summary.overallCompletionRate >= 80 ? 'success' : 'warning'}>
                                    {userHistory.summary.overallCompletionRate}%
                                  </StatItemValue>
                                  <StatItemLabel>{t('trainingReports.rate')}</StatItemLabel>
                                </StatItem>
                              </TeamMemberStats>
                            )}

                            <ExpandIcon $expanded={isExpanded}>
                                {isExpanded ? '−' : '+'}
                              </ExpandIcon>
                          </TeamMemberHeader>

                          {/* Expanded Details */}
                          {isExpanded && (
                            <TeamMemberExpanded>
                              {isLoadingUser ? (
                                <LoadingContainer>{t('trainingReports.loadingTrainingHistory')}</LoadingContainer>
                              ) : userHistory ? (
                                <>
                                  {/* Summary Stats */}
                                  <ExpandedSection>
                                    <ExpandedSectionTitle>
                                      {t('trainingReports.complianceSummary')}
                                      <Button
                                        $variant="secondary"
                                        onClick={(e) => { e.stopPropagation(); exportUserHistory(u._id); }}
                                        style={{ marginLeft: 'auto', padding: '4px 12px', fontSize: '12px' }}
                                      >
                                        {t('trainingReports.exportCsv')}
                                      </Button>
                                    </ExpandedSectionTitle>
                                    <SummaryGrid>
                                      <SummaryCard $color="info">
                                        <SummaryValue>{userHistory.summary.totalTrainingsAssigned}</SummaryValue>
                                        <SummaryLabel>{t('trainingReports.assigned')}</SummaryLabel>
                                      </SummaryCard>
                                      <SummaryCard $color="success">
                                        <SummaryValue>{userHistory.summary.totalCompleted}</SummaryValue>
                                        <SummaryLabel>{t('trainingReports.completed')}</SummaryLabel>
                                      </SummaryCard>
                                      <SummaryCard $color="warning">
                                        <SummaryValue>{userHistory.summary.totalInProgress}</SummaryValue>
                                        <SummaryLabel>{t('trainingReports.inProgress')}</SummaryLabel>
                                      </SummaryCard>
                                      <SummaryCard $color="error">
                                        <SummaryValue>{userHistory.summary.totalOverdue}</SummaryValue>
                                        <SummaryLabel>{t('trainingReports.overdue')}</SummaryLabel>
                                      </SummaryCard>
                                      <SummaryCard $color="success">
                                        <SummaryValue>{userHistory.summary.overallCompletionRate}%</SummaryValue>
                                        <SummaryLabel>{t('trainingReports.completionRate')}</SummaryLabel>
                                      </SummaryCard>
                                    </SummaryGrid>
                                  </ExpandedSection>

                                  {/* Quiz Performance */}
                                  {userHistory.summary.totalQuizAttempts > 0 && (
                                    <ExpandedSection>
                                      <ExpandedSectionTitle>{t('trainingReports.quizPerformance')}</ExpandedSectionTitle>
                                      <SummaryGrid>
                                        <SummaryCard $color="info">
                                          <SummaryValue>{userHistory.summary.totalQuizAttempts}</SummaryValue>
                                          <SummaryLabel>{t('trainingReports.attempts')}</SummaryLabel>
                                        </SummaryCard>
                                        <SummaryCard $color="success">
                                          <SummaryValue>{userHistory.summary.overallPassRate}%</SummaryValue>
                                          <SummaryLabel>{t('trainingReports.passRate')}</SummaryLabel>
                                        </SummaryCard>
                                        <SummaryCard $color="info">
                                          <SummaryValue>{userHistory.summary.averageScore}%</SummaryValue>
                                          <SummaryLabel>{t('trainingReports.avgScore2')}</SummaryLabel>
                                        </SummaryCard>
                                      </SummaryGrid>
                                    </ExpandedSection>
                                  )}

                                  {/* Training List */}
                                  <ExpandedSection>
                                    <ExpandedSectionTitle>
                                      {t('trainingReports.trainingHistory', { count: userHistory.trainingHistory.length })}
                                      {canWaive && (() => {
                                        const waivableItems = userHistory.trainingHistory.filter(
                                          item => item.assignment?._id && !['completed', 'waived'].includes(item.assignment?.status)
                                        );
                                        const waivableIds = waivableItems.map(item => item.assignment._id);
                                        const allSelected = waivableIds.length > 0 && waivableIds.every(id => selectedAssignments.includes(id));
                                        return waivableIds.length > 0 ? (
                                          <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <label style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                                              <input
                                                type="checkbox"
                                                checked={allSelected}
                                                onChange={(e) => {
                                                  e.stopPropagation();
                                                  if (allSelected) {
                                                    setSelectedAssignments(prev => prev.filter(id => !waivableIds.includes(id)));
                                                  } else {
                                                    setSelectedAssignments(prev => [...new Set([...prev, ...waivableIds])]);
                                                  }
                                                }}
                                              />
                                              {t('trainingReports.selectAll')}
                                            </label>
                                            {selectedAssignments.filter(id => waivableIds.includes(id)).length > 0 && (
                                              <DangerButton
                                                onClick={(e) => { e.stopPropagation(); openBulkWaiveModal(u._id); }}
                                                style={{ padding: '2px 8px', fontSize: '11px' }}
                                              >
                                                {t('trainingReports.cancelSelected', { count: selectedAssignments.filter(id => waivableIds.includes(id)).length })}
                                              </DangerButton>
                                            )}
                                          </span>
                                        ) : null;
                                      })()}
                                    </ExpandedSectionTitle>
                                    {userHistory.trainingHistory.length === 0 ? (
                                      <NoDataMessage style={{ padding: '16px' }}>
                                        {t('trainingReports.noTrainingsAssignedYet')}
                                      </NoDataMessage>
                                    ) : (
                                      userHistory.trainingHistory.map((item, index) => {
                                        // Get the most recent completed attempt for this training
                                        // Sort attempts by date descending to ensure we get the latest
                                        const sortedAttempts = [...(item.attempts || [])].sort((a, b) => 
                                          new Date(b.date) - new Date(a.date)
                                        );
                                        const latestAttempt = sortedAttempts.find(a =>
                                          ['completed', 'pending_review', 'timed_out', 'abandoned'].includes(a.status)
                                        );
                                        // Use first sorted attempt as fallback
                                        const attemptForDetails = latestAttempt || (sortedAttempts.length > 0 ? sortedAttempts[0] : null);
                                        
                                        const isWaivable = canWaive && item.assignment?._id && !['completed', 'waived'].includes(item.assignment?.status);

                                        return (
                                          <TrainingItem key={item.assignment?._id || index}>
                                            {isWaivable && (
                                              <input
                                                type="checkbox"
                                                checked={selectedAssignments.includes(item.assignment._id)}
                                                onChange={(e) => { e.stopPropagation(); toggleAssignmentSelection(item.assignment._id); }}
                                                style={{ flexShrink: 0 }}
                                              />
                                            )}
                                            <TrainingItemInfo>
                                              <TrainingItemTitle>
                                                {item.training?.title || t('trainingReports.unknownTraining')}
                                                {item.isRecurring && (
                                                  <Badge $variant="info">
                                                    {item.frequencyLabel || t('trainingReports.recurring')}
                                                  </Badge>
                                                )}
                                              </TrainingItemTitle>
                                              <TrainingItemMeta>
                                                {t('trainingReports.itemMeta', { category: item.training?.category || t('trainingReports.na'), date: formatDate(item.assignment?.dueDate) })}
                                                {item.isRecurring && ` • ${t('trainingReports.cycle', { cycle: item.currentCycle })}`}
                                                {item.attempts?.length > 0 && ` • ${t('trainingReports.attemptCount', { count: item.attempts.length })}`}
                                              </TrainingItemMeta>
                                            </TrainingItemInfo>
                                            <TrainingItemActions>
                                              <Badge $variant={getStatusBadgeVariant(item.assignment?.status)}>
                                                {item.assignment ? getStatusText(item.assignment) : t('trainingReports.na')}
                                              </Badge>
                                              {item.latestAttempt?.percentage != null && (
                                                <Badge $variant={item.latestAttempt?.passed ? 'success' : 'error'}>
                                                  {item.latestAttempt.percentage}%
                                                </Badge>
                                              )}
                                              {/* View Details button - only show if there are quiz attempts */}
                                              {attemptForDetails && (
                                                <Button
                                                  $variant="secondary"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    const attemptId = attemptForDetails._id || attemptForDetails.attemptId;
                                                    if (attemptId) {
                                                      openAttemptDetailsModal(u._id, attemptId, item.assignment?._id);
                                                    }
                                                  }}
                                                  style={{ padding: '4px 8px', fontSize: '12px' }}
                                                  title={t('trainingReports.viewQuizAttemptDetails')}
                                                >
                                                  {t('trainingReports.details')}
                                                </Button>
                                              )}
                                              {/* Waive button - only for non-completed/non-waived, with permission */}
                                              {canWaive && item.assignment?._id && !['completed', 'waived'].includes(item.assignment?.status) && (
                                                <DangerButton
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    openWaiveModal(
                                                      item.assignment._id,
                                                      item.training?.title || 'Unknown',
                                                      u._id
                                                    );
                                                  }}
                                                  style={{ padding: '4px 8px', fontSize: '12px' }}
                                                  title={t('trainingReports.cancelThisTrainingAssignment')}
                                                >
                                                  {t('trainingReports.cancel')}
                                                </DangerButton>
                                              )}
                                            </TrainingItemActions>
                                          </TrainingItem>
                                        );
                                      })
                                    )}
                                  </ExpandedSection>
                                </>
                              ) : (
                                <NoDataMessage>
                                  {t('trainingReports.failedToLoadTrainingHistory')}
                                </NoDataMessage>
                              )}
                            </TeamMemberExpanded>
                          )}
                        </TeamMemberRow>
                      );
                      })}
                    </ScrollableUserList>
                  )}
                </CardContent>
              </Card>
            </>
          )}
          </TabContent>
    </DashboardContainer>
  );

  const modals = (
    <>
      {/* Quiz Attempt Details Modal */}
      <QuizAttemptDetailsModal
        isOpen={attemptDetailsModal.isOpen}
        onClose={closeAttemptDetailsModal}
        userId={attemptDetailsModal.userId}
        attemptId={attemptDetailsModal.attemptId}
        assignmentId={attemptDetailsModal.assignmentId}
        onReviewComplete={handleReviewComplete}
      />

      {/* Bulk Waive Modal */}
      {bulkWaiveModal.isOpen && (
        <ModalBackground onClick={closeBulkWaiveModal}>
          <ModalContent onClick={(e) => e.stopPropagation()} style={{ maxWidth: '450px' }}>
            <ModalHeader>
              <ModalTitle>{t('trainingReports.bulkCancelAssignments')}</ModalTitle>
              <CloseButton onClick={closeBulkWaiveModal}><X size={18} /></CloseButton>
            </ModalHeader>
            <FormGroup style={{ padding: '0 16px 16px' }}>
              <p style={{ margin: '0 0 12px', fontSize: '14px' }}>
                {t('trainingReports.bulkCancelConfirm', { count: selectedAssignments.length })}
              </p>
              <ModalInputLabel>{t('trainingReports.reasonAppliesToAll')}</ModalInputLabel>
              <TextArea
                rows={3}
                value={bulkWaiveReason}
                onChange={(e) => setBulkWaiveReason(e.target.value)}
                placeholder={t('trainingReports.eGRoleRestructuringTraining')}
              />
              <ModalFormActions>
                <Button $variant="secondary" onClick={closeBulkWaiveModal}>{t('trainingReports.goBack')}</Button>
                <DangerButton
                  onClick={handleBulkWaive}
                  disabled={isBulkWaiving || bulkWaiveReason.trim().length < 3}
                >
                  {isBulkWaiving ? t('trainingReports.cancelling') : t('trainingReports.cancelCount', { count: selectedAssignments.length })}
                </DangerButton>
              </ModalFormActions>
            </FormGroup>
          </ModalContent>
        </ModalBackground>
      )}

      {/* Waive Assignment Modal */}
      {waiveModal.isOpen && (
        <ModalBackground onClick={closeWaiveModal}>
          <ModalContent onClick={(e) => e.stopPropagation()} style={{ maxWidth: '450px' }}>
            <ModalHeader>
              <ModalTitle>{t('trainingReports.cancelTrainingAssignment')}</ModalTitle>
              <CloseButton onClick={closeWaiveModal}><X size={18} /></CloseButton>
            </ModalHeader>
            <FormGroup style={{ padding: '0 16px 16px' }}>
              <p style={{ margin: '0 0 12px', fontSize: '14px' }}>
                {t('trainingReports.cancel')} <strong>{waiveModal.assignment?.title}</strong>{t('trainingReports.thisWillWaiveTheAssignment')}
              </p>
              <ModalInputLabel>{t('trainingReports.reason')}</ModalInputLabel>
              <TextArea
                rows={3}
                value={waiveReason}
                onChange={(e) => setWaiveReason(e.target.value)}
                placeholder={t('trainingReports.eGEmployeeAlreadyTrained')}
              />
              <ModalFormActions>
                <Button $variant="secondary" onClick={closeWaiveModal}>{t('trainingReports.goBack')}</Button>
                <DangerButton
                  onClick={handleWaive}
                  disabled={isWaiving || waiveReason.trim().length < 3}
                >
                  {isWaiving ? t('trainingReports.cancelling') : t('trainingReports.cancelAssignment')}
                </DangerButton>
              </ModalFormActions>
            </FormGroup>
          </ModalContent>
        </ModalBackground>
      )}
    </>
  );

  if (embedded) {
    return (
      <>
        {dashboardContent}
        {modals}
      </>
    );
  }

  return (
    <PageContainer>
      <Content>
        {dashboardContent}
      </Content>
      {modals}
    </PageContainer>
  );
}

TrainingReports.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.array
  }),
  embedded: PropTypes.bool
};

export default TrainingReports;
