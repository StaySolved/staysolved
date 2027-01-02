// client/src/App.js 

import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import styled from 'styled-components';
import { HelmetProvider } from 'react-helmet-async';
import { AlertTriangle, WifiOff } from 'lucide-react';
import PropTypes from 'prop-types';
import { clearPermissionCache } from './utils/permissions';
import { clearApiCache } from './utils/apiUtils';
import { processUserObject } from './utils/userShape';
import { canOpenPage, startPageFor } from './utils/menus';
import { openedOnPublicPage, siteKind } from './utils/site';
import { 
  api
} from './utils/apiClient';
import websocketClient from './utils/websocketClient';
import AppThemeProvider from './components/app/common/Theme/AppThemeProvider';
import PlantLook from './components/app/common/Theme/PlantLook';
import { ActivityTrackingProvider } from './components/app/context/ActivityTrackingContext';
import { PlantSettingsProvider, usePlantSettings } from './components/app/context/PlantSettingsContext';
import { LanguageProvider } from './components/app/context/LanguageContext';
import { ConfirmProvider } from './components/app/common/Modal/ConfirmProvider';
import { SignatureProvider } from './components/app/common/Modal/SignatureProvider';
import { NoticeProvider } from './components/app/common/Notices/NoticeProvider';
import i18n from './i18n';
import { APP_NAME } from './constants/app';
import PAGES from './pages';
import IdleTimeoutWarning from './components/app/common/IdleTimeoutWarning';
import { LoadingSpinner as CommonLoadingSpinner, EmptyState, Button } from './components/app/common';
import './App.css';
// The demo site's public pages load with the app, so they show at once (no second download)
import LandingPage from './components/landing/LandingPage';
import InstallPage from './components/landing/InstallPage';
import DemoViewOnlyBanner from './components/app/DemoViewOnlyBanner';
import TestCopyBar from './components/app/TestCopyBar';
import HeldStrip from './components/app/HeldStrip';
import DemoBar from './components/app/Demo/DemoBar';
import DemoTour from './components/app/Demo/DemoTour';
import AppTour from './components/app/Tour/AppTour';
import { endAppTour } from './utils/appTour';

// The app's own pages are in pages.js, by the names the modules declare; these stand outside them
const DisplaySignIn = lazy(() => import('./components/app/DisplaySignIn'));
const TabletRegister = lazy(() => import('./components/app/TabletRegister'));
const Login = lazy(() => import('./components/app/Login'));
const Navbar = lazy(() => import('./components/app/Navbar'));
const StatusPage = lazy(() => import('./components/app/StatusPage'));

// While the app (or a page's code) loads: centred on the screen
const LoadingSpinner = ({ message = "Loading..." }) => <CommonLoadingSpinner fullScreen message={message} />;

LoadingSpinner.propTypes = {
  message: PropTypes.string
};

// The app-level error screens (crash, sign-in check failed), centred on the screen
const FullScreen = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: ${({ theme }) => theme.spacing[4]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
`;

// ============= PRODUCTION READY USER OBJECT PROCESSING =============

// ============= A PAGE ONLY THE RIGHT PEOPLE OPEN =============

/**
 * Shows a page to a person who may open it. Who may is the page's own declaration
 * (server/modules/): its module is on, and the person holds one of its permissions.
 */
const ProtectedRoute = ({ user, page, children }) => {
  const location = useLocation();
  const { isModuleOn } = usePlantSettings();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // A page of a module that is switched off in Plant Settings
  if (!isModuleOn(page.module)) {
    return <Navigate to={`/module-off/${page.module}`} replace />;
  }

  // Force password change if expired (annual policy) or never set
  if (location.pathname !== '/profile') {
    const passwordChangedAt = user.passwordChangedAt;
    const needsChange = !passwordChangedAt ||
      (new Date() - new Date(passwordChangedAt)) / (1000 * 60 * 60 * 24) >= 365;
    if (needsChange) {
      return <Navigate to="/profile" replace />;
    }
  }

  if (!canOpenPage(user, page, isModuleOn)) {
    // A demo role switch keeps the page only when the new role can see it; otherwise the board
    if (location.state?.demoSwitch) return <Navigate to="/dashboard" replace />;
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
};

ProtectedRoute.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    permissions: PropTypes.array,
    passwordChangedAt: PropTypes.string
  }),
  page: PropTypes.shape({
    module: PropTypes.string.isRequired,
    any: PropTypes.arrayOf(PropTypes.string).isRequired
  }).isRequired,
  children: PropTypes.node.isRequired
};

// ============= LAYOUT RESET WRAPPER =============

const LayoutResetWrapper = ({ children }) => {
  const location = useLocation();
  
  useEffect(() => {
    // Force layout recalculation on route change
    const forceReflow = () => {
      // Force DOM reflow by reading layout properties
      document.body.offsetHeight; // eslint-disable-line no-unused-expressions
      
      // Reset any sticky layout states
      requestAnimationFrame(() => {
        // Trigger resize event to force layout recalculation in charts/components
        window.dispatchEvent(new Event('resize'));
      });
    };
    
    // Small delay to ensure the new component has mounted
    const timeoutId = setTimeout(forceReflow, 100);

    // Each page's tab title is its heading, so tabs and history aren't all "StaySolved"
    //. A page draws its heading once its data is there, which on a slow
    // tablet is seconds after the route changes: read twice on a timer, pages that loaded
    // late kept the bare name. So the heading is also watched for a while.
    const nameTab = (orBareName = true) => {
      const heading = document.querySelector('main h1')?.textContent?.trim();
      if (!heading && !orBareName) return;
      const title = heading ? `${heading} · ${APP_NAME}` : APP_NAME;
      if (document.title !== title) document.title = title;
    };
    const titleTimers = [300, 1500].map(ms => setTimeout(nameTab, ms));
    let frame = null;
    const headingWatch = new MutationObserver(() => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = null; nameTab(false); });
    });
    headingWatch.observe(document.body, { childList: true, subtree: true, characterData: true });
    const stopWatching = setTimeout(() => headingWatch.disconnect(), 20000);
    
    return () => {
      clearTimeout(timeoutId);
      titleTimers.forEach(clearTimeout);
      clearTimeout(stopWatching);
      headingWatch.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [location.pathname]);
  
  return children;
};

LayoutResetWrapper.propTypes = {
  children: PropTypes.node.isRequired
};

// ============= AUTHENTICATED LAYOUT =============

// Lets keyboard users jump past the menu and demo bar; hidden until focused
const SkipLink = styled.a`
  position: absolute;
  left: 8px;
  top: -100px;
  z-index: ${({ theme }) => theme.zIndex.popover + 1};
  padding: 10px 16px;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.primary.main};
  color: ${({ theme }) => theme.colors.neutral.white};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};

  &:focus {
    top: 8px;
    outline: 3px solid ${({ theme }) => theme.colors.secondary.main};
    outline-offset: 2px;
  }
`;

const AuthenticatedLayout = ({ user, handleLogout, children }) => {
  return (
    <>
      <SkipLink href="#main-content">{i18n.t('nav:app.skipToContent')}</SkipLink>
      <Suspense fallback={<LoadingSpinner message={i18n.t('nav:app.loadingNavigation')} />}>
        <Navbar user={user} logout={handleLogout} />
      </Suspense>
      <DemoBar user={user} onExit={handleLogout} />
      <TestCopyBar />
      <HeldStrip user={user} />
      <DemoViewOnlyBanner />
      <LayoutResetWrapper>
        {children}
      </LayoutResetWrapper>
      <DemoTour />
      <AppTour user={user} />
    </>
  );
};

AuthenticatedLayout.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    email: PropTypes.string.isRequired,
    permissions: PropTypes.array,
    primaryRole: PropTypes.string,
    role: PropTypes.string
  }),
  handleLogout: PropTypes.func.isRequired,
  children: PropTypes.node.isRequired
};

/**
 * Activity tracking (heartbeats and the idle sign-out) for signed-in users. Off on the
 * demo site: visitors share a few accounts, and nothing there should write every few
 * seconds.
 */
/**
 * "/": the landing page when signed out, and always on the demo, so a visitor can get back
 * to the site without leaving the demo; otherwise the person's start page.
 */
const RootRoute = ({ user }) => {
  const { demoMode } = usePlantSettings();
  // (the server's tag too: the settings that say demoMode come after the sign-in check, and
  // the page a visitor is reading must not go away for them)
  if (!user || demoMode || siteKind() === 'demo') return <LandingPage />;
  return <StartRoute user={user} />;
};

/** Where a person starts: the board, or the first page the menus list for them */
const StartRoute = ({ user }) => {
  const { loaded, pages, menus, isModuleOn } = usePlantSettings();
  if (!user) return <Navigate to="/login" replace />;
  // What they may open is known once the plant's settings arrive
  if (!loaded) return <LoadingSpinner />;
  return <Navigate to={startPageFor({ pages, menus, user, isModuleOn })} replace />;
};

StartRoute.propTypes = {
  user: PropTypes.object
};

RootRoute.propTypes = {
  user: PropTypes.object
};

const ActivityTracking = ({ user, children }) => {
  const { demoMode, loaded, rules } = usePlantSettings();
  return (
    <ActivityTrackingProvider isAuthenticated={!!user && loaded && !demoMode} isDisplayAccount={!!user?.isDisplayAccount} idleMinutes={rules?.idleMinutes}>
      {children}
    </ActivityTrackingProvider>
  );
};

ActivityTracking.propTypes = {
  user: PropTypes.shape({ isDisplayAccount: PropTypes.bool }),
  children: PropTypes.node.isRequired
};

// ============= THE ROUTES =============

/**
 * The app's routes. The few that stand outside the app's pages are written here. The pages
 * come from the modules' declarations (usePlantSettings().pages): each is shown by the
 * screen of that name in pages.js, to the people its declaration allows.
 */
const AppRoutes = ({ user, updateUser, handleLogout }) => {
  const { pages, loaded, loadFailed, refreshPlantSettings } = usePlantSettings();

  const inLayout = content => (
    <AuthenticatedLayout user={user} handleLogout={handleLogout}>{content}</AuthenticatedLayout>
  );
  // "Access denied" and "Page not found": inside the normal layout when signed in
  const statusPage = kind => (user ? inLayout(<StatusPage kind={kind} signedIn />) : <StatusPage kind={kind} />);

  // Any other address. Signed out, the app's pages are not known, so sign in first.
  // Signed in, they are known once the plant's settings have arrived.
  let elsewhere = statusPage('notFound');
  if (!user) {
    elsewhere = <Navigate to="/login" replace />;
  } else if (!loaded) {
    elsewhere = <LoadingSpinner />;
  } else if (loadFailed) {
    elsewhere = (
      <FullScreen>
        <EmptyState icon={WifiOff} title={i18n.t('nav:app.settingsFailedTitle')} message={i18n.t('nav:app.settingsFailedText')}>
          <Button $variant="primary" onClick={refreshPlantSettings}>{i18n.t('nav:app.tryAgain')}</Button>
        </EmptyState>
      </FullScreen>
    );
  }

  return (
    <Suspense fallback={<LoadingSpinner message={i18n.t('nav:app.loadingApp')} />}>
      <Routes>
        <Route path="/" element={<RootRoute user={user} />} />
        <Route path="/login" element={<Login setUser={updateUser} />} />
        <Route path="/install" element={<InstallPage />} />
        {/* A wall display's link: signs it in with no keyboard, then opens the wall display */}
        <Route path="/display" element={<DisplaySignIn />} />
        {/* A shared tablet's link: makes this browser the registered tablet */}
        <Route path="/tablet" element={<TabletRegister />} />
        {/* Where signing in leads: the person's start page, once their pages are known */}
        <Route path="/start" element={<StartRoute user={user} />} />

        {user && pages.map((page) => {
          const Page = PAGES[page.page];
          return Page && (
            <Route
              key={page.path}
              path={page.path}
              element={(
                <ProtectedRoute user={user} page={page}>
                  {inLayout(<Page user={user} setUser={updateUser} />)}
                </ProtectedRoute>
              )}
            />
          );
        })}

        <Route path="/unauthorized" element={statusPage('unauthorized')} />
        <Route path="*" element={elsewhere} />
      </Routes>
    </Suspense>
  );
};

AppRoutes.propTypes = {
  user: PropTypes.object,
  updateUser: PropTypes.func.isRequired,
  handleLogout: PropTypes.func.isRequired
};

// ============= PRODUCTION ERROR BOUNDARY =============

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    clearPermissionCache();
    
    // Report to error service in production
    if (process.env.NODE_ENV === 'production' && window.reportError) {
      window.reportError(error, errorInfo);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        // Outside the app's ThemeProvider, so it brings its own
        <AppThemeProvider>
          <FullScreen>
            <EmptyState icon={AlertTriangle} title={i18n.t('nav:app.crashTitle')} message={i18n.t('nav:app.crashText')}>
              <Button $variant="primary" onClick={() => window.location.reload()}>{i18n.t('nav:app.refresh')}</Button>
              <Button
                $variant="outline"
                onClick={() => {
                  clearPermissionCache();
                  window.location.href = '/login';
                }}
              >
                {i18n.t('nav:app.goToLogin')}
              </Button>
            </EmptyState>
          </FullScreen>
        </AppThemeProvider>
      );
    }

    return this.props.children;
  }
}

ErrorBoundary.propTypes = {
  children: PropTypes.node.isRequired
};

// ============= MAIN APP COMPONENT =============

const App = () => {
  // An older version registered a worker for browser notifications. That notice is gone
  // (the plant's rules tell people now), so a browser that still holds the worker lets it go.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.getRegistrations?.()
      .then(found => found.filter(one => (one.active?.scriptURL || '').endsWith('/notification-worker.js')).forEach(one => one.unregister()))
      .catch(() => {});
  }, []);

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [authRetryCount, setAuthRetryCount] = useState(0);
  const [authRetryCountdown, setAuthRetryCountdown] = useState(0);
  // Opened on the demo site's front page or install guide: no waiting for the sign-in check
  const [publicFirst] = useState(openedOnPublicPage);
  // Someone signed in on this page already, so a slower answer to that check is an old one
  const signedInHere = useRef(false);

  // ============= USER MANAGEMENT =============

  const updateUser = useCallback((userData) => {
    if (!userData) {
      setUser(null);
      return;
    }

    try {
      const processedUser = processUserObject(userData);
      signedInHere.current = true;
      setUser(processedUser);
      
      // Clear permission cache for new user, and answers fetched as the last one
      clearPermissionCache();
      clearApiCache();
    } catch (error) {
      setUser(null);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    clearPermissionCache();
    // Answers fetched as this person are not the next one's on a shared tablet
    clearApiCache();
    // A tour under way was this person's, not the next one's on a shared tablet
    endAppTour();
    setUser(null);
    try {
      // Ends the session on the server and clears the cookies
      await api.auth.logout();
    } finally {
      // The start page: sign-in, or the role picker on the demo site
      window.location.href = '/';
    }
  }, []);

  // ============= AUTHENTICATION INITIALIZATION =============

  useEffect(() => {
    const initializeAuth = async () => {
      try {
        setLoading(true);
        setAuthError(null);

        // Check if we have any auth cookies by trying to fetch user
        const response = await api.auth.me();
        if (signedInHere.current) return;

        if (response?.data?.user) {
          updateUser(response.data.user);
        } else {
          handleLogout();
        }

      } catch (error) {
        if (signedInHere.current) return;
        // 401 errors are expected when not logged in - not an error condition
        if (error.status === 401) {
          setUser(null);
        } else {
          const isServerError = !error.status || [502, 503, 504].includes(error.status);
          setAuthError({
            message: isServerError
              ? i18n.t('nav:app.serverUnreachable')
              : error.message,
            type: isServerError ? 'server' : 'auth',
          });
        }
      } finally {
        setLoading(false);
      }
    };

    initializeAuth();
  }, [updateUser, handleLogout, authRetryCount]);

  // ============= WEBSOCKET CONNECTION =============
  
  useEffect(() => {
    if (user) {
      // Connect WebSocket when user is authenticated
      websocketClient.connect(user);
    } else {
      // Disconnect when user logs out
      websocketClient.disconnect();
    }

    // Cleanup on unmount
    return () => {
      websocketClient.disconnect();
    };
  }, [user]);

  // ============= AUTO-RETRY FOR SERVER ERRORS =============

  useEffect(() => {
    if (!authError || authError.type !== 'server') return;

    // Auto-retry up to 3 times with increasing delay (10s, 20s, 30s)
    const maxAutoRetries = 3;
    if (authRetryCount >= maxAutoRetries) return;

    const delay = (authRetryCount + 1) * 10;
    setAuthRetryCountdown(delay);

    const countdownInterval = setInterval(() => {
      setAuthRetryCountdown(prev => {
        if (prev <= 1) {
          clearInterval(countdownInterval);
          setAuthRetryCount(c => c + 1);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(countdownInterval);
  }, [authError, authRetryCount]);

  // ============= LOADING STATE =============

  if (loading && !publicFirst) {
    return (
      <AppThemeProvider>
        <LoadingSpinner message={i18n.t('nav:app.initializing')} />
      </AppThemeProvider>
    );
  }

  // ============= ERROR STATE =============

  if (authError && !user && !publicFirst) {
    const isServer = authError.type === 'server';

    return (
      <AppThemeProvider>
        <FullScreen>
          <EmptyState
            icon={isServer ? WifiOff : AlertTriangle}
            title={isServer ? i18n.t('nav:app.connectionIssue') : i18n.t('nav:app.authError')}
            message={isServer
              ? `${authError.message} ${authRetryCountdown > 0
                ? i18n.t('nav:app.retryingIn', { seconds: authRetryCountdown })
                : authRetryCount >= 3
                  ? i18n.t('nav:app.retriesExhausted')
                  : i18n.t('nav:app.retrying')}`
              : authError.message}
          >
            <Button $variant="primary" onClick={() => window.location.reload()}>
              {isServer ? i18n.t('nav:app.retryNow') : i18n.t('nav:app.tryAgain')}
            </Button>
            {!isServer && (
              <Button $variant="outline" onClick={() => { window.location.href = '/login'; }}>
                {i18n.t('nav:app.goToLogin')}
              </Button>
            )}
          </EmptyState>
        </FullScreen>
      </AppThemeProvider>
    );
  }

  // ============= MAIN APP RENDER =============

  return (
    <ErrorBoundary>
      <HelmetProvider>
        <AppThemeProvider>
            <PlantSettingsProvider isAuthenticated={!!user}>
            <PlantLook>
            <LanguageProvider user={user}>
            <NoticeProvider>
            <ConfirmProvider>
            <SignatureProvider>
            <ActivityTracking user={user}>
              <IdleTimeoutWarning />
              <Router
              future={{
                v7_startTransition: true,
                v7_relativeSplatPath: true
              }}
            >
              <div className="App">
                <AppRoutes user={user} updateUser={updateUser} handleLogout={handleLogout} />
              </div>
              </Router>
            </ActivityTracking>
            </SignatureProvider>
            </ConfirmProvider>
            </NoticeProvider>
            </LanguageProvider>
            </PlantLook>
            </PlantSettingsProvider>
        </AppThemeProvider>
      </HelmetProvider>
    </ErrorBoundary>
  );
};

export default App;