// client/src/components/app/PLCMonitoring/components/GatewayModal.js
// Gateway Create/Edit Modal

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { Loader, Save, Server } from 'lucide-react';

import { api } from '../../../../utils/apiClient';

import Modal from '../../common/Modal/Modal';
import {
  Button,
  ButtonGroup,
  ErrorMessage,
  FormGroup,
  ModalInputLabel as InputLabel,
  ModalSelect as Select,
  RequiredIndicator,
  HelperText,
  Spin
} from '../../common';
import i18n from '../../../../i18n';
import { errorMessage } from '../../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================

const FormInput = styled.input`
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  transition: border-color ${({ theme }) => theme.transitions.fast};

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }
`;

const FormTextarea = styled.textarea`
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  resize: vertical;
  min-height: 80px;
  transition: border-color ${({ theme }) => theme.transitions.fast};

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }
`;

const TwoColumnGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: 1fr;
  }
`;

const SectionTitle = styled.h4`
  margin: ${({ theme }) => `${theme.spacing[4]} 0 ${theme.spacing[3]}`};
  padding-bottom: ${({ theme }) => theme.spacing[2]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const ToggleContainer = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const ToggleSwitch = styled.label`
  position: relative;
  display: inline-block;
  width: 48px;
  height: 24px;

  input {
    opacity: 0;
    width: 0;
    height: 0;
  }

  span {
    position: absolute;
    cursor: pointer;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background-color: ${({ theme }) => theme.colors.neutral.border.main};
    transition: 0.3s;
    border-radius: 24px;

    &:before {
      position: absolute;
      content: "";
      height: 18px;
      width: 18px;
      left: 3px;
      bottom: 3px;
      background-color: ${({ theme }) => theme.colors.neutral.background.light};
      transition: 0.3s;
      border-radius: 50%;
    }
  }

  input:checked + span {
    background-color: ${({ theme }) => theme.colors.primary.main};
  }

  input:checked + span:before {
    transform: translateX(24px);
  }
`;

const ToggleLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ==================== CONSTANTS ====================

const INITIAL_FORM_STATE = {
  name: '',
  endpoint: '',
  description: '',
  security: {
    mode: 'SignAndEncrypt',
    policy: 'Basic256Sha256'
  },
  monitoring: {
    pollingInterval: 1000,
    useSubscriptions: true
  },
  isActive: true
};

const SECURITY_MODES = [
  { value: 'None', get label() { return i18n.t('plc:gatewayModal.noneNotRecommended'); } },
  { value: 'Sign', get label() { return i18n.t('plc:gatewayModal.sign'); } },
  { value: 'SignAndEncrypt', get label() { return i18n.t('plc:gatewayModal.signEncryptRecommended'); } }
];

const SECURITY_POLICIES = [
  { value: 'None', get label() { return i18n.t('plc:gatewayModal.none'); } },
  { value: 'Basic256Sha256', get label() { return i18n.t('plc:gatewayModal.basic256sha256'); } },
  { value: 'Aes128_Sha256_RsaOaep', get label() { return i18n.t('plc:gatewayModal.aes128Sha256Rsaoaep'); } },
  { value: 'Aes256_Sha256_RsaPss', get label() { return i18n.t('plc:gatewayModal.aes256Sha256Rsapss'); } }
];

// ==================== COMPONENT ====================

function GatewayModal({ isOpen, onClose, onSuccess, gateway }) {
  const { t } = useTranslation('plc');
  // State
  const [formData, setFormData] = useState(INITIAL_FORM_STATE);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isEditing = Boolean(gateway);

  // Initialize form when gateway changes
  useEffect(() => {
    if (gateway) {
      setFormData({
        name: gateway.name || '',
        endpoint: gateway.endpoint || '',
        description: gateway.description || '',
        security: {
          mode: gateway.security?.mode || 'SignAndEncrypt',
          policy: gateway.security?.policy || 'Basic256Sha256'
        },
        monitoring: {
          pollingInterval: gateway.monitoring?.pollingInterval || 1000,
          useSubscriptions: gateway.monitoring?.useSubscriptions ?? true
        },
        isActive: gateway.isActive !== false
      });
    } else {
      setFormData(INITIAL_FORM_STATE);
    }
    setError('');
  }, [gateway, isOpen]);

  // Handlers
  const handleInputChange = useCallback((e) => {
    const { name, value, type, checked } = e.target;
    
    if (name.includes('.')) {
      const [parent, child] = name.split('.');
      setFormData(prev => ({
        ...prev,
        [parent]: {
          ...prev[parent],
          [child]: type === 'checkbox' ? checked : 
                   type === 'number' ? parseInt(value) || 0 : value
        }
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: type === 'checkbox' ? checked : value
      }));
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    setError('');

    // Validation
    if (!formData.name.trim()) {
      setError(t('gatewayModal.gatewayNameIsRequired'));
      return;
    }

    if (!formData.endpoint.trim()) {
      setError(t('gatewayModal.opcUaEndpointIsRequired'));
      return;
    }

    // Validate endpoint format
    const endpointRegex = /^opc\.tcp:\/\/.+:\d+$/;
    if (!endpointRegex.test(formData.endpoint)) {
      setError(t('gatewayModal.endpointMustBeInFormat'));
      return;
    }

    setSubmitting(true);

    try {
      if (isEditing) {
        await api.plc.gateways.update(gateway._id, formData);
        onSuccess?.(t('gatewayModal.gatewayUpdatedSuccessfully', { name: formData.name }));
      } else {
        await api.plc.gateways.create(formData);
        onSuccess?.(t('gatewayModal.gatewayCreatedSuccessfully', { name: formData.name }));
      }
    } catch (err) {
      setError(errorMessage(err, 'plc:gatewayModal.failedToSaveGateway'));
    } finally {
      setSubmitting(false);
    }
  }, [formData, isEditing, gateway, onSuccess, t]);

  if (!isOpen) return null;

  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={e => e.stopPropagation()} style={{ maxWidth: '600px' }}>
        <Modal.Header>
          <Modal.Title>
            <Server size={20} style={{ marginRight: 8 }} />
            {isEditing ? t('gatewayModal.editGateway') : t('gatewayModal.addGateway')}
          </Modal.Title>
          <Modal.CloseButton onClick={onClose} />
        </Modal.Header>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        {/* Basic Information */}
        <FormGroup>
          <InputLabel>
            {t('gatewayModal.gatewayName')} <RequiredIndicator>*</RequiredIndicator>
          </InputLabel>
          <FormInput
            name="name"
            value={formData.name}
            onChange={handleInputChange}
            placeholder={t('gatewayModal.eGGatewayPc1')}
          />
          <HelperText>{t('gatewayModal.aDescriptiveNameForThis')}</HelperText>
        </FormGroup>

        <FormGroup>
          <InputLabel>
            {t('gatewayModal.opcUaEndpoint')} <RequiredIndicator>*</RequiredIndicator>
          </InputLabel>
          <FormInput
            name="endpoint"
            value={formData.endpoint}
            onChange={handleInputChange}
            placeholder={t('gatewayModal.opcTcp1921681')}
          />
          <HelperText>{t('gatewayModal.theOpcUaServerEndpoint')}</HelperText>
        </FormGroup>

        <FormGroup>
          <InputLabel>{t('gatewayModal.description')}</InputLabel>
          <FormTextarea
            name="description"
            value={formData.description}
            onChange={handleInputChange}
            placeholder={t('gatewayModal.optionalDescriptionOfThisGateway')}
          />
        </FormGroup>

        {/* Security Settings */}
        <SectionTitle>{t('gatewayModal.securitySettings')}</SectionTitle>
        <TwoColumnGrid>
          <FormGroup>
            <InputLabel>{t('gatewayModal.securityMode')}</InputLabel>
            <Select
              name="security.mode"
              value={formData.security.mode}
              onChange={handleInputChange}
            >
              {SECURITY_MODES.map(mode => (
                <option key={mode.value} value={mode.value}>{mode.label}</option>
              ))}
            </Select>
          </FormGroup>

          <FormGroup>
            <InputLabel>{t('gatewayModal.securityPolicy')}</InputLabel>
            <Select
              name="security.policy"
              value={formData.security.policy}
              onChange={handleInputChange}
              disabled={formData.security.mode === 'None'}
            >
              {SECURITY_POLICIES.map(policy => (
                <option key={policy.value} value={policy.value}>{policy.label}</option>
              ))}
            </Select>
          </FormGroup>
        </TwoColumnGrid>

        {/* Monitoring Settings */}
        <SectionTitle>{t('gatewayModal.monitoringSettings')}</SectionTitle>
        <TwoColumnGrid>
          <FormGroup>
            <InputLabel>{t('gatewayModal.pollingIntervalMs')}</InputLabel>
            <FormInput
              type="number"
              name="monitoring.pollingInterval"
              value={formData.monitoring.pollingInterval}
              onChange={handleInputChange}
              min={100}
              max={10000}
            />
            <HelperText>{t('gatewayModal.n10010000Ms')}</HelperText>
          </FormGroup>

          <FormGroup>
            <InputLabel>{t('gatewayModal.useSubscriptions')}</InputLabel>
            <ToggleContainer>
              <ToggleSwitch>
                <input
                  type="checkbox"
                  name="monitoring.useSubscriptions"
                  checked={formData.monitoring.useSubscriptions}
                  onChange={handleInputChange}
                />
                <span />
              </ToggleSwitch>
              <ToggleLabel>
                {formData.monitoring.useSubscriptions ? t('gatewayModal.enabledRecommended') : t('gatewayModal.disabled')}
              </ToggleLabel>
            </ToggleContainer>
            <HelperText style={{ marginTop: 8 }}>
              {t('gatewayModal.useOpcUaSubscriptionsFor')}
            </HelperText>
          </FormGroup>
        </TwoColumnGrid>

        {/* Active Status */}
        <SectionTitle>{t('gatewayModal.status')}</SectionTitle>
        <FormGroup>
          <ToggleContainer>
            <ToggleSwitch>
              <input
                type="checkbox"
                name="isActive"
                checked={formData.isActive}
                onChange={handleInputChange}
              />
              <span />
            </ToggleSwitch>
            <ToggleLabel>
              {formData.isActive ? t('gatewayModal.activeGatewayWillConnect') : t('gatewayModal.inactiveGatewayDisabled')}
            </ToggleLabel>
          </ToggleContainer>
        </FormGroup>

        {/* Actions */}
        <ButtonGroup style={{ marginTop: 24 }}>
          <Button $variant="secondary" onClick={onClose} disabled={submitting}>
            {t('gatewayModal.cancel')}
          </Button>
          <Button $variant="primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? (
              <>
                <Spin><Loader size={16} /></Spin>
                {isEditing ? t('gatewayModal.saving') : t('gatewayModal.creating')}
              </>
            ) : (
              <>
                <Save size={16} />
                {isEditing ? t('gatewayModal.saveChanges') : t('gatewayModal.createGateway')}
              </>
            )}
          </Button>
        </ButtonGroup>
      </Modal.Content>
    </Modal.Background>
  );
}

GatewayModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSuccess: PropTypes.func,
  gateway: PropTypes.object
};

export default GatewayModal;
