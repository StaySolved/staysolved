// client/src/components/app/PLCMonitoring/components/SignalManagement.js
// Signal Management - List, Create, Edit, Delete PLC Signals

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';

import { 
  Plus, 
  Edit2, 
  Trash2, 
  Radio, 
  RefreshCw,
  Server,
  Link2
} from 'lucide-react';

import { api } from '../../../../utils/apiClient';
import { usePlantTerms } from '../../../../hooks';
import { mixins } from '../../../../styles/app/theme';

import {
  Button,
  ButtonGroup,
  ErrorMessage,
  SuccessMessage,
  LoadingSpinner,
  EmptyState,
  ConfirmationModal,
  Badge,
  FilterBar,
  FilterGroup,
  FilterLabel,
  FilterSelect,
  CollapsibleFilterBar,
  Table,
  Th,
  Td,
  ResponsiveTableContainer,
  MobileCardsList,
  IconActionButton
} from '../../common';

import SignalModal from './SignalModal';
import LineAssignmentModal from './LineAssignmentModal';
import { errorMessage } from '../../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================

const HeaderRow = styled.div`
  ${mixins.flexBetween};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const SignalRow = styled.tr`
  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

const SignalName = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const NodeIdCell = styled(Td)`
  font-family: monospace;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  max-width: 250px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const GatewayBadge = styled(Badge)`
  background-color: ${({ theme }) => theme.colors.primary.main + '15'};
  color: ${({ theme }) => theme.colors.primary.text};
`;

const GroupBadge = styled(Badge)`
  background-color: ${({ theme }) => theme.colors.secondary.main + '15'};
  color: ${({ theme }) => theme.colors.secondary.main};
`;

const LineBadge = styled(Badge)`
  background-color: ${({ theme }) => theme.colors.status.info + '15'};
  color: ${({ theme }) => theme.colors.status.info};
  margin-right: ${({ theme }) => theme.spacing[1]};
`;

const StatusDot = styled.span`
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ $isEnabled, theme }) => 
    $isEnabled ? theme.colors.status.success : theme.colors.neutral.border.main};
`;

const ActionsCell = styled(Td)`
  white-space: nowrap;
`;


// Mobile Card Styles
const SignalCard = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding: ${({ theme }) => theme.spacing[4]};
  box-shadow: ${({ theme }) => theme.shadows.sm};
`;

const SignalCardHeader = styled.div`
  ${mixins.flexBetween};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const SignalCardTitle = styled.h4`
  margin: 0;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

const SignalCardDetail = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const DetailRow = styled.div`
  display: flex;
  justify-content: space-between;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const DetailLabel = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const DetailValue = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-family: ${({ $mono }) => $mono ? 'monospace' : 'inherit'};
`;

const CardActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

// ==================== COMPONENT ====================

function SignalManagement({ user, canManage, onRefresh }) {
  const { t } = useTranslation('plc');
  const terms = usePlantTerms();
  const theme = useTheme();

  // State
  const [state, setState] = useState({
    signals: [],
    gateways: [],
    groups: [],
    loading: true,
    error: '',
    success: ''
  });

  const [filters, setFilters] = useState({
    gateway: 'all',
    group: 'all'
  });

  const [modalState, setModalState] = useState({
    isOpen: false,
    editSignal: null
  });

  const [assignmentModal, setAssignmentModal] = useState({
    isOpen: false,
    signal: null
  });

  const [deleteState, setDeleteState] = useState({
    isOpen: false,
    signal: null
  });

  // Fetch data
  const fetchData = useCallback(async () => {
    setState(prev => ({ ...prev, loading: true, error: '' }));
    try {
      const [signalsRes, gatewaysRes, groupsRes] = await Promise.all([
        api.plc.signals.getAll(),
        api.plc.gateways.getForDropdown(),
        api.plc.signals.getGroups()
      ]);

      setState(prev => ({ 
        ...prev, 
        signals: signalsRes.data?.signals || [],
        gateways: gatewaysRes.data?.gateways || [],
        groups: groupsRes.data?.groups || [],
        loading: false 
      }));
    } catch (err) {
      setState(prev => ({ 
        ...prev, 
        error: errorMessage(err, 'plc:signalManagement.failedToLoadSignals'),
        loading: false 
      }));
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Filtered signals
  const filteredSignals = useMemo(() => {
    return state.signals.filter(signal => {
      if (filters.gateway !== 'all' && signal.gateway?._id !== filters.gateway) {
        return false;
      }
      if (filters.group !== 'all' && signal.group !== filters.group) {
        return false;
      }
      return true;
    });
  }, [state.signals, filters]);

  // Active filter count
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.gateway !== 'all') count++;
    if (filters.group !== 'all') count++;
    return count;
  }, [filters]);

  // Handlers
  const handleFilterChange = useCallback((e) => {
    const { name, value } = e.target;
    setFilters(prev => ({ ...prev, [name]: value }));
  }, []);

  const handleOpenModal = useCallback((signal = null) => {
    setModalState({ isOpen: true, editSignal: signal });
  }, []);

  const handleCloseModal = useCallback(() => {
    setModalState({ isOpen: false, editSignal: null });
  }, []);

  const handleModalSuccess = useCallback((message) => {
    handleCloseModal();
    setState(prev => ({ ...prev, success: message }));
    fetchData();
    onRefresh?.();
    setTimeout(() => setState(prev => ({ ...prev, success: '' })), 3000);
  }, [handleCloseModal, fetchData, onRefresh]);

  const handleOpenAssignmentModal = useCallback((signal) => {
    setAssignmentModal({ isOpen: true, signal });
  }, []);

  const handleCloseAssignmentModal = useCallback(() => {
    setAssignmentModal({ isOpen: false, signal: null });
  }, []);

  const handleAssignmentSuccess = useCallback((message) => {
    handleCloseAssignmentModal();
    setState(prev => ({ ...prev, success: message }));
    fetchData();
    setTimeout(() => setState(prev => ({ ...prev, success: '' })), 3000);
  }, [handleCloseAssignmentModal, fetchData]);

  const handleDeleteClick = useCallback((signal) => {
    setDeleteState({ isOpen: true, signal });
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    const { signal } = deleteState;
    try {
      await api.plc.signals.delete(signal._id);
      setState(prev => ({ 
        ...prev, 
        success: t('signalManagement.signalDeletedSuccessfully', { name: signal.name }) 
      }));
      fetchData();
      onRefresh?.();
      setTimeout(() => setState(prev => ({ ...prev, success: '' })), 3000);
    } catch (err) {
      setState(prev => ({ 
        ...prev, 
        error: errorMessage(err, 'plc:signalManagement.failedToDeleteSignal') 
      }));
    } finally {
      setDeleteState({ isOpen: false, signal: null });
    }
  }, [deleteState, fetchData, onRefresh, t]);

  const handleDeleteCancel = useCallback(() => {
    setDeleteState({ isOpen: false, signal: null });
  }, []);

  // Loading state
  if (state.loading) {
    return <LoadingSpinner message={t('signalManagement.loadingSignals')} />;
  }

  // Render signal row for desktop
  const renderSignalRow = (signal) => (
    <SignalRow key={signal._id}>
      <Td>
        <StatusDot $isEnabled={signal.monitoring?.isEnabled} />
        <SignalName>{signal.name}</SignalName>
      </Td>
      <NodeIdCell title={signal.nodeId}>{signal.nodeId}</NodeIdCell>
      <Td>
        <GatewayBadge>
          <Server size={12} style={{ marginRight: 4 }} />
          {signal.gateway?.name || t('signalManagement.unknown')}
        </GatewayBadge>
      </Td>
      <Td>
        {signal.group ? (
          <GroupBadge>{signal.group}</GroupBadge>
        ) : (
          <span style={{ color: theme.colors.neutral.text.disabled }}>—</span>
        )}
      </Td>
      <Td>
        {signal.lines?.length > 0 ? (
          signal.lines.slice(0, 3).map(m => (
            <LineBadge key={m._id}>{m.name}</LineBadge>
          ))
        ) : (
          <span style={{ color: theme.colors.neutral.text.disabled }}>{t('signalManagement.notAssigned')}</span>
        )}
        {signal.lines?.length > 3 && (
          <LineBadge>+{signal.lines.length - 3}</LineBadge>
        )}
      </Td>
      <Td>{signal.dataType}</Td>
      {canManage && (
        <ActionsCell>
          <IconActionButton onClick={() => handleOpenModal(signal)} title={t('signalManagement.editSignal')}>
            <Edit2 size={16} />
          </IconActionButton>
          <IconActionButton onClick={() => handleOpenAssignmentModal(signal)} title={t('signalManagement.assign', { lines: terms.lines })}>
            <Link2 size={16} />
          </IconActionButton>
          <IconActionButton $variant="danger" onClick={() => handleDeleteClick(signal)} title={t('signalManagement.deleteSignal')}>
            <Trash2 size={16} />
          </IconActionButton>
        </ActionsCell>
      )}
    </SignalRow>
  );

  // Render signal card for mobile
  const renderSignalCard = (signal) => (
    <SignalCard key={signal._id}>
      <SignalCardHeader>
        <SignalCardTitle>
          <StatusDot $isEnabled={signal.monitoring?.isEnabled} />
          {signal.name}
        </SignalCardTitle>
        {signal.group && <GroupBadge>{signal.group}</GroupBadge>}
      </SignalCardHeader>

      <SignalCardDetail>
        <DetailRow>
          <DetailLabel>{t('signalManagement.nodeId')}</DetailLabel>
          <DetailValue $mono style={{ maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {signal.nodeId}
          </DetailValue>
        </DetailRow>
        <DetailRow>
          <DetailLabel>{t('signalManagement.gateway')}</DetailLabel>
          <DetailValue>{signal.gateway?.name || t('signalManagement.unknown')}</DetailValue>
        </DetailRow>
        <DetailRow>
          <DetailLabel>{t('signalManagement.dataType')}</DetailLabel>
          <DetailValue>{signal.dataType}</DetailValue>
        </DetailRow>
        <DetailRow>
          <DetailLabel>{terms.lines}:</DetailLabel>
          <DetailValue>
            {signal.lines?.length > 0 
              ? signal.lines.map(m => m.name).join(', ')
              : t('signalManagement.notAssigned')}
          </DetailValue>
        </DetailRow>
      </SignalCardDetail>

      {canManage && (
        <CardActions>
          <Button $variant="secondary" $size="sm" style={{ flex: 1 }} onClick={() => handleOpenModal(signal)}>
            <Edit2 size={14} />
            {t('signalManagement.edit')}
          </Button>
          <Button $variant="secondary" $size="sm" style={{ flex: 1 }} onClick={() => handleOpenAssignmentModal(signal)}>
            <Link2 size={14} />
            {t('signalManagement.assign2')}
          </Button>
          <Button $variant="secondary" $size="sm" style={{ flex: 1 }} onClick={() => handleDeleteClick(signal)}>
            <Trash2 size={14} />
          </Button>
        </CardActions>
      )}
    </SignalCard>
  );

  return (
    <>
      {/* Header */}
      <HeaderRow>
        <div>
          <h2 style={{ margin: 0 }}>{t('signalManagement.plcSignals')}</h2>
          <p style={{ margin: '4px 0 0', color: theme.colors.neutral.text.secondary }}>
            {t('signalManagement.configureSignalsToMonitorFrom')}
          </p>
        </div>
        {canManage && (
          <ButtonGroup>
            <Button $variant="secondary" onClick={fetchData}>
              <RefreshCw size={16} />
              {t('signalManagement.refresh')}
            </Button>
            <Button $variant="primary" onClick={() => handleOpenModal()}>
              <Plus size={16} />
              {t('signalManagement.addSignal')}
            </Button>
          </ButtonGroup>
        )}
      </HeaderRow>

      {/* Messages */}
      {state.error && <ErrorMessage>{state.error}</ErrorMessage>}
      {state.success && <SuccessMessage>{state.success}</SuccessMessage>}

      {/* Filters */}
      <CollapsibleFilterBar title={t('signalManagement.filters')} activeFilterCount={activeFilterCount}>
        <FilterBar>
          <FilterGroup>
            <FilterLabel>{t('signalManagement.gateway2')}</FilterLabel>
            <FilterSelect name="gateway" value={filters.gateway} onChange={handleFilterChange}>
              <option value="all">{t('signalManagement.allGateways')}</option>
              {state.gateways.map(gw => (
                <option key={gw._id} value={gw._id}>{gw.name}</option>
              ))}
            </FilterSelect>
          </FilterGroup>
          <FilterGroup>
            <FilterLabel>{t('signalManagement.group')}</FilterLabel>
            <FilterSelect name="group" value={filters.group} onChange={handleFilterChange}>
              <option value="all">{t('signalManagement.allGroups')}</option>
              {state.groups.map(group => (
                <option key={group} value={group}>{group}</option>
              ))}
            </FilterSelect>
          </FilterGroup>
        </FilterBar>
      </CollapsibleFilterBar>

      {/* Signal List */}
      {filteredSignals.length > 0 ? (
        <>
          {/* Desktop Table */}
          <ResponsiveTableContainer>
            <Table>
              <thead>
                <tr>
                  <Th>{t('signalManagement.signalName')}</Th>
                  <Th>{t('signalManagement.nodeId2')}</Th>
                  <Th>{t('signalManagement.gateway2')}</Th>
                  <Th>{t('signalManagement.group')}</Th>
                  <Th>{terms.lines}</Th>
                  <Th>{t('signalManagement.type')}</Th>
                  {canManage && <Th>{t('signalManagement.actions')}</Th>}
                </tr>
              </thead>
              <tbody>
                {filteredSignals.map(renderSignalRow)}
              </tbody>
            </Table>
          </ResponsiveTableContainer>

          {/* Mobile Cards */}
          <MobileCardsList>
            {filteredSignals.map(renderSignalCard)}
          </MobileCardsList>
        </>
      ) : (
        <EmptyState
          icon={Radio}
          title={t('signalManagement.noSignalsFound')}
          message={activeFilterCount > 0 
            ? t('signalManagement.noSignalsMatchTheCurrent') 
            : canManage 
              ? t('signalManagement.addSignalsToStartMonitoring') 
              : t('signalManagement.noSignalsHaveBeenConfigured')}
        />
      )}

      {/* Signal Modal */}
      <SignalModal
        isOpen={modalState.isOpen}
        onClose={handleCloseModal}
        onSuccess={handleModalSuccess}
        signal={modalState.editSignal}
        gateways={state.gateways}
        existingGroups={state.groups}
      />

      {/* Line Assignment Modal */}
      <LineAssignmentModal
        isOpen={assignmentModal.isOpen}
        onClose={handleCloseAssignmentModal}
        onSuccess={handleAssignmentSuccess}
        signal={assignmentModal.signal}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={deleteState.isOpen}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title={t('signalManagement.deleteSignal')}
        message={t('signalManagement.areYouSureYouWant', { name: deleteState.signal?.name })}
        confirmText={t('signalManagement.delete')}
        confirmVariant="danger"
      />
    </>
  );
}

SignalManagement.propTypes = {
  user: PropTypes.object.isRequired,
  canManage: PropTypes.bool,
  onRefresh: PropTypes.func
};

export default SignalManagement;
