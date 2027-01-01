// client/src/components/app/common/Modal/ConfirmationModal.js
// Reusable confirmation modal for delete/destructive actions
// Based on patterns from PMAreaList delete modal and DeferModal

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import Modal from './Modal';
import { Button } from '../Button/Button';
import { AlertTriangle, Trash2, Info, CheckCircle, XCircle } from 'lucide-react';

// Modal content with constrained width for confirmation dialogs
const ConfirmModalContent = styled(Modal.Content)`
  max-width: ${({ $size }) => {
    switch ($size) {
      case 'sm': return '360px';
      case 'lg': return '500px';
      default: return '420px';
    }
  }};
`;

// Body content wrapper
const ModalBody = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

// Icon container with variant-based colors
const IconContainer = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  color: ${({ theme, $variant }) => {
    switch ($variant) {
      case 'danger': return theme.colors.status.error;
      case 'warning': return theme.colors.status.warning;
      case 'success': return theme.colors.status.success;
      case 'info': 
      default: return theme.colors.status.info;
    }
  }};
`;

// Title text
const Title = styled.h3`
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

// Message text
const Message = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  line-height: 1.5;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  }
`;

// Item name highlight (for "Delete X?" type messages)
const ItemName = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

// Warning message for destructive actions
const WarningText = styled.p`
  margin: ${({ theme }) => theme.spacing[3]} 0 0 0;
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.status.warning}15;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.status.warning};
`;

// Actions container
const ModalActions = styled.div`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  display: flex;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    flex-direction: column-reverse;
    
    button {
      width: 100%;
    }
  }
`;

// Icon map for variants
const VARIANT_ICONS = {
  danger: Trash2,
  warning: AlertTriangle,
  success: CheckCircle,
  info: Info,
  error: XCircle
};

/**
 * ConfirmationModal - Reusable modal for confirmation dialogs
 * 
 * @param {boolean} isOpen - Whether modal is visible
 * @param {function} onClose - Callback when modal is closed (cancel)
 * @param {function} onConfirm - Callback when confirmed
 * @param {string} title - Modal title
 * @param {string} message - Main message text
 * @param {string} itemName - Optional item name to highlight
 * @param {string} confirmText - Text for confirm button
 * @param {string} cancelText - Text for cancel button
 * @param {string} variant - Visual variant: 'danger' | 'warning' | 'success' | 'info'
 * @param {boolean} isLoading - Show loading state on confirm button
 * @param {string} warningMessage - Optional warning text below message
 * @param {string} size - Modal size: 'sm' | 'md' | 'lg'
 * @param {number} iconSize - Size of the icon
 */
const ConfirmationModal = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  itemName,
  confirmText,
  cancelText,
  variant = 'danger',
  isLoading = false,
  warningMessage,
  size = 'md',
  iconSize = 48,
  children,
  confirmDisabled = false
}) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  const IconComponent = VARIANT_ICONS[variant] || VARIANT_ICONS.info;

  // Map variant to button variant
  const getButtonVariant = () => {
    switch (variant) {
      case 'danger': return 'danger';
      case 'warning': return 'warning';
      case 'success': return 'success';
      default: return 'primary';
    }
  };

  return (
    <Modal.Background onClick={onClose}>
      <ConfirmModalContent $size={size} onClick={(e) => e.stopPropagation()}>
        <ModalBody>
          <IconContainer $variant={variant}>
            <IconComponent size={iconSize} />
          </IconContainer>
          
          <Title>{title || t('shared.confirmTitle')}</Title>
          
          <Message>
            {message || t('shared.confirmMessage')}
            {itemName && (
              <>
                {' '}<ItemName>"{itemName}"</ItemName>
              </>
            )}
            {message && !message.endsWith('?') && !message.endsWith('.') && '?'}
          </Message>
          
          {warningMessage && (
            <WarningText>{warningMessage}</WarningText>
          )}

          {children}
        </ModalBody>
        
        <ModalActions>
          <Button 
            $variant="outline" 
            onClick={onClose}
            disabled={isLoading}
          >
            {cancelText || t('actions.cancel')}
          </Button>
          <Button
            $variant={getButtonVariant()}
            onClick={onConfirm}
            disabled={isLoading || confirmDisabled}
          >
            {isLoading ? t('shared.processing') : (confirmText || t('actions.confirm'))}
          </Button>
        </ModalActions>
      </ConfirmModalContent>
    </Modal.Background>
  );
};

ConfirmationModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
  title: PropTypes.string,
  message: PropTypes.string,
  itemName: PropTypes.string,
  confirmText: PropTypes.string,
  cancelText: PropTypes.string,
  variant: PropTypes.oneOf(['danger', 'warning', 'success', 'info', 'error']),
  isLoading: PropTypes.bool,
  warningMessage: PropTypes.string,
  size: PropTypes.oneOf(['sm', 'md', 'lg']),
  iconSize: PropTypes.number,
  children: PropTypes.node,
  confirmDisabled: PropTypes.bool
};

export default ConfirmationModal;
