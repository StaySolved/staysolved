// client/src/components/app/TestCopyBar.js
// On a test copy of a plant's install (the server's config/testCopy.js, TEST_COPY=true): a
// strip on every page that says so, and that nothing is sent outside from it.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';

// 6. Custom hooks
import { usePlantSettings } from './context/PlantSettingsContext';

// 7. Common components
import { MessageBanner } from './common';

const Strip = styled.div`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]} 0;
`;

function TestCopyBar() {
  const { testCopy } = usePlantSettings();
  const { t } = useTranslation();
  if (!testCopy) return null;
  return (
    <Strip data-testid="test-copy">
      <MessageBanner $variant="warning" role="status">{t('shared.testCopy')}</MessageBanner>
    </Strip>
  );
}

export default TestCopyBar;
