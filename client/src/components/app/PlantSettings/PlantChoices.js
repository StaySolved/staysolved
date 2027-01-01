// client/src/components/app/PlantSettings/PlantChoices.js
// Two choices for the whole plant, both off unless an admin turns them on: safety reports without signing in, and per-person activity stats for admins.
// Each saves as it is ticked.

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { usePlantSettings } from '../../../hooks';

// 7. Common components
import { DashboardSection, SectionTitle, ErrorMessage, SuccessMessage, CheckboxListContainer, CheckboxLabelHighlight } from '../common';

const CHOICES = ['anonymousSafetyReports', 'activityStats', 'apiTokens'];

const Text = styled.span`
  display: flex;
  flex-direction: column;
  gap: 2px;

  small {
    color: ${({ theme }) => theme.colors.neutral.text.secondary};
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  }
`;

function PlantChoices() {
  const { t } = useTranslation('admin');
  const { options, isModuleOn, refreshPlantSettings } = usePlantSettings();
  const [state, setState] = useState({ saving: false, error: '', saved: false });

  const toggle = async (key) => {
    setState({ saving: true, error: '', saved: false });
    try {
      await api.plantSettings.updateOptions({ [key]: !options?.[key] });
      await refreshPlantSettings();
      // A tick saves at once (the sections above have Save buttons), so say so
      setState({ saving: false, error: '', saved: true });
    } catch (err) {
      setState({ saving: false, error: errorMessage(err, 'admin:plantChoices.saveFailed'), saved: false });
    }
  };

  // The safety choice only matters while the Safety module is on
  const shown = CHOICES.filter(key => key !== 'anonymousSafetyReports' || isModuleOn('safety'));

  return (
    <DashboardSection>
      <SectionTitle>{t('plantChoices.title')}</SectionTitle>
      {state.error && <ErrorMessage>{state.error}</ErrorMessage>}
      {state.saved && <SuccessMessage role="status">{t('plantChoices.saved')}</SuccessMessage>}
      <CheckboxListContainer>
        {shown.map(key => (
          <CheckboxLabelHighlight key={key} $selected={options?.[key] === true}>
            <input type="checkbox" checked={options?.[key] === true} disabled={state.saving} onChange={() => toggle(key)} />
            <Text>
              <span>{t(`plantChoices.${key}.label`)}</span>
              <small>{t(`plantChoices.${key}.description`)}</small>
            </Text>
          </CheckboxLabelHighlight>
        ))}
      </CheckboxListContainer>
    </DashboardSection>
  );
}

export default PlantChoices;
