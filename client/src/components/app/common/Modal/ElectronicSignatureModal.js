// client/src/components/app/common/Modal/ElectronicSignatureModal.js
// Electronic signature modal
// Re-authenticates the user for critical operations

import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import LabelledGroup from '../Form/LabelledGroup';
import { useTranslation } from 'react-i18next';
import Modal from './Modal';
import { Button } from '../Button/Button';
import { ShieldCheck } from 'lucide-react';
import i18n from '../../../../i18n';

const SignatureContent = styled(Modal.Content)`
  max-width: 440px;
`;

const ModalBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

const IconContainer = styled.div`
  text-align: center;
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  color: ${({ theme }) => theme.colors.status.warning};
`;

const Title = styled.h3`
  margin: 0 0 ${({ theme }) => theme.spacing[1]} 0;
  text-align: center;
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const Subtitle = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing[4]} 0;
  text-align: center;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  line-height: 1.5;
`;

const FormGroup = styled(LabelledGroup)`
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const Label = styled.label`
  display: block;
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const Input = styled.input`
  width: 100%;
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  box-sizing: border-box;

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 2px ${({ theme }) => theme.colors.primary.main}20;
  }

  &:disabled {
    background: ${({ theme }) => theme.colors.neutral.background};
    cursor: not-allowed;
  }
`;

const TextArea = styled.textarea`
  width: 100%;
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  resize: vertical;
  min-height: 60px;
  box-sizing: border-box;

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const ErrorText = styled.p`
  margin: ${({ theme }) => theme.spacing[2]} 0 0 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.status.error};
`;

const ModalActions = styled.div`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  display: flex;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    flex-direction: column-reverse;
    button { width: 100%; }
  }
`;

/**
 * ElectronicSignatureModal - Re-authentication modal for critical operations
 *
 * @param {boolean} isOpen - Whether modal is visible
 * @param {function} onClose - Callback when modal is closed
 * @param {function} onConfirm - Callback with signature fields: { signature_password, signature_totp, signature_reason }
 * @param {string} title - Modal title
 * @param {string} description - Description of the action requiring signature
 * @param {boolean} requireTotp - Whether TOTP code is required (user has 2FA enabled)
 * @param {boolean} requireReason - Whether a reason field is required
 * @param {boolean} isLoading - Loading state
 * @param {string} error - Error message to display
 */
const ElectronicSignatureModal = ({
  isOpen,
  onClose,
  onConfirm,
  title = i18n.t('common:electronicSignatureModal.electronicSignatureRequired'),
  description = i18n.t('common:electronicSignatureModal.pleaseReEnterYourCredentials'),
  requireTotp = false,
  requireReason = false,
  isLoading = false,
  error = ''
}) => {
  const { t } = useTranslation('common');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [reason, setReason] = useState('');
  // Auto-show TOTP field if the server responds with a 2FA-related error
  const [showTotp, setShowTotp] = useState(requireTotp);

  // Reset form fields when modal opens
  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setTotpCode('');
      setReason('');
      setShowTotp(requireTotp);
    }
  }, [isOpen, requireTotp]);

  // Detect 2FA requirement from server error and persist the TOTP field
  useEffect(() => {
    if (!showTotp && error && /two.?factor|2fa|totp|verification code/i.test(error)) {
      setShowTotp(true);
    }
  }, [error, showTotp]);

  const needsTotp = showTotp || requireTotp;

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!password) return;
    if (needsTotp && !totpCode) return;
    if (requireReason && !reason.trim()) return;

    onConfirm({
      signature_password: password,
      signature_totp: needsTotp ? totpCode : undefined,
      signature_reason: reason || undefined
    });
  };

  const handleClose = () => {
    setPassword('');
    setTotpCode('');
    setReason('');
    setShowTotp(requireTotp);
    onClose();
  };

  return (
    <Modal.Background onClick={handleClose}>
      <SignatureContent onClick={(e) => e.stopPropagation()}>
        <form onSubmit={handleSubmit}>
          <ModalBody>
            <IconContainer>
              <ShieldCheck size={48} />
            </IconContainer>

            <Title>{title}</Title>
            <Subtitle>{description}</Subtitle>

            <FormGroup>
              <Label htmlFor="sig-password">{t('electronicSignatureModal.password')}</Label>
              <Input
                id="sig-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('electronicSignatureModal.enterYourPassword')}
                autoComplete="off"
                autoFocus
                disabled={isLoading}
                required
              />
            </FormGroup>

            {needsTotp && (
              <FormGroup>
                <Label htmlFor="sig-totp">{t('electronicSignatureModal.verificationCode')}</Label>
                <Input
                  id="sig-totp"
                  type="text"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={t('electronicSignatureModal.enter6DigitCode')}
                  autoComplete="off"
                  inputMode="numeric"
                  maxLength={6}
                  disabled={isLoading}
                  required
                />
              </FormGroup>
            )}

            {requireReason && (
              <FormGroup>
                <Label htmlFor="sig-reason">{t('electronicSignatureModal.reason')}</Label>
                <TextArea
                  id="sig-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t('electronicSignatureModal.provideAReasonForThis')}
                  disabled={isLoading}
                  maxLength={500}
                  required
                />
              </FormGroup>
            )}

            {error && <ErrorText>{error}</ErrorText>}
          </ModalBody>

          <ModalActions>
            <Button
              $variant="outline"
              type="button"
              onClick={handleClose}
              disabled={isLoading}
            >
             {t('electronicSignatureModal.cancel')}
            </Button>
            <Button
              $variant="warning"
              type="submit"
              disabled={isLoading || !password || (needsTotp && totpCode.length < 6) || (requireReason && !reason.trim())}
            >
              {isLoading ? t('electronicSignatureModal.verifying') : t('electronicSignatureModal.confirm')}
            </Button>
          </ModalActions>
        </form>
      </SignatureContent>
    </Modal.Background>
  );
};

ElectronicSignatureModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
  title: PropTypes.string,
  description: PropTypes.string,
  requireTotp: PropTypes.bool,
  requireReason: PropTypes.bool,
  isLoading: PropTypes.bool,
  error: PropTypes.string
};

export default ElectronicSignatureModal;
