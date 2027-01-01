// client/src/components/app/PLCMonitoring/components/SignalModal.js
// Signal Create/Edit Modal

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { Loader, Save, Radio } from 'lucide-react';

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
import { useProblemsCache } from '../../../../hooks/useProblemsCache';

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

const GroupInputWrapper = styled.div`
  position: relative;
`;

const GroupSuggestions = styled.div`
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-top: none;
  border-radius: 0 0 ${({ theme }) => theme.borderRadius.base} ${({ theme }) => theme.borderRadius.base};
  max-height: 150px;
  overflow-y: auto;
  z-index: 10;
`;

const GroupSuggestionItem = styled.div`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

// ==================== CONSTANTS ====================

// The values are the server's names for the types (models/PLCSignal.js). The form used to
// send its own names (Boolean, Float...), which the server refuses, so no signal could be created.
const DATA_TYPES = [
  { value: 'BOOL', get label() { return i18n.t('plc:signalModal.booleanTrueFalse'); } },
  { value: 'INT', get label() { return i18n.t('plc:signalModal.int16Integer'); } },
  { value: 'DINT', get label() { return i18n.t('plc:signalModal.int32Integer'); } },
  { value: 'UINT', get label() { return i18n.t('plc:signalModal.uint16UnsignedInteger'); } },
  { value: 'UDINT', get label() { return i18n.t('plc:signalModal.uint32UnsignedInteger'); } },
  { value: 'REAL', get label() { return i18n.t('plc:signalModal.floatDecimal'); } },
  { value: 'LREAL', get label() { return i18n.t('plc:signalModal.doubleDecimal'); } },
  { value: 'STRING', get label() { return i18n.t('plc:signalModal.stringText'); } }
];

const INITIAL_FORM_STATE = {
  gateway: '',
  nodeId: '',
  name: '',
  description: '',
  dataType: 'BOOL',
  unit: '',
  group: '',
  monitoring: {
    isEnabled: true,
    recordHistory: true,
    historyRetentionDays: 30
  },
  // Its limits, and the call it opens once it has been outside them a while (server: services/plcCallService.js)
  alerts: { enabled: false, lowLimit: '', highLimit: '', triggerOnValue: '', callAfterMinutes: '', problem: '' }
};

// The form's alert settings as the server keeps them
const alertsToSend = alerts => ({
  enabled: alerts.enabled === true,
  lowLimit: alerts.lowLimit === '' ? null : Number(alerts.lowLimit),
  highLimit: alerts.highLimit === '' ? null : Number(alerts.highLimit),
  triggerOnValue: alerts.triggerOnValue === '' ? null : alerts.triggerOnValue === 'true',
  callAfterSeconds: alerts.callAfterMinutes === '' ? null : Math.round(Number(alerts.callAfterMinutes) * 60),
  problem: alerts.problem || null
});

// ==================== COMPONENT ====================

function SignalModal({ isOpen, onClose, onSuccess, signal, gateways = [], existingGroups = [] }) {
  const { t } = useTranslation('plc');
  // State
  const [formData, setFormData] = useState(INITIAL_FORM_STATE);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showGroupSuggestions, setShowGroupSuggestions] = useState(false);

  const isEditing = Boolean(signal);
  // The plant's problems, for the call a signal opens
  const { problems } = useProblemsCache();
  const setAlert = changes => setFormData(prev => ({ ...prev, alerts: { ...prev.alerts, ...changes } }));

  // Filtered group suggestions
  const filteredGroups = existingGroups.filter(
    g => g.toLowerCase().includes(formData.group.toLowerCase()) && g !== formData.group
  );

  // Initialize form when signal changes
  useEffect(() => {
    if (signal) {
      setFormData({
        gateway: signal.gateway?._id || '',
        nodeId: signal.nodeId || '',
        name: signal.name || '',
        description: signal.description || '',
        dataType: signal.dataType || 'BOOL',
        unit: signal.unit || '',
        group: signal.group || '',
        monitoring: {
          isEnabled: signal.monitoring?.isEnabled ?? true,
          recordHistory: signal.monitoring?.recordHistory ?? true,
          historyRetentionDays: signal.monitoring?.historyRetentionDays || 30
        },
        alerts: {
          enabled: signal.alerts?.enabled === true,
          lowLimit: signal.alerts?.lowLimit ?? '',
          highLimit: signal.alerts?.highLimit ?? '',
          triggerOnValue: signal.alerts?.triggerOnValue === true ? 'true' : signal.alerts?.triggerOnValue === false ? 'false' : '',
          callAfterMinutes: signal.alerts?.callAfterSeconds != null ? String(signal.alerts.callAfterSeconds / 60) : '',
          problem: signal.alerts?.problem ? String(signal.alerts.problem) : ''
        }
      });
    } else {
      setFormData({
        ...INITIAL_FORM_STATE,
        gateway: gateways.length === 1 ? gateways[0]._id : ''
      });
    }
    setError('');
  }, [signal, isOpen, gateways]);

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

  const handleGroupSelect = useCallback((group) => {
    setFormData(prev => ({ ...prev, group }));
    setShowGroupSuggestions(false);
  }, []);

  const handleSubmit = useCallback(async () => {
    setError('');

    // Validation
    if (!formData.gateway) {
      setError(t('signalModal.pleaseSelectAGateway'));
      return;
    }

    if (!formData.nodeId.trim()) {
      setError(t('signalModal.opcUaNodeIdIs'));
      return;
    }

    if (!formData.name.trim()) {
      setError(t('signalModal.signalNameIsRequired'));
      return;
    }

    setSubmitting(true);

    try {
      if (isEditing) {
        // For editing, we only send allowed update fields
        const updateData = {
          name: formData.name,
          description: formData.description,
          dataType: formData.dataType,
          unit: formData.unit,
          group: formData.group,
          monitoring: formData.monitoring,
          alerts: alertsToSend(formData.alerts)
        };
        await api.plc.signals.update(signal._id, updateData);
        onSuccess?.(t('signalModal.signalUpdatedSuccessfully', { name: formData.name }));
      } else {
        await api.plc.signals.create({ ...formData, alerts: alertsToSend(formData.alerts) });
        onSuccess?.(t('signalModal.signalCreatedSuccessfully', { name: formData.name }));
      }
    } catch (err) {
      setError(errorMessage(err, 'plc:signalModal.failedToSaveSignal'));
    } finally {
      setSubmitting(false);
    }
  }, [formData, isEditing, signal, onSuccess, t]);

  if (!isOpen) return null;

  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={e => e.stopPropagation()} style={{ maxWidth: '600px' }}>
        <Modal.Header>
          <Modal.Title>
            <Radio size={20} style={{ marginRight: 8 }} />
            {isEditing ? t('signalModal.editSignal') : t('signalModal.addSignal')}
          </Modal.Title>
          <Modal.CloseButton onClick={onClose} />
        </Modal.Header>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        {/* Basic Information */}
        <FormGroup>
          <InputLabel>
            {t('signalModal.gateway')} <RequiredIndicator>*</RequiredIndicator>
          </InputLabel>
          <Select
            name="gateway"
            value={formData.gateway}
            onChange={handleInputChange}
            disabled={isEditing}
          >
            <option value="">{t('signalModal.selectGateway')}</option>
            {gateways.map(gw => (
              <option key={gw._id} value={gw._id}>{gw.name}</option>
            ))}
          </Select>
          {isEditing && (
            <HelperText>{t('signalModal.gatewayCannotBeChangedAfter')}</HelperText>
          )}
        </FormGroup>

        <FormGroup>
          <InputLabel>
            {t('signalModal.opcUaNodeId')} <RequiredIndicator>*</RequiredIndicator>
          </InputLabel>
          <FormInput
            name="nodeId"
            value={formData.nodeId}
            onChange={handleInputChange}
            placeholder={t('signalModal.ns4SGvlSafetydoor')}
            disabled={isEditing}
          />
          <HelperText>
            {t('signalModal.theOpcUaNodeIdentifier')}
          </HelperText>
        </FormGroup>

        <FormGroup>
          <InputLabel>
            {t('signalModal.signalName')} <RequiredIndicator>*</RequiredIndicator>
          </InputLabel>
          <FormInput
            name="name"
            value={formData.name}
            onChange={handleInputChange}
            placeholder={t('signalModal.eGSafetyDoorSensor')}
          />
          <HelperText>{t('signalModal.aUserFriendlyNameFor')}</HelperText>
        </FormGroup>

        <FormGroup>
          <InputLabel>{t('signalModal.description')}</InputLabel>
          <FormTextarea
            name="description"
            value={formData.description}
            onChange={handleInputChange}
            placeholder={t('signalModal.optionalDescription')}
          />
        </FormGroup>

        <TwoColumnGrid>
          <FormGroup>
            <InputLabel>{t('signalModal.dataType')}</InputLabel>
            <Select
              name="dataType"
              value={formData.dataType}
              onChange={handleInputChange}
            >
              {DATA_TYPES.map(dt => (
                <option key={dt.value} value={dt.value}>{dt.label}</option>
              ))}
            </Select>
          </FormGroup>

          <FormGroup>
            <InputLabel>{t('signalModal.unit')}</InputLabel>
            <FormInput
              name="unit"
              value={formData.unit}
              onChange={handleInputChange}
              placeholder={t('signalModal.eGCPsiRpm')}
            />
          </FormGroup>
        </TwoColumnGrid>

        <FormGroup>
          <InputLabel>{t('signalModal.group')}</InputLabel>
          <GroupInputWrapper>
            <FormInput
              name="group"
              value={formData.group}
              onChange={handleInputChange}
              onFocus={() => setShowGroupSuggestions(true)}
              onBlur={() => setTimeout(() => setShowGroupSuggestions(false), 150)}
              placeholder={t('signalModal.eGSafetySensorsMotors')}
            />
            {showGroupSuggestions && filteredGroups.length > 0 && (
              <GroupSuggestions>
                {filteredGroups.map(group => (
                  <GroupSuggestionItem 
                    key={group} 
                    onMouseDown={() => handleGroupSelect(group)}
                  >
                    {group}
                  </GroupSuggestionItem>
                ))}
              </GroupSuggestions>
            )}
          </GroupInputWrapper>
          <HelperText>{t('signalModal.groupSignalsForEasierOrganization')}</HelperText>
        </FormGroup>

        {/* Monitoring Settings */}
        <SectionTitle>{t('signalModal.monitoringSettings')}</SectionTitle>
        
        <FormGroup>
          <ToggleContainer>
            <ToggleSwitch>
              <input
                type="checkbox"
                name="monitoring.isEnabled"
                checked={formData.monitoring.isEnabled}
                onChange={handleInputChange}
              />
              <span />
            </ToggleSwitch>
            <ToggleLabel>
              {formData.monitoring.isEnabled ? t('signalModal.monitoringEnabled') : t('signalModal.monitoringDisabled')}
            </ToggleLabel>
          </ToggleContainer>
        </FormGroup>

        <FormGroup>
          <ToggleContainer>
            <ToggleSwitch>
              <input
                type="checkbox"
                name="monitoring.recordHistory"
                checked={formData.monitoring.recordHistory}
                onChange={handleInputChange}
              />
              <span />
            </ToggleSwitch>
            <ToggleLabel>
              {formData.monitoring.recordHistory ? t('signalModal.recordHistory') : t('signalModal.noHistoryRecording')}
            </ToggleLabel>
          </ToggleContainer>
        </FormGroup>

        {formData.monitoring.recordHistory && (
          <FormGroup>
            <InputLabel>{t('signalModal.historyRetentionDays')}</InputLabel>
            <FormInput
              type="number"
              name="monitoring.historyRetentionDays"
              value={formData.monitoring.historyRetentionDays}
              onChange={handleInputChange}
              min={1}
              max={365}
            />
            <HelperText>{t('signalModal.howLongToKeepSignal')}</HelperText>
          </FormGroup>
        )}

        {/* Its limits, and the call it opens once it has been outside them a while */}
        <FormGroup>
          <ToggleContainer>
            <ToggleSwitch>
              <input type="checkbox" checked={formData.alerts.enabled} onChange={e => setAlert({ enabled: e.target.checked })} aria-label={t('signalModal.limitsOn')} />
              <span />
            </ToggleSwitch>
            <ToggleLabel>{t('signalModal.limitsOn')}</ToggleLabel>
          </ToggleContainer>
        </FormGroup>
        {formData.alerts.enabled && (
          <div data-testid="signal-limits">
            {formData.dataType === 'BOOL' ? (
              <FormGroup>
                <InputLabel htmlFor="signal-trigger">{t('signalModal.triggerOn')}</InputLabel>
                <Select id="signal-trigger" value={formData.alerts.triggerOnValue} onChange={e => setAlert({ triggerOnValue: e.target.value })}>
                  <option value="">{t('signalModal.pick')}</option>
                  <option value="true">{t('signalModal.whenTrue')}</option>
                  <option value="false">{t('signalModal.whenFalse')}</option>
                </Select>
              </FormGroup>
            ) : (
              <>
                <FormGroup>
                  <InputLabel htmlFor="signal-low">{t('signalModal.lowLimit')}</InputLabel>
                  <FormInput id="signal-low" type="number" step="any" value={formData.alerts.lowLimit} onChange={e => setAlert({ lowLimit: e.target.value })} />
                </FormGroup>
                <FormGroup>
                  <InputLabel htmlFor="signal-high">{t('signalModal.highLimit')}</InputLabel>
                  <FormInput id="signal-high" type="number" step="any" value={formData.alerts.highLimit} onChange={e => setAlert({ highLimit: e.target.value })} />
                </FormGroup>
              </>
            )}
            <FormGroup>
              <InputLabel htmlFor="signal-call-after">{t('signalModal.callAfter')}</InputLabel>
              <FormInput id="signal-call-after" type="number" min={0} step="any" value={formData.alerts.callAfterMinutes} onChange={e => setAlert({ callAfterMinutes: e.target.value })} />
              <HelperText>{t('signalModal.callAfterHelp')}</HelperText>
            </FormGroup>
            {formData.alerts.callAfterMinutes !== '' && (
              <FormGroup>
                <InputLabel htmlFor="signal-problem">{t('signalModal.callFor')}</InputLabel>
                <Select id="signal-problem" value={formData.alerts.problem} onChange={e => setAlert({ problem: e.target.value })}>
                  <option value="">{t('signalModal.inWords')}</option>
                  {problems.filter(problem => problem.isActive !== false).map(problem => <option key={problem._id} value={problem._id}>{problem.problemName}</option>)}
                </Select>
              </FormGroup>
            )}
          </div>
        )}

        {/* Actions */}
        <ButtonGroup style={{ marginTop: 24 }}>
          <Button $variant="secondary" onClick={onClose} disabled={submitting}>
            {t('signalModal.cancel')}
          </Button>
          <Button $variant="primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? (
              <>
                <Spin><Loader size={16} /></Spin>
                {isEditing ? t('signalModal.saving') : t('signalModal.creating')}
              </>
            ) : (
              <>
                <Save size={16} />
                {isEditing ? t('signalModal.saveChanges') : t('signalModal.createSignal')}
              </>
            )}
          </Button>
        </ButtonGroup>
      </Modal.Content>
    </Modal.Background>
  );
}

SignalModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSuccess: PropTypes.func,
  signal: PropTypes.object,
  gateways: PropTypes.array,
  existingGroups: PropTypes.array
};

export default SignalModal;
