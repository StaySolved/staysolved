// client/src/components/app/KaizenManagement/KaizenForm.js
// Kaizen suggestion submission form - clean and minimal design

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

// 4. Icons (lucide-react ONLY) - minimal icons only where essential
import { ArrowLeft, Send } from 'lucide-react';

// 5. Custom hooks and utilities
import { useKaizenForm } from '../../../hooks/useKaizenForm';
import { hasPermission } from '../../../utils/permissions';

// 6. Common components
import {
  PageContainer,
  Content,
  PageTitle,
  Button,
  ErrorMessage,
  ModalFormContent,
  ModalFormActions,
  InfoBox,
  InfoBoxContent
} from '../common';

// 7. Section Components
import { BasicInfoSection } from './sections/BasicInfoSection';
import { ImpactSection } from './sections/ImpactSection';
import { OutcomeSection } from './sections/OutcomeSection';

// ============= STYLED COMPONENTS =============
// Only truly unique layout components that don't exist in common

const FormContainer = styled.div`
  max-width: 800px;
  margin: 0 auto;
  width: 100%;
`;

const BackButtonContainer = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const SubmitContainer = styled.div`
  display: flex;
  justify-content: flex-end;
  padding-top: ${({ theme }) => theme.spacing[2]};
`;

// ============= COMPONENT =============

function KaizenForm({ user = null }) {
  const { t } = useTranslation('improve');
  const navigate = useNavigate();
  const {
    formData,
    errors,
    isSubmitting,
    success,
    updateField,
    isFormValid,
    resetForNewSubmission,
    handleSubmit
  } = useKaizenForm(user);

  // Check if user has permission to view kaizen list
  const canViewKaizen = user && hasPermission(user, 'VIEW_KAIZEN');

  // ============= RENDER SUCCESS STATE =============
  if (success) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('kaizenForm.submitKaizenSuggestion')}</PageTitle>
          <FormContainer>
            <InfoBox $variant="success">
              <InfoBoxContent>
                <div style={{ fontWeight: 600, marginBottom: '8px' }}>{t('kaizenForm.suggestionSubmitted')}</div>
                <div>{t('kaizenForm.thankYouForYourImprovement')}</div>
              </InfoBoxContent>
            </InfoBox>
            <ModalFormActions>
              <Button $variant="primary" onClick={resetForNewSubmission}>
                {t('kaizenForm.submitAnother')}
              </Button>
              {canViewKaizen && (
                <Button $variant="outline" onClick={() => navigate('/kaizen')}>
                  {t('kaizenForm.viewAllSuggestions')}
                </Button>
              )}
            </ModalFormActions>
          </FormContainer>
        </Content>
      </PageContainer>
    );
  }

  // ============= RENDER FORM =============
  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('kaizenForm.submitKaizenSuggestion')}</PageTitle>

        <FormContainer>
          {/* Back Button */}
          {canViewKaizen && (
            <BackButtonContainer>
              <Button $variant="outline" onClick={() => navigate('/kaizen')}>
                <ArrowLeft size={16} />
                {t('kaizenForm.backToSuggestions')}
              </Button>
            </BackButtonContainer>
          )}

          {/* Error Message */}
          {errors._error && <ErrorMessage>{errors._error}</ErrorMessage>}

          <form onSubmit={handleSubmit}>
            <ModalFormContent>
              {/* Basic Information */}
              <BasicInfoSection
                data={{
                  title: formData.title,
                  description: formData.description
                }}
                errors={errors}
                onChange={updateField}
                disabled={isSubmitting}
              />

              {/* Impact & Priority */}
              <ImpactSection
                data={{
                  impactArea: formData.impactArea,
                  priorityLevel: formData.priorityLevel
                }}
                errors={errors}
                onChange={updateField}
                disabled={isSubmitting}
              />

              {/* Expected Outcomes */}
              <OutcomeSection
                data={{
                  expectedOutcome: formData.expectedOutcome
                }}
                errors={errors}
                onChange={updateField}
                disabled={isSubmitting}
              />

              {/* Submit Button */}
              <SubmitContainer>
                <Button
                  type="submit"
                  $variant="primary"
                  disabled={isSubmitting || !isFormValid()}
                >
                  {isSubmitting ? (
                    t('kaizenForm.submitting')
                  ) : (
                    <>
                      <Send size={16} />
                      {t('kaizenForm.submitSuggestion')}
                    </>
                  )}
                </Button>
              </SubmitContainer>
            </ModalFormContent>
          </form>
        </FormContainer>
      </Content>
    </PageContainer>
  );
}

// ============= PROPTYPES =============
KaizenForm.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.array,
    primaryRole: PropTypes.string
  })
};

export default KaizenForm;
