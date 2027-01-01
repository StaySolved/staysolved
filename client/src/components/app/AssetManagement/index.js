// client/src/components/app/AssetManagement/index.js
// Consolidated Asset Management - Lines, Tooling and Products (tab labels use the plant's words)

import React, { useEffect, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Server, Box, Package, Settings } from 'lucide-react';
import { hasPermission } from '../../../utils/permissions';
import { usePlantTerms } from '../../../hooks';
import { mixins } from '../../../styles/app/theme';
import {
  PageContainer,
  Content,
  PageTitle,
  TabContainer,
  TabList,
  Tab,
  TabContent,
  DashboardContainer
} from '../common';

// Tab Components
import LinesTab from './tabs/LinesTab';
import ToolingTab from './tabs/ToolingTab';
import ProductsTab from './tabs/ProductsTab';

const MainContent = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
  min-width: 0;
  width: 100%;
`;

const EmptyState = styled.div`
  ${mixins.flexCenter};
  flex-direction: column;
  padding: ${({ theme }) => theme.spacing[8]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-align: center;
  gap: ${({ theme }) => theme.spacing[3]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[6]};
  }
`;

const EmptyStateIcon = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const EmptyStateText = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
`;

const EmptyStateSubtext = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

// Tab configuration
const TAB_CONFIG = [
  { 
    id: 'lines', 
    termKey: 'lines',
    icon: Server, 
    path: '/assets/lines',
    permissions: ['VIEW_LINES']
  },
  { 
    id: 'tooling', 
    termKey: 'toolings',
    icon: Box, 
    path: '/assets/tooling',
    permissions: ['VIEW_TOOLING']
  },
  {
    id: 'products',
    termKey: 'products',
    icon: Package,
    path: '/assets/products',
    permissions: ['VIEW_PRODUCTS']
  }
];

function AssetManagement({ user }) {
  const { t } = useTranslation('assets');
  const navigate = useNavigate();
  const location = useLocation();
  const { tab } = useParams();
  const terms = usePlantTerms();
  
  // Determine available tabs based on permissions
  const availableTabs = useMemo(() => {
    return TAB_CONFIG.filter(tabConfig => {
      // Check if user has at least one of the required permissions
      return tabConfig.permissions.some(permission => hasPermission(user, permission));
    });
  }, [user]);

  // Determine active tab from URL or default to first available
  const activeTab = useMemo(() => {
    // If a tab is specified in URL, use it (if user has permission)
    if (tab && availableTabs.some(t => t.id === tab)) {
      return tab;
    }
    // Default to first available tab
    return availableTabs.length > 0 ? availableTabs[0].id : null;
  }, [tab, availableTabs]);

  // Update URL when tab changes
  const handleTabChange = useCallback((tabId) => {
    const tabConfig = TAB_CONFIG.find(t => t.id === tabId);
    if (tabConfig) {
      navigate(tabConfig.path, { replace: true });
    }
  }, [navigate]);

  // Redirect to correct URL on mount if no tab specified
  useEffect(() => {
    if (location.pathname === '/assets' && activeTab) {
      const tabConfig = TAB_CONFIG.find(t => t.id === activeTab);
      if (tabConfig) {
        navigate(tabConfig.path, { replace: true });
      }
    }
  }, [location.pathname, activeTab, navigate]);

  // If user has no permissions
  if (availableTabs.length === 0) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('assetManagement.assets')}</PageTitle>
          <EmptyState>
            <EmptyStateIcon>
              <Settings size={48} />
            </EmptyStateIcon>
            <EmptyStateText>{t('assetManagement.accessRestricted')}</EmptyStateText>
            <EmptyStateSubtext>
              {t('assetManagement.youDonTHavePermission')}
            </EmptyStateSubtext>
          </EmptyState>
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('assetManagement.assets')}</PageTitle>
        <DashboardContainer>
          <MainContent>
            {/* Tab Navigation */}
            <TabContainer>
              <TabList>
                {availableTabs.map(tabConfig => {
                  const IconComponent = tabConfig.icon;
                  return (
                    <Tab
                      key={tabConfig.id}
                      $active={activeTab === tabConfig.id}
                      onClick={() => handleTabChange(tabConfig.id)}
                    >
                      <IconComponent size={18} />
                      {terms[tabConfig.termKey]}
                    </Tab>
                  );
                })}
              </TabList>
            </TabContainer>

            {/* Tab Content */}
            <TabContent>
              {activeTab === 'lines' && hasPermission(user, 'VIEW_LINES') && (
                <LinesTab user={user} />
              )}

              {activeTab === 'tooling' && hasPermission(user, 'VIEW_TOOLING') && (
                <ToolingTab user={user} />
              )}

              {activeTab === 'products' && hasPermission(user, 'VIEW_PRODUCTS') && (
                <ProductsTab user={user} />
              )}
            </TabContent>
          </MainContent>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

AssetManagement.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
    permissions: PropTypes.array,
    primaryRole: PropTypes.oneOfType([
      PropTypes.string,
      PropTypes.shape({
        id: PropTypes.string,
        name: PropTypes.string,
        key: PropTypes.string,
        level: PropTypes.number
      })
    ]),
    role: PropTypes.string
  }).isRequired
};

export default AssetManagement;
