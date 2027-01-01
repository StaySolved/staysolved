// client/src/components/app/PLCMonitoring/PLCManagement.js
// PLC Monitoring Admin - Gateway and Signal Configuration

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { Server, Radio, Activity, Database, CheckCircle, AlertTriangle } from 'lucide-react';

import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { usePlantTerms } from '../../../hooks';
import { mixins } from '../../../styles/app/theme';

import { 
  PageContainer, 
  Content, 
  PageTitle, 
  ErrorMessage,
  TabContainer,
  TabList,
  Tab,
  TabContent,
  StatsGrid,
  StatCardComponent,
  DashboardSection,
  LoadingSpinner
} from '../common';

import GatewayManagement from './components/GatewayManagement';
import SignalManagement from './components/SignalManagement';

// ==================== UNIQUE STYLED COMPONENTS ====================

const SystemStatus = styled.div`
  background-color: ${({ theme, $status }) => 
    $status === 'operational' ? theme.colors.status.success + '15' : theme.colors.status.warning + '15'};
  border: 1px solid ${({ theme, $status }) => 
    $status === 'operational' ? theme.colors.status.success : theme.colors.status.warning};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[4]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  ${mixins.flexBetween};
  align-items: center;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    align-items: flex-start;
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const StatusInfo = styled.div`
  ${mixins.flex};
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const StatusText = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const StatusDescription = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

const InfoGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: ${({ theme }) => theme.spacing[4]};
`;

const InfoCard = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border-left: 4px solid ${({ theme }) => theme.colors.primary.main};
`;

const InfoTitle = styled.h4`
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

const InfoText = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  line-height: 1.5;
`;

const SectionTitle = styled.h3`
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0 0 ${({ theme }) => theme.spacing[4]} 0;
`;

// ==================== COMPONENT ====================

function PLCManagement({ user }) {
  const { t } = useTranslation('plc');
  const terms = usePlantTerms();
  // State
  const [activeTab, setActiveTab] = useState('overview');
  const [systemStats, setSystemStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Permissions
  const permissions = useMemo(() => ({
    canView: hasPermission(user, 'VIEW_PLC_CONFIG'),
    canManage: hasPermission(user, 'MANAGE_PLC_CONFIG'),
    canViewSignals: hasPermission(user, 'VIEW_PLC_SIGNALS'),
    canViewHistory: hasPermission(user, 'VIEW_PLC_HISTORY')
  }), [user]);

  // Fetch system stats
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      
      const [gatewayStats, signalGroups] = await Promise.all([
        api.plc.gateways.getStats().catch(err => {
          console.warn('Gateway stats error:', err.message);
          return { data: { stats: { total: 0, connected: 0, disconnected: 0 } } };
        }),
        api.plc.signals.getGroups().catch(err => {
          console.warn('Signal groups error:', err.message);
          return { data: { groups: [] } };
        })
      ]);

      // Also get total signal count
      const signalsResponse = await api.plc.signals.getAll({ fields: 'basic' }).catch(() => ({ data: { count: 0 } }));

      setSystemStats({
        gateways: gatewayStats.data?.stats || { total: 0, connected: 0, disconnected: 0 },
        signals: {
          total: signalsResponse.data?.count || 0,
          groups: signalGroups.data?.groups?.length || 0
        },
        system: gatewayStats.data?.stats?.connected > 0 ? 'operational' : 'disconnected'
      });
    } catch (err) {
      console.error('Error fetching PLC stats:', err);
      setError(t('pLCManagement.failedToLoadPlcMonitoring'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (permissions.canView) {
      fetchData();
    }
  }, [fetchData, permissions.canView]);

  // Tab change handler
  const handleTabChange = useCallback((tab) => {
    setActiveTab(tab);
  }, []);

  // Permission check
  if (!permissions.canView) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('pLCManagement.plcMonitoring')}</PageTitle>
          <ErrorMessage>{t('pLCManagement.youDoNotHavePermission')}</ErrorMessage>
        </Content>
      </PageContainer>
    );
  }

  // Loading state
  if (loading) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('pLCManagement.plcMonitoring')}</PageTitle>
          <LoadingSpinner message={t('pLCManagement.loadingPlcMonitoringStatus')} />
        </Content>
      </PageContainer>
    );
  }

  // Render overview tab content
  const renderOverviewTab = () => (
    <>
      {/* System Status */}
      <SystemStatus $status={systemStats?.system || 'disconnected'}>
        <StatusInfo>
          {systemStats?.system === 'operational' ? (
            <CheckCircle size={24} color="#00d084" />
          ) : (
            <AlertTriangle size={24} color="#ffb100" />
          )}
          <div>
            <StatusText>
              {systemStats?.system === 'operational' 
                ? t('pLCManagement.plcMonitoringOperational') 
                : t('pLCManagement.noConnectedGateways')}
            </StatusText>
            <StatusDescription>
              {t('pLCManagement.ofGatewaysConnected', { connected: systemStats?.gateways?.connected || 0, total: systemStats?.gateways?.total || 0 })}
            </StatusDescription>
          </div>
        </StatusInfo>
      </SystemStatus>

      {/* Stats Grid */}
      <StatsGrid>
        <StatCardComponent
          icon={Server}
          title={t('pLCManagement.gateways')}
          value={systemStats?.gateways?.total || 0}
          subtitle={t('pLCManagement.connected', { connected: systemStats?.gateways?.connected || 0 })}
          color="#03063d"
        />
        <StatCardComponent
          icon={Radio}
          title={t('pLCManagement.signals')}
          value={systemStats?.signals?.total || 0}
          subtitle={t('pLCManagement.groups', { groups: systemStats?.signals?.groups || 0 })}
          color="#ff6900"
        />
        <StatCardComponent
          icon={Activity}
          title={t('pLCManagement.activeMonitoring')}
          value={systemStats?.gateways?.connected || 0}
          subtitle={t('pLCManagement.liveConnections')}
          color="#00d084"
        />
        <StatCardComponent
          icon={Database}
          title={t('pLCManagement.history')}
          value="Enabled"
          subtitle={t('pLCManagement.recordingChanges')}
          color="#0dcaf0"
        />
      </StatsGrid>

      {/* Info Section */}
      <DashboardSection>
        <SectionTitle>{t('pLCManagement.aboutPlcMonitoring')}</SectionTitle>
        <InfoGrid>
          <InfoCard>
            <InfoTitle>{t('pLCManagement.gateways')}</InfoTitle>
            <InfoText>
              {t('pLCManagement.gatewaysArePcsThatConnect')}
            </InfoText>
          </InfoCard>
          <InfoCard>
            <InfoTitle>{t('pLCManagement.signals')}</InfoTitle>
            <InfoText>
              {t('pLCManagement.signalsAreIndividualDataPoints', { lines: terms.lower.lines })}
            </InfoText>
          </InfoCard>
          <InfoCard>
            <InfoTitle>{t('pLCManagement.assignment', { line: terms.line })}</InfoTitle>
            <InfoText>
              {t('pLCManagement.assignmentHelp', { lines: terms.lower.lines, line: terms.lower.line })}
            </InfoText>
          </InfoCard>
        </InfoGrid>
      </DashboardSection>
    </>
  );

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('pLCManagement.plcMonitoring')}</PageTitle>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        <TabContainer>
          <TabList>
            <Tab 
              $active={activeTab === 'overview'} 
              onClick={() => handleTabChange('overview')}
            >
              <Activity size={16} />
              {t('pLCManagement.overview')}
            </Tab>
            <Tab 
              $active={activeTab === 'gateways'} 
              onClick={() => handleTabChange('gateways')}
            >
              <Server size={16} />
              {t('pLCManagement.gateways')}
            </Tab>
            <Tab 
              $active={activeTab === 'signals'} 
              onClick={() => handleTabChange('signals')}
            >
              <Radio size={16} />
              {t('pLCManagement.signals')}
            </Tab>
          </TabList>
        </TabContainer>

        <TabContent>
          {activeTab === 'overview' && renderOverviewTab()}
          {activeTab === 'gateways' && (
            <GatewayManagement 
              user={user} 
              canManage={permissions.canManage}
              onRefresh={fetchData}
            />
          )}
          {activeTab === 'signals' && (
            <SignalManagement 
              user={user} 
              canManage={permissions.canManage}
              onRefresh={fetchData}
            />
          )}
        </TabContent>
      </Content>
    </PageContainer>
  );
}

PLCManagement.propTypes = {
  user: PropTypes.shape({
    _id: PropTypes.string,
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.array
  }).isRequired
};

export default PLCManagement;
