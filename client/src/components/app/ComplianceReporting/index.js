// client/src/components/app/ComplianceReporting/index.js
// Security and records: tabs over who has access, passwords, sign-ins, how long records are
// kept, security events, labels on records, access reviews, and the rules whose words the
// module uses. The page holds the tabs, one loading flag and one error line; each tab's data
// and actions are in hooks/, and its screen in components/.

import React, { useState } from 'react';

import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import styled from 'styled-components';

import { Users, Key, Clock, Database, AlertTriangle, Lock, UserCheck, BookOpen, Siren } from 'lucide-react';

import { hasPermission } from '../../../utils/permissions';

import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  TabContainer,
  TabList,
  Tab,
  TabContent
} from '../common';
import ElectronicSignatureModal from '../common/Modal/ElectronicSignatureModal';

import { UserAccessTab } from './components/UserAccessTab';
import { PasswordStatusTab } from './components/PasswordStatusTab';
import { LoginHistoryTab } from './components/LoginHistoryTab';
import { RetentionTab } from './components/RetentionTab';
import { SecurityEventsTab } from './components/SecurityEventsTab';
import { ClassificationTab } from './components/ClassificationTab';
import { AccessReviewsTab } from './components/AccessReviewsTab';
import { RulesTab } from './components/RulesTab';
import { IncidentsTab } from './components/IncidentsTab';
import { useAccountReports } from './hooks/useAccountReports';
import { useRetention } from './hooks/useRetention';
import { useSecurityEvents } from './hooks/useSecurityEvents';
import { useClassification } from './hooks/useClassification';
import { useAccessReviews } from './hooks/useAccessReviews';

const Header = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;

function ComplianceReporting({ user }) {
  const { t } = useTranslation('compliance');
  const canView = hasPermission(user, 'VIEW_COMPLIANCE_REPORTS');
  const canExport = hasPermission(user, 'EXPORT_COMPLIANCE_DATA');
  const canManage = hasPermission(user, 'MANAGE_COMPLIANCE');
  const canViewClassifications = hasPermission(user, 'VIEW_CLASSIFICATIONS');
  const canManageClassifications = hasPermission(user, 'MANAGE_CLASSIFICATIONS');
  const canViewAccessReviews = hasPermission(user, 'VIEW_ACCESS_REVIEWS');
  const canConductAccessReviews = hasPermission(user, 'CONDUCT_ACCESS_REVIEWS');
  const canViewIncidents = hasPermission(user, 'VIEW_SECURITY_INCIDENTS');
  const canManageIncidents = hasPermission(user, 'MANAGE_SECURITY_INCIDENTS');

  const [activeTab, setActiveTab] = useState('access');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Each tab keeps what was set on it (filters, a half-made change) while another is open
  const page = { setLoading, setError };
  const accounts = useAccountReports({ activeTab, ...page });
  const retention = useRetention({ active: activeTab === 'retention', ...page });
  const security = useSecurityEvents({ active: activeTab === 'security', ...page });
  const classification = useClassification({ active: activeTab === 'classification', ...page });
  const reviews = useAccessReviews({ active: activeTab === 'reviews', ...page });

  return (
    <PageContainer>
      <Content>
        <Header>
          <PageTitle>{t('page.title')}</PageTitle>
        </Header>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        <TabContainer>
          <TabList>
            {canView && (
              <Tab $active={activeTab === 'access'} onClick={() => setActiveTab('access')}>
                <Users size={14} /> {t('page.tabs.access')}
              </Tab>
            )}
            {canView && (
              <Tab $active={activeTab === 'passwords'} onClick={() => setActiveTab('passwords')}>
                <Key size={14} /> {t('page.tabs.passwords')}
              </Tab>
            )}
            {canView && (
              <Tab $active={activeTab === 'logins'} onClick={() => setActiveTab('logins')}>
                <Clock size={14} /> {t('page.tabs.signIns')}
              </Tab>
            )}
            {(canView || canManage) && (
              <Tab $active={activeTab === 'retention'} onClick={() => setActiveTab('retention')}>
                <Database size={14} /> {t('page.tabs.retention')}
              </Tab>
            )}
            {canView && (
              <Tab $active={activeTab === 'security'} onClick={() => setActiveTab('security')}>
                <AlertTriangle size={14} /> {t('page.tabs.security')}
              </Tab>
            )}
            {(canViewClassifications || canManageClassifications) && (
              <Tab $active={activeTab === 'classification'} onClick={() => setActiveTab('classification')}>
                <Lock size={14} /> {t('page.tabs.labels')}
              </Tab>
            )}
            {(canViewAccessReviews || canConductAccessReviews) && (
              <Tab $active={activeTab === 'reviews'} onClick={() => setActiveTab('reviews')}>
                <UserCheck size={14} /> {t('page.tabs.reviews')}
              </Tab>
            )}
            {(canViewIncidents || canManageIncidents) && (
              <Tab $active={activeTab === 'incidents'} onClick={() => setActiveTab('incidents')}>
                <Siren size={14} /> {t('page.tabs.incidents')}
              </Tab>
            )}
            <Tab $active={activeTab === 'rules'} onClick={() => setActiveTab('rules')}>
              <BookOpen size={14} /> {t('page.tabs.rules')}
            </Tab>
          </TabList>

          <TabContent>
            {activeTab === 'access' && (
              <UserAccessTab users={accounts.userAccessData} loading={loading} />
            )}

            {activeTab === 'passwords' && (
              <PasswordStatusTab passwordData={accounts.passwordData} loading={loading} />
            )}

            {activeTab === 'logins' && (
              <LoginHistoryTab
                loginHistory={accounts.loginHistory}
                pagination={accounts.loginPagination}
                onPage={accounts.fetchLoginHistory}
                loading={loading}
              />
            )}

            {activeTab === 'retention' && (
              <RetentionTab retention={retention} loading={loading} canManage={canManage} />
            )}

            {activeTab === 'security' && (
              <SecurityEventsTab security={security} loading={loading} canManage={canManage} canExport={canExport} />
            )}

            {activeTab === 'classification' && (
              <ClassificationTab
                classification={classification}
                loading={loading}
                canManageClassifications={canManageClassifications}
              />
            )}

            {activeTab === 'incidents' && <IncidentsTab canManage={canManageIncidents} />}

            {activeTab === 'rules' && <RulesTab />}

            {activeTab === 'reviews' && (
              <AccessReviewsTab
                reviews={reviews}
                loading={loading}
                canManage={canManage}
                canConductAccessReviews={canConductAccessReviews}
              />
            )}
          </TabContent>
        </TabContainer>

        {retention.policySignature && (
          <ElectronicSignatureModal
            isOpen
            onClose={() => retention.setPolicySignature(null)}
            onConfirm={retention.handleSignPolicy}
            title={t('retention.signTitle')}
            description={t('retention.signSays')}
          />
        )}

        {reviews.showSignatureModal && (
          <ElectronicSignatureModal
            isOpen={!!reviews.showSignatureModal}
            onClose={() => reviews.setShowSignatureModal(null)}
            onConfirm={(signatureData) => reviews.handleSignReview(reviews.showSignatureModal, signatureData)}
            title={t('reviews.signTitle')}
            description={t('reviews.signSays')}
          />
        )}
      </Content>
    </PageContainer>
  );
}

ComplianceReporting.propTypes = {
  user: PropTypes.object
};

export default ComplianceReporting;
