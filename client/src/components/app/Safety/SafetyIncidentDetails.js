// components/Safety/SafetyIncidentDetails.js

import React from 'react';
import PropTypes from 'prop-types';
import { useParams, useNavigate } from 'react-router-dom';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useIncidentDetails } from '../../../hooks/useIncidentDetails';
import { 
  Shield, ArrowLeft, Share2, Download, CheckCircle2, 
  AlertCircle, AlertTriangle 
} from 'lucide-react';
import {
  PageContainer,
  Content,
  Button,
  ErrorMessage,
  SuccessMessage,
  DashboardContainer,
  LoadingSpinner,
  TabContainer,
  TabList,
  Tab,
  TabContent,
  ConfirmationModal
} from '../common';
import { mixins } from '../../../styles/app/theme';

// Import section components
import { IncidentHeader } from './components/IncidentHeader';
import { IncidentOverview } from './components/IncidentOverview';
import { TypeSpecificDetailsView } from './components/TypeSpecificDetailsView';
import { IncidentCausesView } from './components/IncidentCausesView';
import { WitnessesView } from './components/WitnessesView';
import { PhotosView } from './components/PhotosView';
import { InvestigationSection } from './components/InvestigationSection';
import { CorrectiveActionsSection } from './components/CorrectiveActionsSection';
import { PhotoModal } from './components/PhotoModal';

// Minimal styled components - only for Safety-specific styling that can't be achieved with common components
const HeaderContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
  margin-bottom: ${({ theme }) => theme.spacing[6]};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
`;

const ResponsiveButton = styled(Button)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[4]}`};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    span {
      display: none;
    }
  }
`;

const TitleContainer = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const IncidentTitle = styled.h1`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  }
`;

const ActionButtonsContainer = styled.div`
  display: none;

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    display: flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

const MessageContainer = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[6]};
`;

const MobileActionBar = styled.div`
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  padding: ${({ theme }) => theme.spacing[4]};
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  z-index: ${({ theme }) => theme.zIndex.fixed};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    display: none;
  }
`;

const MobileActionButton = styled(Button)`
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[4]}`};
`;

const ErrorContainer = styled.div`
  ${mixins.flexCenter};
  flex-direction: column;
  padding: ${({ theme }) => theme.spacing[12]};
  text-align: center;
  gap: ${({ theme }) => theme.spacing[4]};
`;

const ErrorTitle = styled.h2`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0;
`;

const ErrorText = styled.p`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin: 0;
`;

export default function SafetyIncidentDetails({ currentUser }) {
  const { t } = useTranslation('safety');
  const navigate = useNavigate();
  const { id } = useParams();
  const theme = useTheme();

  const {
    incident,
    loading,
    error,
    success,
    activeTab,
    setActiveTab,
    submitting,
    selectedPhoto,
    setSelectedPhoto,
    showInvestigationForm,
    setShowInvestigationForm,
    showActionForm,
    setShowActionForm,
    showCloseConfirmation,
    setShowCloseConfirmation,
    investigationData,
    setInvestigationData,
    actionData,
    setActionData,
    submitInvestigation,
    submitAction,
    updateActionStatus,
    closeIncident,
    shareIncident,
    downloadReport,
    requiresEscalation,
    canManageIncident
  } = useIncidentDetails(id);

  const handleNavigate = (path) => {
    navigate(path);
  };

  // Loading state
  if (loading) {
    return (
      <PageContainer>
        <Content>
          <LoadingSpinner message={t('safetyIncidentDetails.loadingIncidentDetails')} />
        </Content>
      </PageContainer>
    );
  }

  // Couldn't load it at all. A refused action (closing with open actions) shows on the page instead.
  if (error && !incident) {
    return (
      <PageContainer>
        <Content>
          <ErrorContainer>
            <AlertCircle size={48} color={theme.colors.status.error} />
            <ErrorTitle>{t('safetyIncidentDetails.errorLoadingIncident')}</ErrorTitle>
            <ErrorText>{error}</ErrorText>
            <Button 
              $variant="primary"
              onClick={() => window.location.reload()}
            >
              {t('safetyIncidentDetails.tryAgain')}
            </Button>
          </ErrorContainer>
        </Content>
      </PageContainer>
    );
  }

  if (!incident) {
    return (
      <PageContainer>
        <Content>
          <ErrorContainer>
            <AlertTriangle size={48} color={theme.colors.status.warning} />
            <ErrorTitle>{t('safetyIncidentDetails.incidentNotFound')}</ErrorTitle>
            <ErrorText>{t('safetyIncidentDetails.theRequestedIncidentCouldNot')}</ErrorText>
            <Button 
              $variant="primary"
              onClick={() => handleNavigate('/safety/incidents')}
            >
              {t('safetyIncidentDetails.backToIncidents')}
            </Button>
          </ErrorContainer>
        </Content>
      </PageContainer>
    );
  }

  // Calculate escalation
  const showEscalation = requiresEscalation();
  const canManage = canManageIncident(currentUser);

  return (
    <PageContainer>
      <Content>
        <DashboardContainer>
          {/* Header */}
          <HeaderContainer>
            <HeaderLeft>
              {/* On a phone only the arrow shows, so the button carries its name */}
              <ResponsiveButton
                $variant="outline"
                aria-label={t('safetyIncidentDetails.backToIncidents')}
                onClick={() => handleNavigate('/safety/incidents')}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{t('safetyIncidentDetails.backToIncidents')}</span>
              </ResponsiveButton>
              <TitleContainer>
                <Shield size={24} color={theme.colors.primary.text} />
                <IncidentTitle>
                  {t('safetyIncidentDetails.incident', { incidentNumber: incident.incidentNumber })}
                </IncidentTitle>
              </TitleContainer>
            </HeaderLeft>
            
            {/* Desktop Actions */}
            <ActionButtonsContainer>
              <Button
                $variant="outline"
                onClick={shareIncident}
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <Share2 size={16} />
                {t('safetyIncidentDetails.share')}
              </Button>
              <Button
                $variant="outline"
                onClick={downloadReport}
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <Download size={16} />
                {t('safetyIncidentDetails.export')}
              </Button>
              {incident.status !== 'closed' && canManage && (
                <Button
                  $variant="primary"
                  onClick={() => setShowCloseConfirmation(true)}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <CheckCircle2 size={16} />
                  {t('safetyIncidentDetails.closeIncident')}
                </Button>
              )}
            </ActionButtonsContainer>
          </HeaderContainer>

          {/* Messages */}
          <MessageContainer>
            {error && (
              <ErrorMessage>{error}</ErrorMessage>
            )}
            
            {success && (
              <SuccessMessage>{success}</SuccessMessage>
            )}
          </MessageContainer>

          {/* Incident Header Card */}
          <IncidentHeader 
            incident={incident} 
            showEscalation={showEscalation} 
          />

          {/* Tabs Navigation */}
          <TabContainer>
            <TabList>
              <Tab 
                $active={activeTab === 'overview'}
                onClick={() => setActiveTab('overview')}
              >
                {t('safetyIncidentDetails.overview')}
              </Tab>
              <Tab 
                $active={activeTab === 'investigation'}
                onClick={() => setActiveTab('investigation')}
              >
                {t('safetyIncidentDetails.investigation')}
              </Tab>
              <Tab 
                $active={activeTab === 'actions'}
                onClick={() => setActiveTab('actions')}
              >
                {t('safetyIncidentDetails.actions')}
              </Tab>
            </TabList>

            {/* Tab Content */}
            <TabContent>
              {activeTab === 'overview' && (
                <>
                  <IncidentOverview incident={incident} />
                  {incident.incidentTypes?.length > 0 && (
                    <TypeSpecificDetailsView incident={incident} />
                  )}
                  {incident.incidentCauses && (
                    <IncidentCausesView causes={incident.incidentCauses} />
                  )}
                  {incident.witnesses?.length > 0 && (
                    <WitnessesView witnesses={incident.witnesses} />
                  )}
                  {incident.photos?.length > 0 && (
                    <PhotosView 
                      photos={incident.photos}
                      onPhotoClick={setSelectedPhoto}
                    />
                  )}
                </>
              )}
              
              {activeTab === 'investigation' && (
                <InvestigationSection
                  incident={incident}
                  showForm={showInvestigationForm}
                  setShowForm={setShowInvestigationForm}
                  formData={investigationData}
                  setFormData={setInvestigationData}
                  onSubmit={submitInvestigation}
                  submitting={submitting}
                  canManage={canManage}
                />
              )}
              
              {activeTab === 'actions' && (
                <CorrectiveActionsSection
                  incident={incident}
                  showForm={showActionForm}
                  setShowForm={setShowActionForm}
                  formData={actionData}
                  setFormData={setActionData}
                  onSubmit={submitAction}
                  onUpdateStatus={updateActionStatus}
                  submitting={submitting}
                  canManage={canManage}
                />
              )}
            </TabContent>
          </TabContainer>

          {/* Mobile Action Bar */}
          <MobileActionBar>
            <MobileActionButton
              $variant="outline"
              onClick={shareIncident}
            >
              <Share2 size={16} />
              {t('safetyIncidentDetails.share')}
            </MobileActionButton>
            <MobileActionButton
              $variant="outline"
              onClick={downloadReport}
            >
              <Download size={16} />
              {t('safetyIncidentDetails.export')}
            </MobileActionButton>
            {incident.status !== 'closed' && canManage && (
              <MobileActionButton
                $variant="primary"
                onClick={() => setShowCloseConfirmation(true)}
              >
                <CheckCircle2 size={16} />
                {t('safetyIncidentDetails.close')}
              </MobileActionButton>
            )}
          </MobileActionBar>

          {/* Modals */}
          <ConfirmationModal
            isOpen={showCloseConfirmation}
            title={t('safetyIncidentDetails.closeIncident')}
            message={t('safetyIncidentDetails.areYouSureYouWant')}
            confirmText={t('safetyIncidentDetails.closeIncident')}
            onConfirm={closeIncident}
            onClose={() => setShowCloseConfirmation(false)}
            isLoading={submitting}
            variant="danger"
          />

          {selectedPhoto && (
            <PhotoModal
              photo={selectedPhoto}
              onClose={() => setSelectedPhoto(null)}
            />
          )}
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

SafetyIncidentDetails.propTypes = {
  currentUser: PropTypes.object
};
