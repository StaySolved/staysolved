// client/src/components/app/SMED/ScheduleChangeover.js
// Schedule new changeovers with line and tooling selection

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons (lucide-react ONLY)
import { AlertTriangle } from 'lucide-react';

// 5. Utilities
import { hasPermission } from '../../../utils/permissions';

// 6. Custom hooks
import { useScheduleChangeover } from '../../../hooks';

// 7. Common components
import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  SuccessMessage,
  Button,
  DashboardSection,
  SectionHeader,
  DashboardSectionTitle,
  ModalFormContent,
  ModalFormActions,
  FormSection,
  ContextBox,
  InfoBox,
  InfoBoxContent
} from '../common';

// 8. Section Components
import {
  LineSelectionSection,
  ToolingSelectionSection,
  SchedulingSection,
  NotesSection,
  KindSection,
  NextRunSection
} from './sections';
import ChangeoverKinds from './ChangeoverKinds';

// ============= STYLED COMPONENTS =============
// Only truly unique layout components that don't exist in common

const FormContainer = styled.div`
  max-width: 800px;
  margin: 0 auto;
  width: 100%;
`;

// ============= COMPONENT =============

function ScheduleChangeover({ user }) {
  const { t } = useTranslation('smed');
  const canSchedule = hasPermission(user, 'MANAGE_SMED');

  const {
    formData,
    lines,
    availableToolings,
    kinds,
    reloadKinds,
    lineProducts,
    toTheNextRun,
    inLineNow,
    validationErrors,
    loading,
    error,
    success,
    handleChange,
    handleSubmit,
    navigateBack
  } = useScheduleChangeover();

  // ============= PERMISSION CHECK =============
  if (!canSchedule) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('scheduleChangeover.scheduleChangeover')}</PageTitle>
          <FormContainer>
            <ErrorMessage>{t('scheduleChangeover.youDoNotHavePermission')}</ErrorMessage>
            <Button $variant="outline" onClick={navigateBack}>
              {t('scheduleChangeover.backToChangeovers')}
            </Button>
          </FormContainer>
        </Content>
      </PageContainer>
    );
  }

  // ============= RENDER =============
  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('scheduleChangeover.scheduleChangeover')}</PageTitle>

        <FormContainer>
          {/* Messages */}
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {success && <SuccessMessage>{success}</SuccessMessage>}

          {/* Validation Errors */}
          {validationErrors.length > 0 && (
            <InfoBox $variant="error">
              <AlertTriangle size={16} />
              <InfoBoxContent>
                <div style={{ fontWeight: 600, marginBottom: '4px' }}>
                  {t('scheduleChangeover.pleaseFixTheFollowingErrors')}
                </div>
                <ul style={{ margin: 0, paddingLeft: '16px' }}>
                  {validationErrors.map((err, index) => (
                    <li key={index}>{err}</li>
                  ))}
                </ul>
              </InfoBoxContent>
            </InfoBox>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit}>
            <ModalFormContent>
              <DashboardSection>
                <SectionHeader>
                  <DashboardSectionTitle>{t('scheduleChangeover.changeoverDetails')}</DashboardSectionTitle>
                </SectionHeader>

                <FormSection>
                  {/* Its kind, and how long it should take */}
                  {kinds.length > 0 && (
                    <ContextBox $color="#F59E0B">
                      <KindSection
                        kinds={kinds}
                        kindId={formData.kindId}
                        targetMinutes={formData.targetMinutes}
                        onChange={handleChange}
                        disabled={loading}
                      />
                    </ContextBox>
                  )}

                  {/* Line & Tooling Selection */}
                  <ContextBox $color="#3B82F6">
                    <FormSection>
                      <LineSelectionSection
                        lineId={formData.lineId}
                        lines={lines}
                        onChange={handleChange}
                        disabled={loading}
                      />
                      <ToolingSelectionSection
                        inLineNow={inLineNow}
                        toToolingIds={formData.toToolingIds}
                        availableToolings={availableToolings}
                        lineId={formData.lineId}
                        onChange={handleChange}
                        disabled={loading}
                      />
                    </FormSection>
                  </ContextBox>

                  {/* What the line makes after it: only a changeover to the next run says so */}
                  {toTheNextRun && formData.lineId && (
                    <ContextBox $color="#0EA5E9">
                      <NextRunSection
                        products={lineProducts}
                        next={formData.next}
                        onChange={handleChange}
                        disabled={loading}
                      />
                    </ContextBox>
                  )}

                  {/* Scheduling */}
                  <ContextBox $color="#8B5CF6">
                    <SchedulingSection
                      scheduledStart={formData.scheduledStart}
                      onChange={handleChange}
                      disabled={loading}
                    />
                  </ContextBox>

                  {/* Notes */}
                  <ContextBox $color="#10B981">
                    <NotesSection
                      notes={formData.notes}
                      onChange={handleChange}
                      disabled={loading}
                    />
                  </ContextBox>
                </FormSection>
              </DashboardSection>

              {/* Form Actions */}
              <ModalFormActions>
                <Button
                  type="button"
                  $variant="outline"
                  onClick={navigateBack}
                  disabled={loading}
                >
                  {t('scheduleChangeover.cancel')}
                </Button>

                <Button
                  type="submit"
                  $variant="primary"
                  disabled={loading || validationErrors.length > 0}
                >
                  {loading ? t('scheduleChangeover.scheduling') : t('scheduleChangeover.scheduleChangeover')}
                </Button>
              </ModalFormActions>
            </ModalFormContent>
          </form>

          {/* The plant's own kinds of changeover, kept where one is picked */}
          <ChangeoverKinds kinds={kinds} onChanged={reloadKinds} />
        </FormContainer>
      </Content>
    </PageContainer>
  );
}

// ============= PROPTYPES =============
ScheduleChangeover.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    permissions: PropTypes.arrayOf(PropTypes.string).isRequired
  }).isRequired
};

export default ScheduleChangeover;
