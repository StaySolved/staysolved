// client/src/components/app/DeferModal.js

import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { usePlantTerms, useLocalName } from '../../hooks';
import Modal from './common/Modal/Modal';
import BelongsToField, { belongsToOf, belongsToFields, belongsToChanged } from './BelongsToField';
import {
  Button,
  ErrorMessage,
  InputLabel,
  CharCount,
  ButtonGroup,
  TextArea,
  // Shared modal form components
  ModalFormContent,
  FormGroup,
  ModalSelect as Select,
  TextInput,
  RequiredIndicator,
  HelperText,
  InfoBox,
  InfoBoxContent,
  ModalLoadingContainer as LoadingContainer,
  ModalTitleWithIcon,
  Spin
} from './common';
import { Loader, Calendar, AlertTriangle, Clock } from 'lucide-react';
import { api } from '../../utils/apiClient';
import { plantToday } from '../../i18n/format';
import { pressable } from '../../utils/pressable';

const IssueDeferredBox = styled(InfoBox)`
  border-left: 3px solid ${({ theme }) => theme.colors.status.error};
`;

const SuggestDateLink = styled.span`
  margin-left: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.status.info};
  cursor: pointer;
  text-decoration: underline;
`;

const DeferModal = ({ isOpen, onClose, onSubmit, isSubmitting, issueDescription, lineId = null, issue = null }) => {
  const { t } = useTranslation('issues');
  const localName = useLocalName();
  const terms = usePlantTerms();
  const [deferralData, setDeferralData] = useState({
    reason: '',
    plannedAction: '',
    targetDate: ''
  });
  // What it belongs to: its line, or what was said before
  const [belongsTo, setBelongsTo] = useState(belongsToOf(issue));
  const [error, setError] = useState('');
  
  // Dynamic options from API
  const [reasons, setReasons] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');

  // Fetch long-term reasons from API
  useEffect(() => {
    const fetchReasons = async () => {
      if (!isOpen) return;
      
      setOptionsLoading(true);
      setOptionsError('');
      
      try {
        const response = await api.longTermReasons.getAll({ activeOnly: 'true' });
        setReasons(response.data?.reasons || response.reasons || []);
      } catch (err) {
        console.error('Error fetching long-term reasons:', err);
        setOptionsError(t('defer.loadFailed'));
      } finally {
        setOptionsLoading(false);
      }
    };

    fetchReasons();
  }, [isOpen, t]);

  // Get minimum target date (today)
  // Today in the plant: the browser's UTC date refused today anywhere west of UTC
  const getMinDate = () => plantToday();

  // Get suggested target date (2 weeks from today)
  const getSuggestedDate = () => {
    const twoWeeks = new Date(`${plantToday()}T00:00:00Z`);
    twoWeeks.setUTCDate(twoWeeks.getUTCDate() + 14);
    return twoWeeks.toISOString().split('T')[0];
  };

  const handleSubmit = () => {
    setError('');

    if (!deferralData.reason) {
      setError(t('defer.needReason'));
      return;
    }

    if (!deferralData.plannedAction.trim()) {
      setError(t('defer.needAction'));
      return;
    }

    if (deferralData.plannedAction.trim().length < 10) {
      setError(t('defer.actionTooShort'));
      return;
    }

    if (!deferralData.targetDate) {
      setError(t('defer.needDate'));
      return;
    }

    // Both are YYYY-MM-DD calendar days
    if (deferralData.targetDate < plantToday()) {
      setError(t('defer.dateInPast'));
      return;
    }

    if (belongsTo.kind !== 'line' && !belongsTo.id) {
      setError(t('belongsTo.pickOne'));
      return;
    }

    onSubmit({ ...deferralData, ...(belongsToChanged(issue, belongsTo) && belongsToFields(belongsTo)) });
  };

  const plannedActionLength = deferralData.plannedAction.trim().length;
  const isNearLimit = plannedActionLength > 400;

  // Reset form when modal closes
  useEffect(() => {
    if (!isOpen) {
      setDeferralData({
        reason: '',
        plannedAction: '',
        targetDate: ''
      });
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={e => e.stopPropagation()}>
        <Modal.Header>
          <ModalTitleWithIcon>
            <Clock size={24} />
            {t('defer.title')}
          </ModalTitleWithIcon>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>

        <ModalFormContent>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {optionsError && <ErrorMessage>{optionsError}</ErrorMessage>}

          <InfoBox $variant="info">
            <Clock size={20} />
            <InfoBoxContent>
              <strong>{t('defer.whatTitle')}</strong>
              <span>
                {t('defer.whatText', { line: terms.lower.line })}
              </span>
            </InfoBoxContent>
          </InfoBox>

          {issueDescription && (
            <FormGroup>
              <InputLabel>{t('defer.issue')}</InputLabel>
              <IssueDeferredBox $variant="error">
                <InfoBoxContent>
                  <span>{issueDescription}</span>
                </InfoBoxContent>
              </IssueDeferredBox>
            </FormGroup>
          )}

          {optionsLoading ? (
            <LoadingContainer>
              <Spin><Loader size={20} /></Spin>
              {t('defer.loadingOptions')}
            </LoadingContainer>
          ) : (
            <>
              <FormGroup>
                <InputLabel htmlFor="reason">
                  {t('defer.reason')}
                  <RequiredIndicator>*</RequiredIndicator>
                </InputLabel>
                <Select
                  id="reason"
                  value={deferralData.reason}
                  onChange={e => setDeferralData(prev => ({ 
                    ...prev, 
                    reason: e.target.value 
                  }))}
                  disabled={optionsLoading}
                  required
                >
                  <option value="">{t('defer.selectReason')}</option>
                  {reasons.map(reason => (
                    <option key={reason._id} value={reason._id}>
                      {localName(reason, 'label')}
                    </option>
                  ))}
                </Select>
                {reasons.length === 0 && !optionsLoading && (
                  <HelperText $variant="error">
                    <AlertTriangle size={14} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
                    {t('defer.noReasons')}
                  </HelperText>
                )}
              </FormGroup>

              <FormGroup>
                <InputLabel htmlFor="plannedAction">
                  {t('defer.plannedAction')}
                  <RequiredIndicator>*</RequiredIndicator>
                </InputLabel>
                <TextArea
                  id="plannedAction"
                  value={deferralData.plannedAction}
                  onChange={e => setDeferralData(prev => ({ 
                    ...prev, 
                    plannedAction: e.target.value.slice(0, 500) 
                  }))}
                  placeholder={t('defer.plannedPlaceholder')}
                  maxLength={500}
                  rows={4}
                  required
                />
                <HelperText>
                  {t('defer.plannedHelp')}
                </HelperText>
                <CharCount $isNearLimit={isNearLimit}>
                  {t('defer.characters', { count: plannedActionLength, max: 500 })}
                </CharCount>
              </FormGroup>

              <FormGroup>
                <InputLabel htmlFor="targetDate">
                  <Calendar size={14} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
                  {t('defer.targetDate')}
                  <RequiredIndicator>*</RequiredIndicator>
                </InputLabel>
                <TextInput
                  id="targetDate"
                  type="date"
                  value={deferralData.targetDate}
                  onChange={e => setDeferralData(prev => ({ 
                    ...prev, 
                    targetDate: e.target.value 
                  }))}
                  min={getMinDate()}
                  required
                />
                <HelperText>
                  {t('defer.targetHelp')}
                  {!deferralData.targetDate && (
                    <SuggestDateLink
                      {...pressable(() => setDeferralData(prev => ({
                        ...prev,
                        targetDate: getSuggestedDate()
                      })))}
                    >
                      {t('defer.suggest')}
                    </SuggestDateLink>
                  )}
                </HelperText>
              </FormGroup>

              {/* What it belongs to, if not the line itself */}
              <BelongsToField lineId={lineId} issueId={issue?._id} value={belongsTo} onChange={setBelongsTo} disabled={isSubmitting} />

              <ButtonGroup>
                <Button onClick={onClose} $variant="secondary">
                  {t('common:actions.cancel')}
                </Button>
                <Button 
                  onClick={handleSubmit}
                  disabled={isSubmitting || optionsLoading || reasons.length === 0}
                >
                  {isSubmitting ? t('defer.deferring') : t('defer.submit')}
                </Button>
              </ButtonGroup>
            </>
          )}
        </ModalFormContent>
      </Modal.Content>
    </Modal.Background>
  );
};

DeferModal.propTypes = {
  // The issue being set aside and its line: what it can belong to is offered from them
  lineId: PropTypes.string,
  issue: PropTypes.shape({ _id: PropTypes.string, belongsTo: PropTypes.object }),
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  isSubmitting: PropTypes.bool,
  issueDescription: PropTypes.string
};

export default DeferModal;
