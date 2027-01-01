// client/src/components/app/PLCMonitoring/components/GatewayManagement.js
// Gateway Management - List, Create, Edit, Delete PLC Gateways

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';

import { 
  Plus, 
  Edit2, 
  Trash2, 
  Server, 
  Wifi, 
  WifiOff, 
  PowerOff,
  Key, 
  RefreshCw,
} from 'lucide-react';

import { api } from '../../../../utils/apiClient';
import { mixins } from '../../../../styles/app/theme';

import {
  Button,
  ButtonGroup,
  ErrorMessage,
  SuccessMessage,
  LoadingSpinner,
  EmptyState,
  Grid,
  Card,
  CardContent,
  ConfirmationModal,
  Badge,
  CopyField
} from '../../common';

import Modal from '../../common/Modal/Modal';
import { useConfirm } from '../../common/Modal/ConfirmProvider';
import GatewayModal from './GatewayModal';
import { errorMessage } from '../../../../i18n/errors';
import i18n from '../../../../i18n';

// ==================== STYLED COMPONENTS ====================

const HeaderRow = styled.div`
  ${mixins.flexBetween};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const GatewayCard = styled(Card)`
  position: relative;
  transition: all ${({ theme }) => theme.transitions.base};
  border-left: 4px solid ${({ $isConnected, theme }) => 
    $isConnected ? theme.colors.status.success : theme.colors.neutral.border.main};

  &:hover {
    box-shadow: ${({ theme }) => theme.shadows.md};
  }
`;

const GatewayHeader = styled.div`
  ${mixins.flexBetween};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const GatewayTitle = styled.h3`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const StatusBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  background-color: ${({ $isConnected, theme }) => 
    $isConnected ? theme.colors.status.success + '20' : theme.colors.neutral.background.dark};
  color: ${({ $isConnected, theme }) => 
    $isConnected ? theme.colors.status.success : theme.colors.neutral.text.secondary};
`;

const GatewayInfo = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const InfoRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const InfoLabel = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  min-width: 80px;
`;

const EndpointText = styled.code`
  font-family: monospace;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  background-color: ${({ theme }) => theme.colors.neutral.background.dark};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
`;

const GatewayActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const IconBtn = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.fast};

  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.main};
    color: ${({ theme }) => theme.colors.primary.text};
    border-color: ${({ theme }) => theme.colors.primary.main};
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const DeleteBtn = styled(IconBtn)`
  &:hover {
    background: ${({ theme }) => theme.colors.status.error + '10'};
    color: ${({ theme }) => theme.colors.status.error};
    border-color: ${({ theme }) => theme.colors.status.error};
  }
`;

const SignalCount = styled(Badge)`
  background-color: ${({ theme }) => theme.colors.primary.main};
  color: ${({ theme }) => theme.colors.primary.contrast};
`;


const TokenFields = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const TokenWarning = styled.div`
  background: ${({ theme }) => theme.colors.status.warning + '15'};
  border: 1px solid ${({ theme }) => theme.colors.status.warning};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

// ==================== COMPONENT ====================

function GatewayManagement({ user, canManage, onRefresh }) {
  const { t } = useTranslation('plc');
  const confirm = useConfirm();
  const theme = useTheme();

  // State
  const [state, setState] = useState({
    gateways: [],
    loading: true,
    error: '',
    success: ''
  });

  const [modalState, setModalState] = useState({
    isOpen: false,
    editGateway: null
  });

  const [deleteState, setDeleteState] = useState({
    isOpen: false,
    gateway: null,
    hasSignals: false
  });

  const [tokenState, setTokenState] = useState({
    isOpen: false,
    gateway: null,
    token: '',
    loading: false
  });

  // Fetch gateways
  const fetchGateways = useCallback(async () => {
    setState(prev => ({ ...prev, loading: true, error: '' }));
    try {
      const response = await api.plc.gateways.getAll();
      setState(prev => ({ 
        ...prev, 
        gateways: response.data?.gateways || [],
        loading: false 
      }));
    } catch (err) {
      setState(prev => ({ 
        ...prev, 
        error: errorMessage(err, 'plc:gatewayManagement.failedToLoadGateways'),
        loading: false 
      }));
    }
  }, []);

  useEffect(() => {
    fetchGateways();
  }, [fetchGateways]);

  // Handlers
  const handleOpenModal = useCallback((gateway = null) => {
    setModalState({ isOpen: true, editGateway: gateway });
  }, []);

  const handleCloseModal = useCallback(() => {
    setModalState({ isOpen: false, editGateway: null });
  }, []);

  const handleModalSuccess = useCallback((message) => {
    handleCloseModal();
    setState(prev => ({ ...prev, success: message }));
    fetchGateways();
    onRefresh?.();
    setTimeout(() => setState(prev => ({ ...prev, success: '' })), 3000);
  }, [handleCloseModal, fetchGateways, onRefresh]);

  const handleDeleteClick = useCallback((gateway) => {
    setDeleteState({
      isOpen: true,
      gateway,
      hasSignals: (gateway.signalCounts?.total || 0) > 0
    });
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    const { gateway, hasSignals } = deleteState;
    try {
      await api.plc.gateways.delete(gateway._id, hasSignals);
      setState(prev => ({ 
        ...prev, 
        success: t('gatewayManagement.gatewayDeletedSuccessfully', { name: gateway.name }) 
      }));
      fetchGateways();
      onRefresh?.();
      setTimeout(() => setState(prev => ({ ...prev, success: '' })), 3000);
    } catch (err) {
      setState(prev => ({ 
        ...prev, 
        error: errorMessage(err, 'plc:gatewayManagement.failedToDeleteGateway') 
      }));
    } finally {
      setDeleteState({ isOpen: false, gateway: null, hasSignals: false });
    }
  }, [deleteState, fetchGateways, onRefresh, t]);

  const handleDeleteCancel = useCallback(() => {
    setDeleteState({ isOpen: false, gateway: null, hasSignals: false });
  }, []);

  const handleGenerateToken = useCallback(async (gateway) => {
    // A new token replaces the one the gateway uses now, which stops working at once
    if (!(await confirm({ title: t('gatewayManagement.newTokenTitle'), message: t('gatewayManagement.newTokenQuestion', { name: gateway.name }), confirmText: t('gatewayManagement.makeNewToken'), variant: 'warning' }))) return;
    setTokenState(prev => ({ ...prev, isOpen: true, gateway, loading: true }));
    try {
      const response = await api.plc.gateways.generateToken(gateway._id);
      setTokenState(prev => ({ 
        ...prev, 
        token: response.data?.authToken || '',
        loading: false 
      }));
    } catch (err) {
      setState(prev => ({ ...prev, error: errorMessage(err, 'plc:gatewayManagement.failedToGenerateToken') }));
      setTokenState(prev => ({ ...prev, isOpen: false, loading: false }));
    }
  }, [confirm, t]);

  const handleCloseTokenModal = useCallback(() => {
    setTokenState({ isOpen: false, gateway: null, token: '', loading: false });
  }, []);

  // Loading state
  if (state.loading) {
    return <LoadingSpinner message={t('gatewayManagement.loadingGateways')} />;
  }

  return (
    <>
      {/* Header */}
      <HeaderRow>
        <div>
          <h2 style={{ margin: 0 }}>{t('gatewayManagement.plcGateways')}</h2>
          <p style={{ margin: '4px 0 0', color: theme.colors.neutral.text.secondary }}>
            {t('gatewayManagement.configureGatewayPcsThatConnect')}
          </p>
        </div>
        {canManage && (
          <ButtonGroup>
            <Button $variant="secondary" onClick={fetchGateways}>
              <RefreshCw size={16} />
              {t('gatewayManagement.refresh')}
            </Button>
            <Button $variant="primary" onClick={() => handleOpenModal()}>
              <Plus size={16} />
              {t('gatewayManagement.addGateway')}
            </Button>
          </ButtonGroup>
        )}
      </HeaderRow>

      {/* Messages */}
      {state.error && <ErrorMessage>{state.error}</ErrorMessage>}
      {state.success && <SuccessMessage>{state.success}</SuccessMessage>}

      {/* Gateway Grid */}
      {state.gateways.length > 0 ? (
        <Grid $minWidth="350px">
          {state.gateways.map(gateway => (
            <GatewayCard key={gateway._id} $isConnected={gateway.isActive !== false && gateway.status?.isConnected}>
              <CardContent>
                <GatewayHeader>
                  <GatewayTitle>
                    <Server size={20} />
                    {gateway.name}
                  </GatewayTitle>
                  {/* Switched off in its window: listed, not connecting */}
                  <StatusBadge $isConnected={gateway.isActive !== false && gateway.status?.isConnected}>
                    {gateway.isActive === false ? (
                      <><PowerOff size={12} /> {t('gatewayManagement.inactive')}</>
                    ) : gateway.status?.isConnected ? (
                      <><Wifi size={12} /> {t('gatewayManagement.connected')}</>
                    ) : (
                      <><WifiOff size={12} /> {t('gatewayManagement.disconnected')}</>
                    )}
                  </StatusBadge>
                </GatewayHeader>

                <GatewayInfo>
                  <InfoRow>
                    <InfoLabel>{t('gatewayManagement.endpoint')}</InfoLabel>
                    <EndpointText>{gateway.endpoint}</EndpointText>
                  </InfoRow>
                  <InfoRow>
                    <InfoLabel>{t('gatewayManagement.signals')}</InfoLabel>
                    <SignalCount>{gateway.signalCounts?.total || 0}</SignalCount>
                    <span>{t('gatewayManagement.enabled', { enabled: gateway.signalCounts?.enabled || 0 })}</span>
                  </InfoRow>
                  {gateway.description && (
                    <InfoRow>
                      <InfoLabel>{t('gatewayManagement.description')}</InfoLabel>
                      <span>{gateway.description}</span>
                    </InfoRow>
                  )}
                  {gateway.status?.lastHeartbeat && (
                    <InfoRow>
                      <InfoLabel>{t('gatewayManagement.lastSeen')}</InfoLabel>
                      <span>{new Date(gateway.status.lastHeartbeat).toLocaleString(i18n.language)}</span>
                    </InfoRow>
                  )}
                </GatewayInfo>

                {canManage && (
                  <GatewayActions>
                    <IconBtn onClick={() => handleOpenModal(gateway)} title={t('gatewayManagement.editGateway')}>
                      <Edit2 size={14} />
                      {t('gatewayManagement.edit')}
                    </IconBtn>
                    <IconBtn onClick={() => handleGenerateToken(gateway)} title={t('gatewayManagement.generateToken')}>
                      <Key size={14} />
                      {t('gatewayManagement.token')}
                    </IconBtn>
                    <DeleteBtn onClick={() => handleDeleteClick(gateway)} title={t('gatewayManagement.deleteGateway')}>
                      <Trash2 size={14} />
                      {t('gatewayManagement.delete')}
                    </DeleteBtn>
                  </GatewayActions>
                )}
              </CardContent>
            </GatewayCard>
          ))}
        </Grid>
      ) : (
        <EmptyState
          icon={Server}
          title={t('gatewayManagement.noGatewaysConfigured')}
          message={canManage 
            ? t('gatewayManagement.addAGatewayToStart') 
            : t('gatewayManagement.noGatewaysHaveBeenConfigured')}
        />
      )}

      {/* Gateway Modal */}
      <GatewayModal
        isOpen={modalState.isOpen}
        onClose={handleCloseModal}
        onSuccess={handleModalSuccess}
        gateway={modalState.editGateway}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={deleteState.isOpen}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title={t('gatewayManagement.deleteGateway')}
        message={
          deleteState.hasSignals
            ? t('gatewayManagement.areYouSureYouWant', { name: deleteState.gateway?.name, total: deleteState.gateway?.signalCounts?.total })
            : t('gatewayManagement.areYouSureYouWant2', { name: deleteState.gateway?.name })
        }
        confirmText={t('gatewayManagement.delete')}
        confirmVariant="danger"
      />

      {/* Token Display Modal */}
      {tokenState.isOpen && (
        // The shared window (a real dialog: focus stays inside, Escape closes). A click
        // outside does not close it: the token is shown only this once.
        <Modal.Background>
          <Modal.Content $size="md">
            <Modal.Header>
              <Modal.Title>
                <Key size={20} style={{ marginRight: 8 }} aria-hidden="true" />
                {t('gatewayManagement.gatewayAuthenticationToken')}
              </Modal.Title>
              <Modal.CloseButton onClick={handleCloseTokenModal} />
            </Modal.Header>

            {tokenState.loading ? (
              <LoadingSpinner message={t('gatewayManagement.generatingToken')} />
            ) : (
              <>
                <TokenWarning>
                  {t('gatewayManagement.thisTokenWillOnlyBe')}
                </TokenWarning>

                <TokenFields>
                  <CopyField
                    label={t('gatewayManagement.gatewayId')}
                    value={tokenState.gateway?._id || ''}
                    copyLabel={t('gatewayManagement.copyGatewayId')}
                  />
                  <CopyField
                    label={t('gatewayManagement.authToken')}
                    value={tokenState.token}
                    copyLabel={t('gatewayManagement.copyAuthToken')}
                  />
                </TokenFields>

                <ButtonGroup style={{ marginTop: 16 }}>
                  <Button $variant="secondary" onClick={handleCloseTokenModal}>
                    {t('gatewayManagement.done')}
                  </Button>
                </ButtonGroup>
              </>
            )}
          </Modal.Content>
        </Modal.Background>
      )}
    </>
  );
}

GatewayManagement.propTypes = {
  user: PropTypes.object.isRequired,
  canManage: PropTypes.bool,
  onRefresh: PropTypes.func
};

export default GatewayManagement;
