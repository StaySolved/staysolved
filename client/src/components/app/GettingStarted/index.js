// client/src/components/app/GettingStarted/index.js
// Setup wizard for a new plant (/getting-started): the plant's name, timezone and
// shifts, the kind of plant it is (a starter set), its wording, and its first lines. The first administrator lands
// here after creating their account; the empty dashboard links here too.
// Every step reuses the screen that edits the same thing later (Plant Settings,
// the Lines tab), so anything skipped here can be done there at any time.

// 1. React and React hooks
import React, { useState, useEffect, useCallback } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { ArrowRight, CheckCircle2 } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';

// 6. Custom hooks
import { usePlantTerms } from '../../../hooks';

// 7. Common components
import {
  PageContainer, Content, PageTitle,
  DashboardSection, SectionTitle,
  TabList, Tab, Button, FormActions, EmptyState
} from '../common';

// 9. Local/child components
import PlantDetails from '../PlantSettings/PlantDetails';
import WordingSettings from '../PlantSettings/WordingSettings';
import ConfigFile from '../PlantSettings/ConfigFile';
import LineForm from '../LineManagement/components/LineForm';

// ==================== STYLED COMPONENTS ====================

const Intro = styled.p`
  margin: 0 auto ${({ theme }) => theme.spacing[4]};
  max-width: 640px;
  text-align: center;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const Steps = styled(TabList)`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const StepNumber = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
`;

const LineList = styled.ul`
  margin: ${({ theme }) => theme.spacing[3]} 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const LineChip = styled.li`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[3]};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const StepActions = styled(FormActions)`
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

// ==================== COMPONENT ====================

function GettingStarted({ user }) {
  const { t } = useTranslation('admin');
  const terms = usePlantTerms();
  const [step, setStep] = useState(0);
  const [lines, setLines] = useState([]);

  const STEPS = [t('gettingStarted.steps.plant'), t('gettingStarted.steps.kind'), t('gettingStarted.steps.wording'), terms.lines, t('gettingStarted.steps.done')];
  const next = useCallback(() => setStep(s => Math.min(s + 1, STEPS.length - 1)), [STEPS.length]);

  // Lines that already exist (when the wizard is opened again later)
  useEffect(() => {
    api.lines.getAll()
      .then(res => setLines((res?.data?.lines || res?.data || []).filter(m => m?.name)))
      .catch(() => {});
  }, []);

  const handleLineAdded = useCallback((data) => {
    const line = data?.line || data;
    if (line?.name) setLines(prev => [...prev, line]);
  }, []);

  const canManageLines = hasPermission(user, 'MANAGE_LINES');

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('gettingStarted.setUpYourPlant')}</PageTitle>
        <Intro>
          {t('gettingStarted.threeShortStepsYouCan')}
        </Intro>

        <Steps role="tablist">
          {STEPS.map((label, i) => (
            <Tab key={label} type="button" role="tab" $active={step === i} aria-selected={step === i} onClick={() => setStep(i)}>
              <StepNumber>{i + 1}</StepNumber> {label}
            </Tab>
          ))}
        </Steps>

        {step === 0 && <PlantDetails onSaved={next} saveLabel={t('gettingStarted.saveAndContinue')} />}

        {/* The kind of plant: a starter set, set beside the plant and brought in, or skipped */}
        {step === 1 && (
          <>
            <ConfigFile user={user} startersOnly onDone={next} />
            <StepActions align="flex-end">
              <Button $variant="outline" onClick={next}>{t('gettingStarted.skipForNow')} <ArrowRight size={16} /></Button>
            </StepActions>
          </>
        )}

        {step === 2 && <WordingSettings onSaved={next} saveLabel={t('gettingStarted.saveAndContinue')} />}

        {step === 3 && (
          <DashboardSection>
            <SectionTitle>{t('gettingStarted.your', { lines: terms.lower.lines })}</SectionTitle>
            {canManageLines ? (
              <LineForm onLineAdded={handleLineAdded} />
            ) : (
              <p>{t('gettingStarted.askSomeoneWhoCanManage', { lines: terms.lower.lines })}</p>
            )}
            {lines.length > 0 && (
              <LineList aria-label={t('gettingStarted.added', { lines: terms.lines })}>
                {lines.map(m => (
                  <LineChip key={m._id || m.name}>
                    <CheckCircle2 size={14} /> {m.name}
                  </LineChip>
                ))}
              </LineList>
            )}
            <StepActions align="flex-end">
              <Button $variant="primary" onClick={next}>
                {lines.length > 0 ? t('gettingStarted.continue') : t('gettingStarted.skipForNow')} <ArrowRight size={16} />
              </Button>
            </StepActions>
          </DashboardSection>
        )}

        {step === 4 && (
          <EmptyState
            icon={CheckCircle2}
            title={t('gettingStarted.yourPlantIsReady')}
            message={t('gettingStarted.addPeopleAndTheirRoles', { lines: terms.lower.lines })}
          >
            <Button as={Link} to="/users" $variant="outline">{t('gettingStarted.addPeople')}</Button>
            <Button as={Link} to="/dashboard" $variant="primary">{t('gettingStarted.goToTheDashboard')}</Button>
          </EmptyState>
        )}
      </Content>
    </PageContainer>
  );
}

GettingStarted.propTypes = {
  user: PropTypes.object.isRequired
};

export default GettingStarted;
