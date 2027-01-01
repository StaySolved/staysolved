// client/src/components/app/PlantSettings/ModuleSettings.js
// Plant Settings > Modules: turn modules on or off for the whole plant.
// The server sends the modules a plant is offered and refuses requests to one that is off;
// the menus and pages follow these switches. A module that was just switched on is held by
// nobody but an administrator, so "Who uses it?" follows (ModuleGrants.js).

// 1. React and React hooks
import React, { useState, useEffect, useCallback, useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { Save } from 'lucide-react';

// 5. API and utilities
import { api, ApiError } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';

// 6. Custom hooks
import { usePlantSettings } from '../../../hooks';

// 7. Common components
import {
  DashboardSection, SectionTitle,
  Button, ErrorMessage, SuccessMessage, InfoBox,
  CheckboxListContainer, CheckboxLabelHighlight, FormActions
} from '../common';

// 9. Local components
import ModuleGrants from './ModuleGrants';

// ==================== STYLED COMPONENTS ====================

const SectionIntro = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ModuleText = styled.span`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const ModuleName = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

const ModuleDescription = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ModuleList = styled(CheckboxListContainer)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

// ==================== COMPONENT ====================

function ModuleSettings({ user = null }) {
  const { t } = useTranslation('admin');
  const { modules, moduleList, aiAvailable, demoMode, refreshPlantSettings } = usePlantSettings();
  const [form, setForm] = useState(modules);
  const [status, setStatus] = useState({ saving: false, error: '', success: '' });
  // Modules just switched on whose permissions are still to be given out, one window each
  const [toGiveOut, setToGiveOut] = useState([]);
  const canGiveOut = hasPermission(user, 'MANAGE_ROLES');

  useEffect(() => { setForm(modules); }, [modules]);

  // Merlin can't be switched while no AI key is set, so leave its saved choice alone
  const isLocked = useCallback(m => m.requiresAI && !aiAvailable, [aiAvailable]);
  // The demo site never calls an AI: Merlin shows recorded answers there
  const lockedNote = demoMode
    ? t('moduleSettings.showsRecordedAnswersOnThe')
    : t('moduleSettings.needsAnAiApiKey');

  const hasChanges = useMemo(
    () => moduleList.some(m => !isLocked(m) && form[m.key] !== modules[m.key]),
    [moduleList, form, modules, isLocked]
  );

  const handleToggle = useCallback((key) => {
    setForm(prev => ({ ...prev, [key]: !prev[key] }));
    setStatus(prev => ({ ...prev, success: '', error: '' }));
  }, []);

  const handleSave = useCallback(async () => {
    const changes = moduleList
      .filter(m => !isLocked(m))
      .reduce((acc, m) => { acc[m.key] = form[m.key] === true; return acc; }, {});

    setStatus({ saving: true, error: '', success: '' });
    try {
      const switchedOn = Object.keys(changes).filter(key => changes[key] && modules[key] !== true);
      await api.plantSettings.updateModules(changes);
      await refreshPlantSettings();
      // Someone who cannot change roles is told where it is done
      const success = switchedOn.length && !canGiveOut
        ? `${t('moduleSettings.modulesSavedTheMenusUpdate')} ${t('moduleSettings.giveOutElsewhere')}`
        : t('moduleSettings.modulesSavedTheMenusUpdate');
      setStatus({ saving: false, error: '', success });
      if (canGiveOut) setToGiveOut(switchedOn);
    } catch (err) {
      setStatus({ saving: false, success: '', error: err instanceof ApiError ? err.message : t('moduleSettings.failedToSaveTheModules') });
    }
  }, [moduleList, form, modules, isLocked, refreshPlantSettings, canGiveOut, t]);

  return (
    <DashboardSection>
      <SectionTitle>{t('moduleSettings.modules')}</SectionTitle>
      <SectionIntro>
        {t('moduleSettings.turnOnWhatYourPlant')}
      </SectionIntro>

      {status.error && <ErrorMessage>{status.error}</ErrorMessage>}
      {status.success && <SuccessMessage>{status.success}</SuccessMessage>}

      <ModuleList>
        {moduleList.map(m => (
          <CheckboxLabelHighlight key={m.key} $selected={form[m.key] === true}>
            <input
              type="checkbox"
              checked={form[m.key] === true}
              disabled={status.saving || isLocked(m)}
              onChange={() => handleToggle(m.key)}
            />
            <ModuleText>
              <ModuleName>{t(`admin:modules.${m.key}.label`, { defaultValue: m.name })}</ModuleName>
              <ModuleDescription>
                {isLocked(m) ? lockedNote : t(`admin:modules.${m.key}.description`, { defaultValue: m.description })}
              </ModuleDescription>
              {/* Safety holds health information: say so before an admin switches it on */}
              {m.key === 'safety' && !isLocked(m) && (
                <ModuleDescription>{t('admin:modules.safety.healthNotice')}</ModuleDescription>
              )}
            </ModuleText>
          </CheckboxLabelHighlight>
        ))}
      </ModuleList>

      <InfoBox $variant="info">
        {t('moduleSettings.issueTrackingLinesToolingProducts')}
      </InfoBox>

      <FormActions align="flex-end">
        <Button $variant="primary" onClick={handleSave} disabled={status.saving || !hasChanges}>
          <Save size={16} /> {status.saving ? t('moduleSettings.saving') : t('moduleSettings.saveModules')}
        </Button>
      </FormActions>
      {toGiveOut.length > 0 && (
        <ModuleGrants
          key={toGiveOut[0]}
          moduleKey={toGiveOut[0]}
          onClose={() => setToGiveOut(prev => prev.slice(1))}
        />
      )}
    </DashboardSection>
  );
}

ModuleSettings.propTypes = {
  user: PropTypes.shape({ permissions: PropTypes.array })
};

export default ModuleSettings;
