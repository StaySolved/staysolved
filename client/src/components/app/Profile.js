// client/src/components/app/Profile.js

import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '../../utils/apiClient';
import { mixins } from '../../styles/app/theme';
import { User, Lock, Eye, EyeOff, Shield } from 'lucide-react';
import { getUserPrimaryRoleName } from '../../utils/permissions';
import validationRules from '../../utils/validationRules';
import {
  PageContainer,
  Content,
  DashboardContainer,
  LoadingContainer,
  SectionHeader,
  DashboardSectionTitle,
  MessageBanner,
  FieldGroup,
  FieldLabel,
  FieldValue,
  Button,
  Input,
  VisuallyHidden
} from './common';
import { APP_NAME } from '../../constants/app';
import MerlinMemory from './MerlinMemory';
import i18n from '../../i18n';

// Profile-specific styled components

const ProfileCard = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.md};
  max-width: 1000px;
  margin: 0 auto ${({ theme }) => theme.spacing[6]};
  
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin-bottom: ${({ theme }) => theme.spacing[4]};
    border-radius: ${({ theme }) => theme.borderRadius.base};
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    border-radius: ${({ theme }) => theme.borderRadius.lg};
  }
`;

const ProfileHeader = styled.div`
  background-color: ${({ theme }) => theme.colors.primary.main};
  padding: ${({ theme }) => `${theme.spacing[4]} ${theme.spacing[6]}`};
  border-radius: ${({ theme }) => `${theme.borderRadius.base} ${theme.borderRadius.base} 0 0`};
  ${mixins.flexCenter};
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    border-radius: ${({ theme }) => `${theme.borderRadius.lg} ${theme.borderRadius.lg} 0 0`};
  }
`;


const UserName = styled.h2`
  color: ${({ theme }) => theme.colors.neutral.white};
  font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0;
  text-align: center;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  }
`;

const UserRole = styled.span`
  color: ${({ theme }) => theme.colors.neutral.white};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  opacity: 0.9;
  text-align: center;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

const ProfileContent = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: 1fr 1fr;
    padding: ${({ theme }) => theme.spacing[5]};
    gap: ${({ theme }) => theme.spacing[5]};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const ProfileColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const ProfileSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ErrorContainer = styled.div`
  ${mixins.flexCenter};
  min-height: 400px;
  color: ${({ theme }) => theme.colors.status.error};
  text-align: center;
  padding: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    min-height: 250px;
    padding: ${({ theme }) => theme.spacing[3]};
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  }
`;

const PasswordFormContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const PasswordInputWrapper = styled.div`
  position: relative;
`;

const PasswordInput = styled(Input)`
  height: 44px;
  padding: 0 ${({ theme }) => theme.spacing[3]};
  padding-right: 44px;
`;

const PasswordToggle = styled.button`
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};

  &:hover {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
`;

const PasswordActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

const PasswordRequirements = styled.ul`
  margin: 0;
  padding-left: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  line-height: 1.6;
`;

// Helper functions
const NO_AGE = { expired: false, warning: false, daysUntilExpiry: 0, daysSinceChange: 0 };

const getPasswordAge = (passwordChangedAt) => {
  if (!passwordChangedAt) return { expired: true, warning: false, daysUntilExpiry: 0, daysSinceChange: 0 };
  const changedDate = new Date(passwordChangedAt);
  const now = new Date();
  const daysSinceChange = Math.floor((now - changedDate) / (1000 * 60 * 60 * 24));
  const daysUntilExpiry = 365 - daysSinceChange;
  return {
    expired: daysUntilExpiry <= 0,
    warning: daysUntilExpiry > 0 && daysUntilExpiry <= 15,
    daysUntilExpiry,
    daysSinceChange
  };
};

const formatDate = (dateString) => {
  if (!dateString) return i18n.t('admin:profile.notAvailable');
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return i18n.t('admin:profile.invalidDate');
  return date.toLocaleDateString(i18n.language, {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
};

const Profile = ({ user, setUser }) => {
  const { t } = useTranslation('admin');
  const theme = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const securitySectionRef = useRef(null);
  const setup2faRequired = searchParams.get('setup2fa') === 'true';

  // Password change state
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  // 2FA state
  const [show2FASetup, setShow2FASetup] = useState(false);
  const [qrCode, setQrCode] = useState(null);
  const [manualEntryKey, setManualEntryKey] = useState(null);
  const [setupCode, setSetupCode] = useState('');
  const [backupCodes, setBackupCodes] = useState(null);
  const [twoFALoading, setTwoFALoading] = useState(false);
  const [twoFAError, setTwoFAError] = useState('');
  const [showDisable2FA, setShowDisable2FA] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [showDisabledHint, setShowDisabledHint] = useState(false);

  // A PIN is reset by an administrator, never by the person, and has no age to warn about
  const signsInWithPin = Boolean(user?.badgeNumber && !user?.email);
  const passwordAge = signsInWithPin ? NO_AGE : getPasswordAge(user?.passwordChangedAt);

  // Auto-expand password form when password is expired
  useEffect(() => {
    if (passwordAge.expired) {
      setShowPasswordForm(true);
    }
  }, [passwordAge.expired]);

  // Auto-scroll to security section and trigger 2FA setup when redirected from login
  useEffect(() => {
    if (setup2faRequired && !user?.twoFactorEnabled) {
      // Small delay to ensure the DOM has rendered
      const timer = setTimeout(() => {
        securitySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [setup2faRequired, user?.twoFactorEnabled]);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordError('');

    const validationError = validationRules.strongPassword(newPassword);
    if (validationError) {
      setPasswordError(validationError);
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError(t('profile.newPasswordsDoNotMatch'));
      return;
    }

    setPasswordLoading(true);
    try {
      await api.auth.changePassword({ currentPassword, newPassword });
      // All refresh tokens are cleared server-side after password change.
      // Redirect to login immediately to avoid stale token errors from background API calls.
      window.location.href = '/login?passwordChanged=true';
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : t('profile.failedToChangePassword'));
      setPasswordLoading(false);
    }
  };

  // 2FA handlers
  const handleSetup2FA = async () => {
    setTwoFAError('');
    setTwoFALoading(true);
    try {
      const response = await api.auth.setup2FA();
      const data = response.data?.data || response.data;
      setQrCode(data.qrCode);
      setManualEntryKey(data.manualEntryKey);
      setShow2FASetup(true);
    } catch (err) {
      setTwoFAError(err instanceof ApiError ? err.message : t('profile.failedToStart2faSetup'));
    } finally {
      setTwoFALoading(false);
    }
  };

  const handleVerifySetup2FA = async (e) => {
    e.preventDefault();
    if (!setupCode || setupCode.length !== 6) {
      setTwoFAError(t('profile.pleaseEnterThe6Digit'));
      return;
    }
    setTwoFAError('');
    setTwoFALoading(true);
    try {
      const response = await api.auth.verifySetup2FA({ code: setupCode });
      const data = response.data?.data || response.data;
      setTwoFAError('');
      setBackupCodes(data.backupCodes);
      setShow2FASetup(false);
      if (setUser && user) {
        setUser({ ...user, twoFactorEnabled: true });
      }
    } catch (err) {
      setTwoFAError(err instanceof ApiError ? err.message : t('profile.verificationFailed'));
    } finally {
      setTwoFALoading(false);
    }
  };

  const handleDisable2FA = async (e) => {
    e.preventDefault();
    if (!disablePassword) {
      setTwoFAError(t('profile.passwordIsRequired'));
      return;
    }
    setTwoFAError('');
    setTwoFALoading(true);
    try {
      await api.auth.disable2FA({ password: disablePassword });
      setShow2FASetup(false);
      setShowDisable2FA(false);
      setQrCode(null);
      setManualEntryKey(null);
      setSetupCode('');
      setBackupCodes(null);
      setDisablePassword('');
      setShowDisabledHint(true);
      if (setUser && user) {
        setUser({ ...user, twoFactorEnabled: false });
      }
    } catch (err) {
      setTwoFAError(err instanceof ApiError ? err.message : t('profile.failedToDisable2fa'));
    } finally {
      setTwoFALoading(false);
    }
  };

  const handleClose2FASetup = () => {
    setShow2FASetup(false);
    setQrCode(null);
    setManualEntryKey(null);
    setSetupCode('');
    setBackupCodes(null);
    setTwoFAError('');
    // Clear the setup2fa query param after successful setup
    if (searchParams.has('setup2fa')) {
      searchParams.delete('setup2fa');
      setSearchParams(searchParams, { replace: true });
    }
  };

  // Loading state
  if (!user) {
    return (
      <PageContainer>
        <Content>
          <LoadingContainer>{t('profile.loadingProfileData')}</LoadingContainer>
        </Content>
      </PageContainer>
    );
  }

  // Error state
  if (!user.name) {
    return (
      <PageContainer>
        <Content>
          <ErrorContainer>{t('profile.unableToLoadProfileInformation')}</ErrorContainer>
        </Content>
      </PageContainer>
    );
  }

  const primaryRoleName = getUserPrimaryRoleName(user);

  return (
    <PageContainer>
      <Content>
        <DashboardContainer>
          {/* The page's heading, for screen readers and the browser tab; the card shows the name */}
          <VisuallyHidden as="h1">{t('nav:menu.profile')}</VisuallyHidden>
          <ProfileCard>
            <ProfileHeader>
              <UserName>{user.name}</UserName>
              <UserRole>{primaryRoleName}</UserRole>
            </ProfileHeader>

            <ProfileContent>
              {/* Left Column: Basic Info + Security */}
              <ProfileColumn>
                <ProfileSection>
                  <SectionHeader $withBorder>
                    <User size={20} />
                    <DashboardSectionTitle>{t('profile.basicInformation')}</DashboardSectionTitle>
                  </SectionHeader>
                  {/* A person signs in with an email, or with a badge number and a PIN */}
                  <FieldGroup>
                    <FieldLabel>{signsInWithPin ? t('userManagement.badgeNumber') : t('profile.emailAddress')}</FieldLabel>
                    <FieldValue>{signsInWithPin ? user.badgeNumber : user.email}</FieldValue>
                  </FieldGroup>
                  <FieldGroup>
                    <FieldLabel>{t('profile.memberSince')}</FieldLabel>
                    <FieldValue>{formatDate(user.createdAt)}</FieldValue>
                  </FieldGroup>
                  {user.lastLoginAt && (
                    <FieldGroup>
                      <FieldLabel>{t('profile.lastLogin')}</FieldLabel>
                      <FieldValue>{formatDate(user.lastLoginAt)}</FieldValue>
                    </FieldGroup>
                  )}
                </ProfileSection>

                <ProfileSection ref={securitySectionRef}>
                <SectionHeader $withBorder>
                  <Lock size={20} />
                  <DashboardSectionTitle>{t('profile.security')}</DashboardSectionTitle>
                </SectionHeader>

                {setup2faRequired && !user.twoFactorEnabled && (
                  <MessageBanner $variant="warning">
                    {t('profile.yourRoleRequiresTwoFactor')}
                  </MessageBanner>
                )}

                {passwordAge.expired && (
                  <MessageBanner $variant="error">
                    {t('profile.yourPasswordHasExpiredPlease')}
                  </MessageBanner>
                )}
                {passwordAge.warning && (
                  <MessageBanner $variant="warning">
                    {t('profile.passwordExpiresIn', { count: passwordAge.daysUntilExpiry })}
                  </MessageBanner>
                )}

                {signsInWithPin ? (
                  <FieldGroup>
                    <FieldLabel>{t('userManagement.pin')}</FieldLabel>
                    <FieldValue>{t('profile.pinByAdministrator')}</FieldValue>
                  </FieldGroup>
                ) : (
                  <div>
                    <FieldGroup>
                      <FieldLabel>{t('profile.lastPasswordChange')}</FieldLabel>
                      <FieldValue>
                        {user.passwordChangedAt ? formatDate(user.passwordChangedAt) : t('profile.never')}
                      </FieldValue>
                    </FieldGroup>

                    {!showPasswordForm && (
                      <Button
                        onClick={() => setShowPasswordForm(true)}
                        style={{ marginTop: '8px' }}
                      >
                        {t('profile.changePassword')}
                      </Button>
                    )}
                  </div>
                )}

                {showPasswordForm && (
                  <PasswordFormContainer>
                    {passwordError && (
                      <MessageBanner $variant="error">{passwordError}</MessageBanner>
                    )}
                    <form onSubmit={handlePasswordChange}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div>
                          <FieldLabel>{t('profile.currentPassword')}</FieldLabel>
                          <PasswordInputWrapper>
                            <PasswordInput
                              type={showCurrentPassword ? 'text' : 'password'}
                              value={currentPassword}
                              onChange={(e) => setCurrentPassword(e.target.value)}
                              placeholder={t('profile.enterCurrentPassword')}
                              disabled={passwordLoading}
                              required
                            />
                            <PasswordToggle type="button" onClick={() => setShowCurrentPassword(!showCurrentPassword)} tabIndex={-1}>
                              {showCurrentPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                            </PasswordToggle>
                          </PasswordInputWrapper>
                        </div>
                        <div>
                          <FieldLabel>{t('profile.newPassword')}</FieldLabel>
                          <PasswordInputWrapper>
                            <PasswordInput
                              type={showNewPassword ? 'text' : 'password'}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder={t('profile.enterNewPassword')}
                              disabled={passwordLoading}
                              required
                            />
                            <PasswordToggle type="button" onClick={() => setShowNewPassword(!showNewPassword)} tabIndex={-1}>
                              {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                            </PasswordToggle>
                          </PasswordInputWrapper>
                          <PasswordRequirements>
                            <li>{t('profile.atLeast8Characters')}</li>
                            <li>{t('profile.oneUppercaseAndOneLowercase')}</li>
                            <li>{t('profile.oneNumberAndOneSpecial')}</li>
                          </PasswordRequirements>
                        </div>
                        <div>
                          <FieldLabel>{t('profile.confirmNewPassword')}</FieldLabel>
                          <PasswordInputWrapper>
                            <PasswordInput
                              type={showConfirmPassword ? 'text' : 'password'}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder={t('profile.confirmNewPassword2')}
                              disabled={passwordLoading}
                              required
                            />
                            <PasswordToggle type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} tabIndex={-1}>
                              {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                            </PasswordToggle>
                          </PasswordInputWrapper>
                        </div>
                        <PasswordActions>
                          <Button type="submit" disabled={passwordLoading}>
                            {passwordLoading ? t('profile.changing') : t('profile.updatePassword')}
                          </Button>
                          {!passwordAge.expired && (
                            <Button
                              type="button"
                              onClick={() => {
                                setShowPasswordForm(false);
                                setPasswordError('');
                                setCurrentPassword('');
                                setNewPassword('');
                                setConfirmPassword('');
                              }}
                              style={{ background: 'transparent', color: 'inherit', border: `1px solid ${theme.colors.neutral.border.light}` }}
                            >
                              {t('profile.cancel')}
                            </Button>
                          )}
                        </PasswordActions>
                      </div>
                    </form>
                  </PasswordFormContainer>
                )}

                {/* Two-Factor Authentication */}
                <div style={{ marginTop: '20px', paddingTop: '20px', borderTop: `1px solid ${theme.colors.neutral.border.light}` }}>
                  <SectionHeader>
                    <Shield size={18} />
                    <DashboardSectionTitle style={{ fontSize: 'inherit' }}>
                      {t('profile.twoFactorAuthentication')}
                    </DashboardSectionTitle>
                  </SectionHeader>

                  {twoFAError && <MessageBanner $variant="error">{twoFAError}</MessageBanner>}

                  {/* Backup codes display (shown once after successful setup) */}
                  {backupCodes && (
                    <PasswordFormContainer>
                      <MessageBanner $variant="warning">
                        {t('profile.saveTheseBackupCodesIn')}
                      </MessageBanner>
                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '8px',
                        fontFamily: 'monospace',
                        fontSize: '14px',
                        padding: '12px',
                        backgroundColor: theme.colors.neutral.background.dark,
                        borderRadius: theme.borderRadius.base
                      }}>
                        {backupCodes.map((code, i) => (
                          <div key={i}>{code}</div>
                        ))}
                      </div>
                      <Button onClick={handleClose2FASetup} style={{ marginTop: '12px' }}>
                        {t('profile.iHaveSavedMyBackup')}
                      </Button>
                    </PasswordFormContainer>
                  )}

                  {/* Enable 2FA flow */}
                  {!user.twoFactorEnabled && !backupCodes && (
                    <>
                      {showDisabledHint && (
                        <MessageBanner $variant="info" style={{ marginTop: '8px' }}>
                          {t('profile.rememberToRemoveTheOld', { aPP_NAME: APP_NAME })}
                        </MessageBanner>
                      )}
                      {!show2FASetup ? (
                        <Button
                          onClick={handleSetup2FA}
                          disabled={twoFALoading}
                          style={{ marginTop: '8px' }}
                        >
                          {twoFALoading ? t('profile.settingUp') : t('profile.enableTwoFactorAuthentication')}
                        </Button>
                      ) : (
                        <PasswordFormContainer>
                          {qrCode && (
                            <div style={{ textAlign: 'center' }}>
                              <img
                                src={qrCode}
                                alt={t('profile.scanThisQrCodeWith')}
                                style={{ width: '200px', height: '200px' }}
                              />
                              <div style={{
                                marginTop: '8px',
                                fontSize: '12px',
                                color: theme.colors.neutral.text.secondary
                              }}>
                                {t('profile.scanWithGoogleAuthenticatorMicrosoft')}
                              </div>
                            </div>
                          )}
                          {manualEntryKey && (
                            <FieldGroup>
                              <FieldLabel>{t('profile.manualEntryKey')}</FieldLabel>
                              <FieldValue style={{ fontFamily: 'monospace', fontSize: '13px', wordBreak: 'break-all' }}>
                                {manualEntryKey}
                              </FieldValue>
                            </FieldGroup>
                          )}
                          <form onSubmit={handleVerifySetup2FA}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                              <div>
                                <FieldLabel>{t('profile.verificationCode')}</FieldLabel>
                                <PasswordInput
                                  type="text"
                                  value={setupCode}
                                  onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                  placeholder={t('profile.enter6DigitCode')}
                                  disabled={twoFALoading}
                                  required
                                  autoComplete="one-time-code"
                                  inputMode="numeric"
                                  maxLength={6}
                                />
                              </div>
                              <PasswordActions>
                                <Button type="submit" disabled={twoFALoading || setupCode.length !== 6}>
                                  {twoFALoading ? t('profile.verifying') : t('profile.verifyEnable')}
                                </Button>
                                <Button
                                  type="button"
                                  onClick={handleClose2FASetup}
                                  style={{ background: 'transparent', color: 'inherit', border: `1px solid ${theme.colors.neutral.border.light}` }}
                                >
                                  {t('profile.cancel')}
                                </Button>
                              </PasswordActions>
                            </div>
                          </form>
                        </PasswordFormContainer>
                      )}
                    </>
                  )}

                  {/* Disable 2FA flow */}
                  {user.twoFactorEnabled && !backupCodes && (
                    <>
                      {!showDisable2FA ? (
                        <Button
                          onClick={() => setShowDisable2FA(true)}
                          style={{
                            marginTop: '8px',
                            background: 'transparent',
                            color: theme.colors.status.error,
                            border: `1px solid ${theme.colors.status.error}`
                          }}
                        >
                          {t('profile.disableTwoFactorAuthentication')}
                        </Button>
                      ) : (
                        <PasswordFormContainer>
                          <form onSubmit={handleDisable2FA}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                              <div>
                                <FieldLabel>{t('profile.confirmPassword')}</FieldLabel>
                                <PasswordInputWrapper>
                                  <PasswordInput
                                    type="password"
                                    value={disablePassword}
                                    onChange={(e) => setDisablePassword(e.target.value)}
                                    placeholder={t('profile.enterYourPasswordToConfirm')}
                                    disabled={twoFALoading}
                                    required
                                  />
                                </PasswordInputWrapper>
                              </div>
                              <PasswordActions>
                                <Button
                                  type="submit"
                                  disabled={twoFALoading || !disablePassword}
                                  style={{ backgroundColor: theme.colors.status.error }}
                                >
                                  {twoFALoading ? t('profile.disabling') : t('profile.confirmDisable')}
                                </Button>
                                <Button
                                  type="button"
                                  onClick={() => { setShowDisable2FA(false); setDisablePassword(''); setTwoFAError(''); }}
                                  style={{ background: 'transparent', color: 'inherit', border: `1px solid ${theme.colors.neutral.border.light}` }}
                                >
                                  {t('profile.cancel')}
                                </Button>
                              </PasswordActions>
                            </div>
                          </form>
                        </PasswordFormContainer>
                      )}
                    </>
                  )}
                </div>
              </ProfileSection>
              </ProfileColumn>

              {/* Right Column */}
              <ProfileColumn>
                <ProfileSection>
                  <MerlinMemory />
                </ProfileSection>
              </ProfileColumn>
            </ProfileContent>
          </ProfileCard>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
};

Profile.propTypes = {
  user: PropTypes.shape({
    name: PropTypes.string.isRequired,
    // A person who signs in with a badge and PIN has no email
    email: PropTypes.string,
    badgeNumber: PropTypes.string,
    twoFactorEnabled: PropTypes.bool,
    isActive: PropTypes.bool,
    isVerified: PropTypes.bool,
    createdAt: PropTypes.string,
    lastLoginAt: PropTypes.string,
    primaryRole: PropTypes.oneOfType([
      PropTypes.string,
      PropTypes.shape({
        id: PropTypes.string,
        name: PropTypes.string,
        key: PropTypes.string,
        level: PropTypes.number
      })
    ]),
    permissions: PropTypes.arrayOf(PropTypes.string),
    allPermissions: PropTypes.arrayOf(PropTypes.string),
    role: PropTypes.string,
    department: PropTypes.string,
    joinDate: PropTypes.string,
    passwordChangedAt: PropTypes.string
  }).isRequired,
  setUser: PropTypes.func
};

export default Profile;
