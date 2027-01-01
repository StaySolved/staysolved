// client/src/components/app/StatusPage.js
// "Access denied" (/unauthorized) and "Page not found" (any unknown path), in the app's
// own light layout. Signed-in users see it inside the normal page with the menu bar.

// 1. React and React hooks
import { useTranslation } from 'react-i18next';
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { Link, useNavigate } from 'react-router-dom';

// 4. Icons
import { ShieldOff, MapPinOff } from 'lucide-react';

// 7. Common components
import { PageContainer, Content, EmptyState, Button } from './common';

const KINDS = {
  unauthorized: {
    icon: ShieldOff,
    title: 'shared.deniedTitle',
    message: 'shared.deniedText'
  },
  notFound: {
    icon: MapPinOff,
    title: 'shared.notFoundTitle',
    message: 'shared.notFoundText'
  }
};

function StatusPage({ kind, signedIn = false }) {
  const navigate = useNavigate();
  const { icon, title, message } = KINDS[kind];
  const { t } = useTranslation();

  return (
    <PageContainer>
      <Content>
        <EmptyState icon={icon} title={t(title)} titleAs="h1" message={t(message)}>
          <Button $variant="outline" onClick={() => navigate(-1)}>{t('shared.goBack')}</Button>
          <Button as={Link} to={signedIn ? '/dashboard' : '/'} $variant="primary">
            {signedIn ? t('shared.goDashboard') : t('shared.goHome')}
          </Button>
        </EmptyState>
      </Content>
    </PageContainer>
  );
}

StatusPage.propTypes = {
  kind: PropTypes.oneOf(Object.keys(KINDS)).isRequired,
  signedIn: PropTypes.bool
};

export default StatusPage;
