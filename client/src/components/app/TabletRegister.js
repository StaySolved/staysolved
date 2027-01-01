// client/src/components/app/TabletRegister.js
// Where a shared tablet's link lands (/tablet#<token>, made in Plant Settings > Shared
// tablets): it keeps the token in this browser, which makes this the registered tablet,
// and leads to the sign-in page. The token rides after the #, so it is never sent in a
// page request.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 2. React Router
import { Link } from 'react-router-dom';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { keepTabletToken } from '../../utils/tablet';

// 7. Common components
import { Content, EmptyState, PageContainer } from './common';

function TabletRegister() {
  const { t } = useTranslation('nav');
  const [kept, setKept] = useState(null);
  useEffect(() => {
    const token = window.location.hash.replace(/^#/, '');
    const ok = /^sst_[0-9a-f]{64}$/.test(token) && keepTabletToken(token);
    // (the link leaves the address bar once it is kept)
    if (ok) window.history.replaceState(null, '', '/tablet');
    setKept(ok);
  }, []);
  if (kept === null) return null;
  return (
    <PageContainer>
      <Content>
        <EmptyState
          titleAs="h1"
          title={t(kept ? 'tablet.registered' : 'tablet.notRegistered')}
          message={t(kept ? 'tablet.registeredHelp' : 'tablet.notRegisteredHelp')}
        />
        <p><Link to="/login">{t('tablet.toSignIn')}</Link></p>
      </Content>
    </PageContainer>
  );
}

export default TabletRegister;
