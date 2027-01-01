// client/src/components/app/PLCMonitoring/components/LineSignalsSection.js
// Section component for displaying PLC signals within LineDetailsModal

import React, { useState, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { 
  Radio, 
  RefreshCw, 
  ChevronDown, 
  ChevronRight,
  Activity,
  Clock,
  CheckCircle,
  XCircle,
  BarChart2
} from 'lucide-react';

import { usePLCSignals } from '../../../../hooks/usePLCSignals';
import { hasPermission } from '../../../../utils/permissions';
import { usePlantTerms } from '../../../../hooks';
import { mixins } from '../../../../styles/app/theme';

import {
  LoadingSpinner,
  ErrorMessage,
  EmptyState,
  Badge
} from '../../common';

import SignalHistoryModal from './SignalHistoryModal';

// ==================== STYLED COMPONENTS ====================

const SectionContainer = styled.div`
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

const SectionHeader = styled.div`
  ${mixins.flexBetween};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const SectionTitle = styled.h3`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
  margin: 0;
`;

const HeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const RefreshButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[1]};
  border: none;
  background: none;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: all ${({ theme }) => theme.transitions.fast};

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
    background: ${({ theme }) => theme.colors.neutral.background.main};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  svg {
    ${({ $isRefreshing }) => $isRefreshing && 'animation: spin 1s linear infinite;'}
  }

  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
`;

const LastUpdated = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const SignalSummary = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[4]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  flex-wrap: wrap;
`;

const SummaryItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};

  strong {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
`;

const GroupContainer = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  overflow: hidden;
`;

const GroupHeader = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border: none;
  cursor: pointer;
  text-align: left;
  transition: background ${({ theme }) => theme.transitions.fast};

  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.hover};
  }
`;

const GroupTitle = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const GroupBadge = styled(Badge)`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
`;

const SignalsGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: 1fr;
  }
`;

const SignalCard = styled.div`
  display: flex;
  flex-direction: column;
  padding: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme, $status }) => {
    switch ($status) {
      case 'active': return theme.colors.status.success;
      case 'inactive': return theme.colors.neutral.border.main;
      case 'disabled': return theme.colors.neutral.border.light;
      case 'no-data': return theme.colors.status.warning;
      default: return theme.colors.neutral.border.light;
    }
  }};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: all ${({ theme }) => theme.transitions.fast};

  &:hover {
    box-shadow: ${({ theme }) => theme.shadows.sm};
  }
`;

const SignalHeader = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const SignalName = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  word-break: break-word;
`;

const SignalStatus = styled.span`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  margin-top: 4px;
  background: ${({ theme, $status }) => {
    switch ($status) {
      case 'active': return theme.colors.status.success;
      case 'inactive': return theme.colors.neutral.fill.soft;
      case 'disabled': return theme.colors.neutral.border.main;
      case 'no-data': return theme.colors.status.warning;
      default: return theme.colors.neutral.border.main;
    }
  }};
`;

const SignalValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme, $status }) => {
    switch ($status) {
      case 'active': return theme.colors.status.success;
      case 'inactive': return theme.colors.neutral.text.secondary;
      case 'disabled': return theme.colors.neutral.text.hint;
      case 'no-data': return theme.colors.status.warning;
      default: return theme.colors.neutral.text.primary;
    }
  }};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const SignalMeta = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const ViewHistoryButton = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  margin-top: ${({ theme }) => theme.spacing[2]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  background: transparent;
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.fast};

  &:hover {
    background: ${({ theme }) => theme.colors.primary.main + '10'};
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

// ==================== COMPONENT ====================

function LineSignalsSection({ lineId, lineName, user }) {
  const { t } = useTranslation('plc');
  const terms = usePlantTerms();
  // State for expanded groups
  const [expandedGroups, setExpandedGroups] = useState({});
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [historyModal, setHistoryModal] = useState({ isOpen: false, signal: null });

  // Check if user can view signals
  const canViewSignals = useMemo(() => {
    return user && hasPermission(user, 'VIEW_PLC_SIGNALS');
  }, [user]);

  // Use PLC signals hook
  const {
    signals,
    signalsByGroup,
    groupNames,
    loading,
    error,
    lastUpdated,
    hasSignals,
    enabledSignals,
    activeCount,
    refresh,
    formatSignalValue,
    getSignalStatus,
    formatTimestamp
  } = usePLCSignals({ 
    lineId, 
    enabled: canViewSignals 
  });

  // Toggle group expansion
  const toggleGroup = useCallback((groupName) => {
    setExpandedGroups(prev => ({
      ...prev,
      [groupName]: !prev[groupName]
    }));
  }, []);

  // Expand all groups by default on first load
  React.useEffect(() => {
    if (groupNames.length > 0 && Object.keys(expandedGroups).length === 0) {
      const initialExpanded = {};
      groupNames.forEach(name => {
        initialExpanded[name] = true;
      });
      setExpandedGroups(initialExpanded);
    }
  }, [groupNames, expandedGroups]);

  // Handle refresh
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await refresh();
    setTimeout(() => setIsRefreshing(false), 500);
  }, [refresh]);

  // Handle view history
  const handleViewHistory = useCallback((signal) => {
    setHistoryModal({ isOpen: true, signal });
  }, []);

  // Close history modal
  const closeHistoryModal = useCallback(() => {
    setHistoryModal({ isOpen: false, signal: null });
  }, []);

  // Don't render if user doesn't have permission
  if (!canViewSignals) {
    return null;
  }

  // Loading state
  if (loading && !hasSignals) {
    return (
      <SectionContainer>
        <SectionHeader>
          <SectionTitle>
            <Radio size={18} />
            {t('lineSignalsSection.plcSignals')}
          </SectionTitle>
        </SectionHeader>
        <LoadingSpinner message={t('lineSignalsSection.loadingSignals')} />
      </SectionContainer>
    );
  }

  // Error state
  if (error && !hasSignals) {
    return (
      <SectionContainer>
        <SectionHeader>
          <SectionTitle>
            <Radio size={18} />
            {t('lineSignalsSection.plcSignals')}
          </SectionTitle>
        </SectionHeader>
        <ErrorMessage>{error}</ErrorMessage>
      </SectionContainer>
    );
  }

  // No signals configured
  if (!hasSignals) {
    return (
      <SectionContainer>
        <SectionHeader>
          <SectionTitle>
            <Radio size={18} />
            {t('lineSignalsSection.plcSignals')}
          </SectionTitle>
        </SectionHeader>
        <EmptyState
          icon={Radio}
          title={t('lineSignalsSection.noSignalsConfigured')}
          message={t('lineSignalsSection.noPlcSignalsHaveBeen', { line: terms.lower.line })}
        />
      </SectionContainer>
    );
  }

  return (
    <SectionContainer>
      <SectionHeader>
        <SectionTitle>
          <Radio size={18} />
          {t('lineSignalsSection.plcSignals2', { count: signals.length })}
        </SectionTitle>
        <HeaderActions>
          {lastUpdated && (
            <LastUpdated>
              {t('lineSignalsSection.updated', { time: formatTimestamp(lastUpdated) })}
            </LastUpdated>
          )}
          <RefreshButton 
            onClick={handleRefresh}
            disabled={isRefreshing}
            $isRefreshing={isRefreshing}
            title={t('lineSignalsSection.refreshSignals')}
          >
            <RefreshCw size={16} />
          </RefreshButton>
        </HeaderActions>
      </SectionHeader>

      {/* Summary */}
      <SignalSummary>
        <SummaryItem>
          <Activity size={14} />
          <span><strong>{activeCount}</strong> {t('lineSignalsSection.active')}</span>
        </SummaryItem>
        <SummaryItem>
          <CheckCircle size={14} />
          <span><strong>{enabledSignals.length}</strong> {t('lineSignalsSection.monitored')}</span>
        </SummaryItem>
        <SummaryItem>
          <XCircle size={14} />
          <span><strong>{signals.length - enabledSignals.length}</strong> {t('lineSignalsSection.disabled')}</span>
        </SummaryItem>
      </SignalSummary>

      {/* Signal Groups */}
      {groupNames.map(groupName => {
        const groupSignals = signalsByGroup[groupName] || [];
        const isExpanded = expandedGroups[groupName] !== false;

        return (
          <GroupContainer key={groupName}>
            <GroupHeader onClick={() => toggleGroup(groupName)}>
              <GroupTitle>
                {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                {groupName}
                <GroupBadge $variant="secondary">{groupSignals.length}</GroupBadge>
              </GroupTitle>
            </GroupHeader>
            
            {isExpanded && (
              <SignalsGrid>
                {groupSignals.map(signal => {
                  const status = getSignalStatus(signal);
                  const displayValue = formatSignalValue(signal);

                  return (
                    <SignalCard key={signal._id} $status={status}>
                      <SignalHeader>
                        <SignalName>{signal.name}</SignalName>
                        <SignalStatus $status={status} title={status} />
                      </SignalHeader>
                      
                      <SignalValue $status={status}>
                        {displayValue}
                      </SignalValue>
                      
                      <SignalMeta>
                        <Clock size={10} />
                        {signal.lastValueAt ? formatTimestamp(signal.lastValueAt) : t('lineSignalsSection.noData')}
                      </SignalMeta>

                      {signal.monitoring?.recordHistory && (
                        <ViewHistoryButton onClick={() => handleViewHistory(signal)}>
                          <BarChart2 size={12} />
                          {t('lineSignalsSection.history')}
                        </ViewHistoryButton>
                      )}
                    </SignalCard>
                  );
                })}
              </SignalsGrid>
            )}
          </GroupContainer>
        );
      })}

      {/* Signal History Modal */}
      <SignalHistoryModal
        isOpen={historyModal.isOpen}
        onClose={closeHistoryModal}
        signal={historyModal.signal}
      />
    </SectionContainer>
  );
}

LineSignalsSection.propTypes = {
  lineId: PropTypes.string.isRequired,
  lineName: PropTypes.string,
  user: PropTypes.shape({
    id: PropTypes.string,
    permissions: PropTypes.arrayOf(PropTypes.string)
  })
};

export default React.memo(LineSignalsSection);
