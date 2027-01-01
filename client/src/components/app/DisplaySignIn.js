// client/src/components/app/DisplaySignIn.js
// Where a wall display's link lands (/display?area=...#<token>, made in Plant Settings >
// Wall display links). It signs the display in with the link's token, no keyboard, and
// opens the wall display, narrowed to the link's area where it names one. Set as the
// browser's start page, the screen comes back by itself after a power cut. The token rides
// after the #, so it is never sent in a page request or kept in the server's log.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../utils/apiClient';

// 7. Common components
import { Content, EmptyState, LoadingSpinner, PageContainer } from './common';

/** Where the display goes once it is signed in */
export const wallAddress = (area) => `/dashboard?display=wall${/^[a-f0-9]{24}$/i.test(area || '') ? `&area=${area}` : ''}`;

function DisplaySignIn() {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const token = window.location.hash.replace(/^#/, '');
    const area = new URLSearchParams(window.location.search).get('area');
    if (!token) { setFailed(true); return undefined; }
    api.displayLinks.signIn(token)
      // (a whole reload, so the app starts signed in; the link leaves the browser's history)
      .then(() => { if (active) window.location.replace(wallAddress(area)); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  return (
    <PageContainer>
      <Content>
        {failed
          ? <EmptyState titleAs="h1" title={t('displaySignIn.failed')} message={t('displaySignIn.failedHelp')} />
          : <LoadingSpinner message={t('displaySignIn.signingIn')} />}
      </Content>
    </PageContainer>
  );
}

export default DisplaySignIn;
