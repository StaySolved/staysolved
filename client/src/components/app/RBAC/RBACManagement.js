// components/app/RBAC/RBACManagement.js

import React, { useState, useEffect } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { api } from '../../../utils/apiClient';
import { mixins } from '../../../styles/app/theme';
import { 
  PageContainer, 
  Content, 
  PageTitle, 
  ErrorMessage,
  // Common Tab components
  TabContainer,
  TabList,
  Tab,
  TabContent,
  // Common Stats components
  StatsGrid,
  StatCardComponent,
  // Common Layout components
  DashboardSection,
  // Common Loading component
  LoadingSpinner
} from '../common';
import { Users, Shield, Settings, TrendingUp, CheckCircle, AlertTriangle } from 'lucide-react';
import RoleManagement from './RoleManagement';
import UserRoleAssignment from './UserRoleAssignment';
import { errorMessage } from '../../../i18n/errors';
import i18n from '../../../i18n';

// ==================== UNIQUE STYLED COMPONENTS ====================
// Only styles not available in common components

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

const RBACManagement = () => {
  const { t } = useTranslation('admin');
  const [activeTab, setActiveTab] = useState('overview');
  const [systemStats, setSystemStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchData = async () => {
    try {
      setLoading(true);
      setError('');
      
      const [statusResponse, usersResponse] = await Promise.all([
        api.rbac.getStatus().catch(err => {
          console.warn('RBAC status endpoint not available:', err.message);
          return { data: { system: 'operational', permissions: { total: 0, active: 0 }, roles: { total: 0, active: 0 } } };
        }),
        api.users.getAll({ limit: 1000 }).catch(err => {
          console.warn('Users endpoint error:', err.message);
          return { data: { users: [] } };
        })
      ]);
      
      const statusData = statusResponse.data || statusResponse || {};
      const usersData = usersResponse.data?.users || usersResponse.users || [];
      
      let usersWithRoles = 0;
      let assignmentPercentage = 0;
      
      try {
        usersWithRoles = usersData.filter(user => {
          return user.primaryRole || user.dynamicRole || user.role || 
                 (Array.isArray(user.additionalRoles) && user.additionalRoles.length > 0);
        }).length;
        
        assignmentPercentage = usersData.length > 0 ? 
          Math.round((usersWithRoles / usersData.length) * 100) : 0;
      } catch (calcError) {
        console.error('Error calculating user stats:', calcError);
      }

      setSystemStats({
        system: statusData.system || 'operational',
        permissions: {
          total: statusData.permissions?.total || 0,
          active: statusData.permissions?.active || 0
        },
        roles: {
          total: statusData.roles?.total || 0,
          active: statusData.roles?.active || 0
        },
        totalUsers: usersData.length,
        usersWithRoles,
        usersWithoutRoles: usersData.length - usersWithRoles,
        assignmentPercentage
      });

    } catch (err) {
      console.error('Failed to load RBAC data:', err);
      setError(i18n.t('admin:rBACManagement.loadFailed', { error: errorMessage(err) })); // i18n.t: fetchData runs once on mount
      
      setSystemStats({
        system: 'error',
        permissions: { total: 0, active: 0 },
        roles: { total: 0, active: 0 },
        totalUsers: 0,
        usersWithRoles: 0,
        usersWithoutRoles: 0,
        assignmentPercentage: 0
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleDataUpdate = () => {
    fetchData();
  };

  const tabs = [
    { id: 'overview', label: t('rBACManagement.overview'), icon: TrendingUp },
    { id: 'roles', label: t('rBACManagement.roles'), icon: Settings },
    { id: 'assignments', label: t('rBACManagement.userAssignments'), icon: Users }
  ];

  const systemStatus = systemStats?.system === 'operational' && !error ? 'operational' : 'warning';
  const StatusIcon = systemStatus === 'operational' ? CheckCircle : AlertTriangle;
  const statusColor = systemStatus === 'operational' ? 'var(--success-color)' : 'var(--warning-color)';

  if (loading && !systemStats) {
    return (
      <PageContainer>
        <Content>
          <LoadingSpinner message={t('rBACManagement.loadingRbacManagementSystem')} />
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('rBACManagement.rolePermissionManagement')}</PageTitle>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        {/* Using common Tab components */}
        <TabContainer>
          <TabList>
            {tabs.map(tab => {
              const Icon = tab.icon;
              return (
                <Tab
                  key={tab.id}
                  $active={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <Icon size={18} />
                  {tab.label}
                </Tab>
              );
            })}
          </TabList>
        </TabContainer>

        <TabContent>
          {activeTab === 'overview' && (
            <>
              {systemStats && (
                <>
                  <SystemStatus $status={systemStatus}>
                    <StatusInfo>
                      <StatusIcon size={24} color={statusColor} />
                      <div>
                        <StatusText>
                          {t(systemStatus === 'operational' ? 'rBACManagement.systemOperational' : 'rBACManagement.systemWarning')}
                        </StatusText>
                        <StatusDescription>
                          {systemStatus === 'operational' 
                            ? t('rBACManagement.roleBasedAccessControlIs', { assignmentPercentage: systemStats.assignmentPercentage })
                            : t('rBACManagement.someIssuesDetectedWithThe')
                          }
                        </StatusDescription>
                      </div>
                    </StatusInfo>
                  </SystemStatus>

                  {/* Using common StatsGrid and StatCardComponent */}
                  <StatsGrid>
                    <StatCardComponent
                      title={t('rBACManagement.totalPermissions')}
                      value={systemStats.permissions?.total || 0}
                      icon={Shield}
                      variant="blue"
                      subtitle={t('rBACManagement.definedInSystem')}
                    />
                    <StatCardComponent
                      title={t('rBACManagement.totalRoles')}
                      value={systemStats.roles?.total || 0}
                      icon={Settings}
                      variant="orange"
                      subtitle={t('rBACManagement.availableForAssignment')}
                    />
                    <StatCardComponent
                      title={t('rBACManagement.totalUsers')}
                      value={systemStats.totalUsers || 0}
                      icon={Users}
                      variant="green"
                      subtitle={t('rBACManagement.registeredInSystem')}
                    />
                    <StatCardComponent
                      title={t('rBACManagement.usersWithRoles')}
                      value={systemStats.usersWithRoles || 0}
                      icon={CheckCircle}
                      variant="purple"
                      subtitle={`${systemStats.assignmentPercentage}% assigned`}
                    />
                  </StatsGrid>

                  {/* System Information Section */}
                  <DashboardSection>
                    <SectionTitle>{t('rBACManagement.systemInformation')}</SectionTitle>
                    
                    <InfoGrid>
                      <InfoCard>
                        <InfoTitle>{t('rBACManagement.activePermissions')}</InfoTitle>
                        <InfoText>
                          {t('rBACManagement.permissionsAreCurrentlyActiveAnd', { active: systemStats.permissions?.active || 0 })}
                        </InfoText>
                      </InfoCard>
                      
                      <InfoCard>
                        <InfoTitle>{t('rBACManagement.activeRoles')}</InfoTitle>
                        <InfoText>
                          {t('rBACManagement.rolesAreCurrentlyActiveAnd', { active: systemStats.roles?.active || 0 })}
                        </InfoText>
                      </InfoCard>
                      
                      <InfoCard>
                        <InfoTitle>{t('rBACManagement.roleAssignmentStatus')}</InfoTitle>
                        <InfoText>
                          {t('rBACManagement.assignedPct', { pct: systemStats.assignmentPercentage })}
                          {systemStats.usersWithoutRoles > 0 && ` ${t('rBACManagement.stillNeedRole', { count: systemStats.usersWithoutRoles })}`}
                        </InfoText>
                      </InfoCard>
                      
                      <InfoCard>
                        <InfoTitle>{t('rBACManagement.systemHealth')}</InfoTitle>
                        <InfoText>
                          {systemStatus === 'operational' 
                            ? t('rBACManagement.allRbacComponentsAreOperational')
                            : t('rBACManagement.someSystemComponentsMayNeed')
                          }
                        </InfoText>
                      </InfoCard>
                    </InfoGrid>
                  </DashboardSection>
                </>
              )}
            </>
          )}
          
          {activeTab === 'roles' && (
            <RoleManagement onUpdate={handleDataUpdate} />
          )}
          
          {activeTab === 'assignments' && (
            <UserRoleAssignment onUpdate={handleDataUpdate} />
          )}
        </TabContent>
      </Content>
    </PageContainer>
  );
};

export default RBACManagement;
