// client/src/components/app/ModuleOff.js
// Shown instead of a page whose module is switched off in Plant Settings.
// ProtectedRoute redirects here as /module-off/:moduleKey.

// 1. React and React hooks
import React from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { Link, useParams } from 'react-router-dom';

// 4. Icons
import { PowerOff } from 'lucide-react';

// 5. API and utilities
import { hasPermission } from '../../utils/permissions';

// 6. Custom hooks
import { usePlantSettings } from '../../hooks';

// 7. Common components
import { PageContainer, Content, EmptyState, Button } from './common';

function ModuleOff({ user = null }) {
  const { t } = useTranslation(['common', 'admin']);
  const { moduleKey } = useParams();
  const { moduleList, aiAvailable } = usePlantSettings();
  const module = moduleList.find(m => m.key === moduleKey);
  const label = module ? t(`admin:modules.${module.key}.label`, { defaultValue: module.name }) : t('moduleOff.thisModule');
  const canManage = hasPermission(user, 'MANAGE_PLANT_SETTINGS');
  const needsKey = module?.requiresAI && !aiAvailable;

  let message = t('moduleOff.itIsTurnedOffFor');
  if (needsKey) message = t('moduleOff.itNeedsAnAiApi');
  if (!module) message = t('moduleOff.itIsNotPartOf');
  if (module && canManage && !needsKey) message += t('moduleOff.youCanTurnItOn');
  if (module && !canManage) message += t('moduleOff.askAnAdministratorIfYou');

  return (
    <PageContainer>
      <Content>
        <EmptyState icon={PowerOff} title={t('moduleOff.isOff', { label })} titleAs="h1" message={message}>
          {module && canManage && !needsKey && (
            <Button as={Link} to="/plant-settings" $variant="primary">{t('moduleOff.openPlantSettings')}</Button>
          )}
        </EmptyState>
      </Content>
    </PageContainer>
  );
}

ModuleOff.propTypes = {
  user: PropTypes.shape({ permissions: PropTypes.array })
};

export default ModuleOff;
