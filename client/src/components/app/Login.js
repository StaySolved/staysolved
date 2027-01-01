import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../../utils/apiClient';
import { formatLoginError } from '../../utils/apiUtils';
import i18n from '../../i18n';
import { errorMessage } from '../../i18n/errors';
import {
  PageContainer,
  Content,
  PageTitle,
  Button,
  ErrorMessage,
  SuccessMessage,
  MessageBanner,
  Input,
  Form,
  SimpleCheckbox,
  AppLogo
} from './common';
import { mixins } from '../../styles/app/theme';
import validationRules from '../../utils/validationRules';
import { startDemoTour } from '../../utils/demoTour';
import { useDemoInfo } from '../../hooks';
import TabletNames from './TabletNames';

// Where signing in leads: the app works out the person's start page once it knows their pages (App.js)
const START_PAGE = '/start';

const LoginContainer = styled.div`
  ${mixins.flexCenter};
  min-height: calc(100vh - 200px);
  padding: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    min-height: calc(100vh - 150px);
  }
`;

const StyledForm = styled(Form)`
  width: 100%;
  max-width: 400px;
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  padding: ${({ theme }) => theme.spacing[6]};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  box-shadow: ${({ theme }) => theme.shadows.lg};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[4]};
    box-shadow: none;
  }
`;

const LogoContainer = styled.div`
  ${mixins.flexCenter};
  margin-bottom: ${({ theme }) => theme.spacing[6]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-bottom: ${({ theme }) => theme.spacing[4]};
  }
`;

const InputGroup = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const StyledInput = styled(Input)`
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  height: 48px;
  padding: 0 ${({ theme }) => theme.spacing[3]};
  
  &:focus {
    box-shadow: ${({ theme }) => theme.shadows.sm};
  }
`;

const LinkContainer = styled.div`
  ${mixins.flexCenter};
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[4]};
  text-align: center;
`;

const StyledLink = styled(Link)`
  color: ${({ theme }) => theme.colors.primary.text};
  text-decoration: none;
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  transition: color ${({ theme }) => theme.transitions.base};

  &:hover {
    color: ${({ theme }) => theme.colors.primary.textSoft};
    text-decoration: underline;
  }
`;

const MessageText = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;


const HintText = styled(MessageText)`
  margin-top: ${({ theme }) => theme.spacing[2]};
  font-size: 12px;
  color: ${({ theme, $secondary }) =>
    $secondary
      ? theme.colors.neutral.text.secondary
      : theme.colors.neutral.text.hint};
`;

const SetupHint = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

function Login({ setUser }) {
  const { t } = useTranslation('nav');
  const [email, setEmail] = useState('');
  // A new install asks for the one-time code from the server's log
  const [setupCodeRequired, setSetupCodeRequired] = useState(false);
  const [setupCode, setSetupCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorDetails, setErrorDetails] = useState(null);
  const [attemptCount, setAttemptCount] = useState(0);
  const [retryCountdown, setRetryCountdown] = useState(0);
  const [rememberMe, setRememberMe] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [passwordExpired, setPasswordExpired] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  // A brand-new install with no users: create the first administrator instead of logging in
  const [firstAdmin, setFirstAdmin] = useState(false);
  const [name, setName] = useState('');
  // Where to go after this login, when not the usual page (the setup wizard after the first admin)
  const nextPath = useRef(null);
  const navigate = useNavigate();
  // The demo site's landing page signs in as a role in one click: { email, password }
  const location = useLocation();
  const demoLogin = location.state?.demoLogin;
  // Why the person is here when they didn't choose to be: the session ended under them
  // (signed out somewhere else, removed, expired) or they were idle too long. The page said
  // nothing, and on the demo it was a dead end: a visitor has no password to type.
  // (The plant's settings load after sign-in; before it, /api/demo says this is the demo.)
  const demoMode = Boolean(useDemoInfo()?.enabled);
  const signedOut = {
    session_ended: 'signIn.sessionEnded',
    idle_timeout: 'signIn.idleSignedOut'
  }[new URLSearchParams(location.search).get('reason')];
  const demoStarted = useRef(false);

  useEffect(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    setError('');

    // Show success message if redirected after password change
    const params = new URLSearchParams(window.location.search);
    if (params.get('passwordChanged') === 'true') {
      // Once, on arrival (the hook's t would rerun this effect on a language change)
      setSuccess(i18n.t('nav:signIn.passwordChanged'));
      // Clean up URL
      window.history.replaceState({}, '', '/login');
    } else {
      setSuccess('');
    }

    api.setup.status()
      .then((res) => {
        setFirstAdmin(res?.data?.needsFirstAdmin === true);
        setSetupCodeRequired(res?.data?.setupCodeRequired === true);
      })
      .catch(() => {}); // Older servers or no connection: show the normal login

    return () => {
      setIsLoading(false);
    };
  }, []);

  // Handle retry countdown for rate limiting
  useEffect(() => {
    let interval;
    if (retryCountdown > 0) {
      interval = setInterval(() => {
        setRetryCountdown(prev => {
          const newValue = prev - 1;
          if (newValue <= 0) {
            setError('');
            setErrorDetails(null);
            return 0;
          }
          return newValue;
        });
      }, 1000);
    }
    return () => {
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [retryCountdown]);

  // Create the first administrator, then sign in with the same email and password
  const handleFirstAdminSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const problem = validationRules.name(name)
      || validationRules.email(email)
      || validationRules.strongPassword(password)
      || (password !== confirmNewPassword ? t('signIn.passwordsDontMatch') : null);
    if (problem) {
      setError(problem);
      return;
    }

    setIsLoading(true);
    try {
      await api.setup.createFirstAdmin({ name: name.trim(), email, password, setupCode: setupCode.trim() });
      setFirstAdmin(false);
      nextPath.current = '/getting-started';
      await handleSubmit(e);
    } catch (err) {
      setError(errorMessage(err, 'nav:signIn.createAdminFailed'));
      setIsLoading(false);
    }
  };

  // Sign in with the form's email and password, or with `credentials` when given
  const handleSubmit = async (e, credentials = { email, password }) => {
    if (e) e.preventDefault();
    setError('');
    setSuccess('');
    setErrorDetails(null);

    // Client-side validation using existing validation rules
    // An email, or a badge or employee number for people without one
    const signInName = String(credentials.email || '').trim();
    const emailError = signInName.includes('@') ? validationRules.email(signInName) : (signInName ? null : t('signIn.needEmailOrBadge'));
    // A password has the password rule; a PIN (with a badge number) is 4 to 8 digits, which
    // the server checks: here it only has to be there
    const passwordError = signInName.includes('@')
      ? validationRules.password(credentials.password)
      : (credentials.password ? null : t('signIn.needPin'));
    if (emailError || passwordError) {
      setError(emailError || passwordError);
      return;
    }

    setIsLoading(true);
    setAttemptCount(prev => prev + 1);

    try {
      const response = await api.auth.login({ email: credentials.email, password: credentials.password, rememberMe });
      const responseData = response.data?.data || response.data;

      // Check if 2FA verification is required
      if (responseData.mfaRequired) {
        setMfaRequired(true);
        setIsLoading(false);
        return;
      }

      // Check if 2FA setup is required by role
      if (responseData.twoFactorSetupRequired) {
        // Set user in auth state so ProtectedRoute allows access to /profile
        if (responseData.user) {
          setUser(responseData.user);
        }
        setSuccess(t('signIn.twoFactorSetupRequired'));
        setIsLoading(false);
        navigate('/profile?setup2fa=true', { replace: true });
        return;
      }

      // Check if password has expired
      if (responseData.passwordExpired || responseData.mustChangePassword) {
        setPasswordExpired(true);
        setIsLoading(false);
        return;
      }

      // Extract user data from normalized response structure
      const { user } = responseData;

      // NOW set user to prevent race conditions
      setUser(user);

      setSuccess(t('signIn.success'));
      setAttemptCount(0);

      // IMMEDIATE redirect to prevent race conditions
      navigate(nextPath.current || START_PAGE, { replace: true, state: demoLogin ? { demoSwitch: true } : undefined });

    } catch (err) {
      // Handle rate limiting with countdown
      if (err.status === 429) {
        const retryAfter = err.data?.details?.retryAfter || 60;
        setRetryCountdown(parseInt(retryAfter, 10));
      }
      
      // Use the enhanced error formatting
      const formattedError = formatLoginError(err);
      setError(formattedError.message);
      setErrorDetails(formattedError);
      
      // Clear password on auth errors for security
      if (err.status === 401) {
        setPassword('');
      }
    } finally {
      setIsLoading(false);
    }
  };

  // One-click demo sign-in: once, on arrival from the landing page
  useEffect(() => {
    if (!demoLogin || demoStarted.current) return;
    demoStarted.current = true;
    // A role switch returns to its page; "Start the tour" starts it (DemoTour opens its first stop)
    if (demoLogin.next) nextPath.current = demoLogin.next;
    if (demoLogin.tour) startDemoTour();
    setEmail(demoLogin.email);
    handleSubmit(null, demoLogin);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handleSubmit is recreated every render; this runs once
  }, [demoLogin]);

  const handleMfaSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setErrorDetails(null);

    if (!mfaCode || mfaCode.length < 6) {
      setError(t('signIn.invalidCode'));
      return;
    }

    setIsLoading(true);

    try {
      const response = await api.auth.verify2FA({ code: mfaCode });
      const responseData = response.data?.data || response.data;

      const { user } = responseData;

      // The code was right, and a new password comes first
      if (responseData.passwordExpired || responseData.mustChangePassword) {
        setMfaRequired(false);
        setPasswordExpired(true);
        return;
      }

      setUser(user);
      setSuccess(t('signIn.success'));
      navigate(START_PAGE, { replace: true });

    } catch (err) {
      if (err.status === 429) {
        const retryAfter = err.data?.details?.retryAfter || 60;
        setRetryCountdown(parseInt(retryAfter, 10));
      }
      const formattedError = formatLoginError(err);
      setError(formattedError.message);
      setErrorDetails(formattedError);
      setMfaCode('');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordChangeSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setErrorDetails(null);

    if (!newPassword || newPassword.length < 8) {
      setError(t('signIn.passwordTooShort'));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError(t('signIn.passwordsDoNotMatch'));
      return;
    }
    if (newPassword === password) {
      setError(t('signIn.passwordMustDiffer'));
      return;
    }

    setIsLoading(true);
    try {
      await api.auth.changePassword({ currentPassword: password, newPassword });
      setSuccess(t('signIn.passwordChanged'));
      setPasswordExpired(false);
      setPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      const formattedError = formatLoginError(err);
      setError(formattedError.message || t('signIn.changePasswordFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  // Enhanced error display component
  const renderErrorMessage = () => {
    if (!error) return null;
    
    // Account lockouts should always be displayed as errors (red), never as warnings (green)
    const MessageComponent = ErrorMessage;
    
    return (
      <div>
        <MessageComponent>{error}</MessageComponent>
        {errorDetails?.willLockWarning && (
          <ErrorMessage style={{ marginTop: '8px', fontSize: '14px' }}>
            <AlertTriangle size={14} aria-hidden="true" /> {errorDetails.willLockWarning}
          </ErrorMessage>
        )}
      </div>
    );
  };

  return (
    <PageContainer>
      <Content>
        <LoginContainer>
          <StyledForm onSubmit={firstAdmin ? handleFirstAdminSubmit : passwordExpired ? handlePasswordChangeSubmit : mfaRequired ? handleMfaSubmit : handleSubmit}>
            <LogoContainer>
              <AppLogo size="lg" />
            </LogoContainer>

            <PageTitle>{firstAdmin ? t('signIn.welcome') : passwordExpired ? t('signIn.passwordExpiredTitle') : mfaRequired ? t('signIn.twoFactorTitle') : t('signIn.title')}</PageTitle>

            {renderErrorMessage()}
            {success && <SuccessMessage>{success}</SuccessMessage>}
            {signedOut && !error && !success && <MessageBanner $variant="info" role="status">{t(signedOut)}</MessageBanner>}
            {demoMode && !demoLogin && (
              <LinkContainer style={{ marginTop: 0, marginBottom: '16px' }}>
                <StyledLink to="/">{t('signIn.demoPickRole')}</StyledLink>
              </LinkContainer>
            )}

            {firstAdmin ? (
              <>
                <HintText style={{ marginBottom: '16px', textAlign: 'center' }}>
                  {t('signIn.firstAdminIntro')}
                </HintText>
                <InputGroup>
                  <StyledInput
                    type="text"
                    placeholder={t('signIn.yourName')}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    disabled={isLoading}
                    autoComplete="name"
                    autoFocus
                  />
                  <StyledInput
                    type="email"
                    placeholder={t('signIn.email')}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={isLoading}
                    autoComplete="email"
                  />
                  <StyledInput
                    type="password"
                    placeholder={t('signIn.password')}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    disabled={isLoading}
                    autoComplete="new-password"
                  />
                  <StyledInput
                    type="password"
                    placeholder={t('signIn.confirmPassword')}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                    disabled={isLoading}
                    autoComplete="new-password"
                  />
                  {setupCodeRequired && (
                    <>
                      <StyledInput
                        type="text"
                        aria-label={t('signIn.setupCode')}
                        placeholder={t('signIn.setupCode')}
                        value={setupCode}
                        onChange={(e) => setSetupCode(e.target.value)}
                        required
                        disabled={isLoading}
                        autoComplete="off"
                      />
                      <SetupHint>{t('signIn.setupCodeHelp')}</SetupHint>
                    </>
                  )}
                </InputGroup>

                <Button
                  type="submit"
                  disabled={isLoading || !name || !email || !password || !confirmNewPassword}
                  style={{ width: '100%', height: '48px', marginBottom: '16px', fontWeight: 600 }}
                >
                  {isLoading ? t('signIn.creating') : t('signIn.createAdmin')}
                </Button>

                <LinkContainer>
                  <HintText style={{ fontSize: '13px' }}>
                    {t('signIn.passwordRules')}
                  </HintText>
                </LinkContainer>
              </>
            ) : passwordExpired ? (
              <>
                <HintText style={{ marginBottom: '16px', textAlign: 'center' }}>
                  {t('signIn.passwordExpiredIntro')}
                </HintText>
                <InputGroup>
                  <StyledInput
                    type="password"
                    placeholder={t('signIn.newPassword')}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    disabled={isLoading}
                    autoComplete="new-password"
                    autoFocus
                  />
                  <StyledInput
                    type="password"
                    placeholder={t('signIn.confirmNewPassword')}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                    disabled={isLoading}
                    autoComplete="new-password"
                  />
                </InputGroup>

                <Button
                  type="submit"
                  disabled={isLoading || !newPassword || !confirmNewPassword}
                  style={{ width: '100%', height: '48px', marginBottom: '16px', fontWeight: 600 }}
                >
                  {isLoading ? t('signIn.changingPassword') : t('signIn.changePassword')}
                </Button>

                <LinkContainer>
                  <HintText style={{ fontSize: '13px' }}>
                    {t('signIn.passwordRules')}
                  </HintText>
                </LinkContainer>
              </>
            ) : mfaRequired ? (
              <>
                <InputGroup>
                  <StyledInput
                    type="text"
                    placeholder={t('signIn.codePlaceholder')}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    required
                    disabled={isLoading}
                    autoComplete="one-time-code"
                    autoFocus
                    inputMode="numeric"
                    maxLength={8}
                    data-testid="mfa-code-input"
                  />
                </InputGroup>

                <Button
                  type="submit"
                  disabled={isLoading || retryCountdown > 0 || mfaCode.length < 6}
                  data-testid="mfa-verify-button"
                  style={{ width: '100%', height: '48px', marginBottom: '16px', fontWeight: 600 }}
                >
                  {isLoading ? t('signIn.verifying') :
                   retryCountdown > 0 ? t('signIn.retryIn', { seconds: retryCountdown }) : t('signIn.verify')}
                </Button>

                <LinkContainer>
                  <HintText>
                    {t('signIn.codeHint')}
                  </HintText>
                  <StyledLink
                    as="button"
                    type="button"
                    onClick={() => {
                      setMfaRequired(false);
                      setMfaCode('');
                      setError('');
                      setPassword('');
                    }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    {t('signIn.backToLogin')}
                  </StyledLink>
                </LinkContainer>
              </>
            ) : (
              <>
                {/* On a shared tablet the plant registered: tap your name, then type your PIN */}
                {!demoMode && (
                  <TabletNames
                    disabled={isLoading}
                    onPick={(person) => {
                      setEmail(person.badgeNumber);
                      setPassword('');
                      document.querySelector('[data-testid="password-input"]')?.focus();
                    }}
                  />
                )}
                <InputGroup>
                  <StyledInput
                    type="text"
                    inputMode="email"
                    autoCapitalize="none"
                    aria-label={t('signIn.emailOrBadge')}
                    placeholder={t('signIn.emailOrBadge')}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={isLoading}
                    autoComplete="username"
                    data-testid="email-input"
                  />

                  <StyledInput
                    type="password"
                    placeholder={t('signIn.password')}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    disabled={isLoading}
                    autoComplete="current-password"
                    data-testid="password-input"
                  />
                </InputGroup>

                <SimpleCheckbox style={{ marginBottom: '16px' }}>
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={isLoading}
                    data-testid="remember-me-checkbox"
                  />
                  {t('signIn.keepMeLoggedIn')}
                </SimpleCheckbox>

                <Button
                  type="submit"
                  disabled={isLoading || retryCountdown > 0}
                  data-testid="login-button"
                  style={{ width: '100%', height: '48px', marginBottom: '16px', fontWeight: 600 }}
                >
                  {isLoading ? t('signIn.submitting') :
                   retryCountdown > 0 ? t('signIn.retryIn', { seconds: retryCountdown }) : t('signIn.submit')}
                </Button>

                <LinkContainer>
                  {/* There is no reset by email: an administrator sets a new password or PIN.
                      (Two links stood here, to pages the app never had.) */}
                  {(attemptCount >= 2 || errorDetails?.showForgotPassword || errorDetails?.canResend) && (
                    <HintText>{t('signIn.forgotAskAdmin')}</HintText>
                  )}
                  {errorDetails?.attemptsRemaining && errorDetails.attemptsRemaining < 5 && (
                    <HintText>
                      {t('signIn.attemptsRemaining', { count: errorDetails.attemptsRemaining })}
                    </HintText>
                  )}
                  {errorDetails?.supportContact && (
                    <HintText $secondary>
                      {t('signIn.needHelp', { contact: errorDetails.supportContact })}
                    </HintText>
                  )}
                </LinkContainer>
              </>
            )}
          </StyledForm>
        </LoginContainer>
      </Content>
    </PageContainer>
  );
}

Login.propTypes = {
  setUser: PropTypes.func.isRequired,
};

export default Login;