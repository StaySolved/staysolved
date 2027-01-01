// client/src/components/app/DemoViewOnlyBanner.js
// On the demo site, a note at the top of the pages where changes are switched off: the
// plant's setup, people and settings (server/middleware/demoLock.js refuses them).
// Without it, visitors only find out when a save fails.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { useLocation } from 'react-router-dom';

// 6. Custom hooks
import { usePlantSettings } from './context/PlantSettingsContext';

// 7. Common components
import { MessageBanner } from './common';

// Pages whose changes the demo refuses (prefixes of the app's paths)
const VIEW_ONLY_PAGES = [
  '/plant-settings', '/getting-started', '/users', '/rbac', '/compliance', '/profile',
  '/assets', '/asset-tree', '/parameters', '/issue-configuration',
  '/diagnostic-trees', '/pm/areas', '/changeovers/templates', '/admin'
];

const Banner = styled.div`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]} 0;
`;

function DemoViewOnlyBanner() {
  const { demoLocked } = usePlantSettings();
  const { pathname } = useLocation();
  const { t } = useTranslation();
  if (!demoLocked || !VIEW_ONLY_PAGES.some(page => pathname === page || pathname.startsWith(`${page}/`))) return null;
  return (
    <Banner>
      <MessageBanner $variant="info" role="status">
        {t('shared.demoViewOnly')}
      </MessageBanner>
    </Banner>
  );
}

export default DemoViewOnlyBanner;
