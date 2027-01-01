// components/Safety/IncidentForm/index.js

import React from 'react';
import PropTypes from 'prop-types';
import { useNavigate } from 'react-router-dom';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useIncidentForm } from '../../../../hooks/useIncidentForm';
import { hasPermission } from '../../../../utils/permissions';
import { mixins } from '../../../../styles/app/theme';
import {
  PageContainer,
  Content,
  Button,
  ErrorMessage,
  Card,
  CardContent,
  LoadingSpinner
} from '../../common';
import { ArrowLeft, Send, Shield, AlertTriangle, CheckCircle, Plus, ExternalLink, X } from 'lucide-react';

// Section Components
import { ReporterSection } from './sections/ReporterSection';
import { BasicInfoSection } from './sections/BasicInfoSection';
import { EmployeeSection } from './sections/EmployeeSection';
import { IncidentTypeSection } from './sections/IncidentTypeSection';
import { TypeSpecificDetails } from './sections/TypeSpecificDetails';
import { IncidentCausesSection } from './sections/IncidentCausesSection';
import { WitnessSection } from './sections/WitnessSection';
import { PhotoSection } from './sections/PhotoSection';
import NearMiss from '../NearMiss';

// Minimal styled components - only for Safety-specific styling that can't be achieved with common components
const FormContainer = styled.div`
  max-width: 1024px;
  margin: 0 auto;
  padding: ${({ theme }) => theme.spacing[3]};
  width: 100%;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[4]};
  }
  
  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    padding: ${({ theme }) => theme.spacing[6]};
  }
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    gap: ${({ theme }) => theme.spacing[4]};
    margin-bottom: ${({ theme }) => theme.spacing[6]};
    flex-wrap: nowrap;
  }
`;

const ResponsiveButton = styled(Button)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  
  .text-full {
    display: none;
  }
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[4]}`};
    
    .text-short {
      display: none;
    }
    
    .text-full {
      display: inline;
    }
  }
`;

const TitleContainer = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const Title = styled.h1`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  }
`;

const FormWrapper = styled.form`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    gap: ${({ theme }) => theme.spacing[6]};
  }
`;

const SubmitContainer = styled.div`
  display: flex;
  justify-content: center;
  padding-top: ${({ theme }) => theme.spacing[4]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    justify-content: flex-end;
  }
`;

const FullWidthButton = styled(Button)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[6]}`};
  width: 100%;
  justify-content: center;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: auto;
  }
  
  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

const SuccessCard = styled(Card)`
  margin-top: ${({ theme }) => theme.spacing[6]};
  background-color: ${({ theme }) => theme.colors.status.success}10;
  border: 1px solid ${({ theme }) => theme.colors.status.success}30;
`;

const SuccessCardContent = styled(CardContent)`
  padding: ${({ theme }) => theme.spacing[6]};
`;

const SuccessHeader = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const SuccessIcon = styled(CheckCircle)`
  width: 32px;
  height: 32px;
  color: ${({ theme }) => theme.colors.status.success};
  flex-shrink: 0;
  margin-top: 2px;
`;

const SuccessTextContainer = styled.div`
  flex: 1;
`;

const SuccessTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.status.success};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
`;

const SuccessMainMessage = styled.p`
  color: ${({ theme }) => theme.colors.status.success};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
`;

const SuccessDescription = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin: 0;
`;

const SuccessActions = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.status.success}30;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
  }
`;

const ActionButton = styled(Button)`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[4]}`};
  width: 100%;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: auto;
  }
`;

const InfoNote = styled.div`
  display: flex;
  align-items: center;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  padding: ${({ theme }) => theme.spacing[2]};
`;

export default function IncidentForm({ user }) {
  const { t } = useTranslation('safety');
  const navigate = useNavigate();
  const theme = useTheme();
  const {
    formData,
    incidentMeans,
    errors,
    isSubmitting,
    success,
    showAuthorizedOptions,
    showUnauthorizedOptions,
    
    // Field updates
    updateField,
    updateNestedField,
    toggleArrayField,
    toggleIncidentType,
    updateReporterRelationship,
    
    // Witnesses
    updateWitness,
    addWitness,
    removeWitness,
    
    // Photos
    selectedFiles,
    photoPreviewUrls,
    addPhotos,
    removePhoto,
    
    // Helpers
    getRelevantCauses,
    shouldShowCauses,
    shouldShowExposures,
    
    // Actions
    resetForNewSubmission,
    goToWebApp,
    closeWindow,
    
    // Submit
    handleSubmit
  } = useIncidentForm(user);

  // Check if user has permission to view incidents
  const canViewIncidents = user && hasPermission(user, 'VIEW_SAFETY_INCIDENTS');
  
  // Debug logging for permission check
  if (process.env.NODE_ENV === 'development') {
    console.log('🔍 IncidentForm Debug:', {
      hasUser: !!user,
      userPermissions: user?.permissions?.length || 0,
      canViewIncidents,
      userId: user?.id,
      userRole: user?.primaryRole
    });
  }

  return (
    <PageContainer>
      <Content>
        <FormContainer>
          {/* Header */}
          <Header>
            {canViewIncidents && (
              <ResponsiveButton
                $variant="secondary"
                onClick={() => navigate('/safety/incidents')}
              >
                <ArrowLeft size={16} />
                <span className="text-short">{t('incidentForm.back')}</span>
                <span className="text-full">{t('incidentForm.backToIncidents')}</span>
              </ResponsiveButton>
            )}
            
            <TitleContainer>
              <Shield size={24} color={theme.colors.status.info} />
              <Title>{t('incidentForm.reportSafetyIncident')}</Title>
            </TitleContainer>
          </Header>

          {/* A near miss in two taps, for anyone (this page is the one everyone may open):
              what could have happened, and where; the whole form below is for the rest */}
          {!success && <NearMiss />}

          {/* Error Message */}
          {errors._error && (
            <ErrorMessage>
              <AlertTriangle size={20} />
              {errors._error}
            </ErrorMessage>
          )}

          <FormWrapper onSubmit={handleSubmit}>
            {/* Only show form if not in success state */}
            {!success && (
              <>
                {/* Reporter Information */}
                <ReporterSection
                  data={{
                    reporterName: formData.reporterName,
                    reporterRelationship: formData.reporterRelationship
                  }}
                  errors={errors}
                  onChange={updateField}
                  onRelationshipChange={updateReporterRelationship}
                  disabled={isSubmitting}
                />

                {/* Basic Information */}
                <BasicInfoSection
                  data={{
                    dateOccurred: formData.dateOccurred,
                    timeOccurred: formData.timeOccurred,
                    areaDescription: formData.areaDescription,
                    location: formData.location,
                    description: formData.description,
                    immediateActions: formData.immediateActions
                  }}
                  errors={errors}
                  onChange={updateField}
                  disabled={isSubmitting}
                />

                {/* Employee Information */}
                {(incidentMeans.includes('injury') || formData.injuredPersonSameAsReporter) && (
                  <EmployeeSection
                    data={{
                      individualName: formData.individualName,
                      department: formData.department,
                      jobTitle: formData.jobTitle,
                      supervisor: formData.supervisor
                    }}
                    errors={errors}
                    onChange={updateField}
                    disabled={isSubmitting}
                    isRequired={incidentMeans.includes('injury')}
                  />
                )}

                {/* Incident Types */}
                <IncidentTypeSection
                  selectedTypes={formData.incidentTypes}
                  onToggle={toggleIncidentType}
                  error={errors.incidentTypes}
                  disabled={isSubmitting}
                />

                {/* Type-Specific Details */}
                {formData.incidentTypes.length > 0 && (
                  <TypeSpecificDetails
                    incidentTypes={formData.incidentTypes}
                    injuryDetails={formData.injuryDetails}
                    fireDetails={formData.fireDetails}
                    damageDetails={formData.damageDetails}
                    environmentalDetails={formData.environmentalDetails}
                    securityDetails={formData.securityDetails}
                    hazardDetails={formData.hazardDetails}
                    errors={errors}
                    onUpdateNested={updateNestedField}
                    onToggleArray={toggleArrayField}
                    disabled={isSubmitting}
                  />
                )}

                {/* Incident Causes */}
                {shouldShowCauses() && (
                  <IncidentCausesSection
                    causes={formData.incidentCauses.causes}
                    exposures={formData.incidentCauses.exposures}
                    relevantCauses={getRelevantCauses()}
                    incidentTypes={formData.incidentTypes}
                    onToggleCause={(cause) => toggleArrayField('incidentCauses', 'causes', cause)}
                    onToggleExposure={(exposure) => toggleArrayField('incidentCauses', 'exposures', exposure)}
                    errors={errors}
                    disabled={isSubmitting}
                    showExposures={shouldShowExposures()} 
                  />
                )}

                {/* Witnesses */}
                <WitnessSection
                  witnesses={formData.witnesses}
                  onUpdate={updateWitness}
                  onAdd={addWitness}
                  onRemove={removeWitness}
                  errors={errors}
                  disabled={isSubmitting}
                />

                {/* Photos: only when signed in (a report without signing in is text only) */}
                {user && (
                  <PhotoSection
                    selectedFiles={selectedFiles}
                    previewUrls={photoPreviewUrls}
                    onAdd={addPhotos}
                    onRemove={removePhoto}
                    error={errors.photos}
                    disabled={isSubmitting}
                  />
                )}

                {/* Submit Button */}
                <SubmitContainer>
                  {isSubmitting ? (
                    <LoadingSpinner message={t('incidentForm.submittingIncidentReport')} />
                  ) : (
                    <FullWidthButton
                      type="submit"
                      $variant="primary"
                      disabled={isSubmitting}
                    >
                      <Send size={16} />
                      {t('incidentForm.reportIncident')}
                    </FullWidthButton>
                  )}
                </SubmitContainer>
              </>
            )}
          </FormWrapper>

          {/* SUCCESS MESSAGE SECTION */}
          {success && (
            <SuccessCard data-success-section>
              <SuccessCardContent>
                <SuccessHeader>
                  <SuccessIcon />
                  <SuccessTextContainer>
                    <SuccessTitle>{t('incidentForm.reportSubmittedSuccessfully')}</SuccessTitle>
                    <SuccessMainMessage>{success}</SuccessMainMessage>
                    <SuccessDescription>
                      {t('incidentForm.thankYouForReportingThis')}
                    </SuccessDescription>
                  </SuccessTextContainer>
                </SuccessHeader>
                
                {/* Action buttons based on user type */}
                <SuccessActions>
                  {/* Authorized User Options */}
                  {showAuthorizedOptions && (
                    <>
                      <ActionButton
                        $variant="primary"
                        onClick={resetForNewSubmission}
                      >
                        <Plus size={16} />
                        {t('incidentForm.submitAnotherReport')}
                      </ActionButton>
                      <ActionButton
                        $variant="secondary"
                        onClick={goToWebApp}
                      >
                        <ExternalLink size={16} />
                        {t('incidentForm.goToWebApp')}
                      </ActionButton>
                      <ActionButton
                        $variant="outline"
                        onClick={closeWindow}
                      >
                        <X size={16} />
                        {t('incidentForm.closeWindow')}
                      </ActionButton>
                    </>
                  )}
                  
                  {/* Unauthorized User Options */}
                  {showUnauthorizedOptions && (
                    <>
                      <ActionButton
                        $variant="primary"
                        onClick={resetForNewSubmission}
                      >
                        <Plus size={16} />
                        {t('incidentForm.submitAnotherReport')}
                      </ActionButton>
                      <InfoNote>
                        {t('incidentForm.otherwiseYouMayCloseThis')}
                      </InfoNote>
                    </>
                  )}
                </SuccessActions>
              </SuccessCardContent>
            </SuccessCard>
          )}
        </FormContainer>
      </Content>
    </PageContainer>
  );
}

IncidentForm.propTypes = {
  // The person signed in; none for a report sent without signing in
  user: PropTypes.shape({
    id: PropTypes.string,
    permissions: PropTypes.arrayOf(PropTypes.string),
    primaryRole: PropTypes.oneOfType([PropTypes.string, PropTypes.object])
  })
};
