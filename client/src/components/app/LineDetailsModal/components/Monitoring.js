// client/src/components/app/LineDetailsModal/components/Monitoring.js
// "Fix applied, watching it": after a fix a technician can keep the issue open and watch
// whether it holds. MonitoringInfo shows what is being watched; MonitoringControls starts
// the watch and ends it ("fix confirmed" or "it didn't work").

import React, { useState, useCallback } from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation, Trans } from 'react-i18next';

import { CheckCircle, Eye, XCircle } from 'lucide-react';

import { formatDate } from '../../../../i18n/format';

import { useMonitoring } from '../../../../hooks';

import {
  Button,
  ButtonGroup,
  ActionButton,
  FormSection,
  FormGroup,
  CustomInput,
  ModalSelect,
  ErrorMessage
} from '../../common';

import { ButtonIcon } from './ButtonIcon';

// Monitoring badge inline with status
const MonitoringBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background: ${({ theme }) => `${theme.colors.status.info}15`};
  color: ${({ theme }) => theme.colors.status.info};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  margin-left: ${({ theme }) => theme.spacing[2]};
`;

// Monitoring info box
const MonitoringInfoBox = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => `${theme.colors.status.info}08`};
  border-left: 3px solid ${({ theme }) => theme.colors.status.info};
  border-radius: 0 6px 6px 0;
  margin-top: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const MonitoringDetail = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  color: ${({ theme, $isOverdue }) => $isOverdue
    ? theme.colors.status.error
    : theme.colors.neutral.text.secondary};

  strong {
    color: ${({ theme, $isOverdue }) => $isOverdue
      ? theme.colors.status.error
      : theme.colors.neutral.text.primary};
  }
`;

// ==================== WHAT IS BEING WATCHED ====================

export function MonitoringInfo({ monitoring }) {
  const { t } = useTranslation('issues');

  if (!monitoring?.isMonitoring) return null;

  const appliedAt = monitoring.appliedAt
    ? formatDate(monitoring.appliedAt, 'dateTime')
    : null;
  const expectedTime = monitoring.expectedConfirmationTime
    ? new Date(monitoring.expectedConfirmationTime)
    : null;
  const isOverdue = expectedTime && expectedTime < new Date();

  return (
    <>
      <div>
        <MonitoringBadge>
          <Eye size={12} />
          {t('list.monitoring')}
        </MonitoringBadge>
      </div>

      <MonitoringInfoBox>
        <MonitoringDetail>
          <Trans t={t} i18nKey="monitoring.fixApplied" values={{ fix: monitoring.fixApplied }} components={{ strong: <strong /> }} />
        </MonitoringDetail>
        {appliedAt && (
          <MonitoringDetail>
            <Trans t={t} i18nKey="monitoring.applied" values={{ time: appliedAt }} components={{ strong: <strong /> }} />
          </MonitoringDetail>
        )}
        {expectedTime && (
          <MonitoringDetail $isOverdue={isOverdue}>
            <Trans t={t} i18nKey="monitoring.expected" values={{ time: formatDate(expectedTime, 'dateTime') }} components={{ strong: <strong /> }} />
            {isOverdue && t('monitoring.overdue')}
          </MonitoringDetail>
        )}
      </MonitoringInfoBox>
    </>
  );
}

MonitoringInfo.propTypes = {
  monitoring: PropTypes.object
};

// ==================== START AND END THE WATCH ====================

export function MonitoringControls({ lineId, issue, user, onUpdate }) {
  const monitoringHook = useMonitoring({
    lineId,
    issueId: issue._id,
    user,
    onUpdate
  });
  const { t } = useTranslation('issues');

  const [fixApplied, setFixApplied] = useState('');
  const [expectedMinutes, setExpectedMinutes] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [ineffectiveReason, setIneffectiveReason] = useState('');
  const [showIneffective, setShowIneffective] = useState(false);

  const handleStartMonitoring = useCallback(async () => {
    if (!fixApplied.trim()) return;
    try {
      await monitoringHook.startMonitoring(fixApplied, expectedMinutes || undefined);
      setFixApplied('');
      setExpectedMinutes('');
      setShowForm(false);
    } catch {
      // Error handled by hook
    }
  }, [fixApplied, expectedMinutes, monitoringHook]);

  const handleConfirm = useCallback(async () => {
    try {
      await monitoringHook.confirmMonitoring();
    } catch {
      // Error handled by hook
    }
  }, [monitoringHook]);

  const handleMarkIneffective = useCallback(async () => {
    if (!ineffectiveReason.trim()) return;
    try {
      await monitoringHook.markIneffective(ineffectiveReason);
      setIneffectiveReason('');
      setShowIneffective(false);
    } catch {
      // Error handled by hook
    }
  }, [ineffectiveReason, monitoringHook]);

  if (!user) return null;

  // Currently monitoring — show confirm/ineffective controls
  if (issue.monitoring?.isMonitoring) {
    return (
      <div>
        {monitoringHook.error && <ErrorMessage>{monitoringHook.error}</ErrorMessage>}
        {showIneffective ? (
          <FormSection>
            <FormGroup>
              <CustomInput
                type="text"
                value={ineffectiveReason}
                onChange={e => setIneffectiveReason(e.target.value)}
                placeholder={t('monitoring.whyIneffective')}
                maxLength={500}
              />
            </FormGroup>
            <ButtonGroup>
              <Button $variant="secondary" onClick={() => setShowIneffective(false)}>{t('common:actions.cancel')}</Button>
              <Button
                $variant="danger"
                onClick={handleMarkIneffective}
                disabled={!ineffectiveReason.trim() || monitoringHook.markingIneffective}
              >
                {monitoringHook.markingIneffective ? t('common:actions.submitting') : t('monitoring.confirmIneffective')}
              </Button>
            </ButtonGroup>
          </FormSection>
        ) : (
          <ButtonGroup>
            <Button
              onClick={handleConfirm}
              disabled={monitoringHook.confirming}
            >
              <CheckCircle size={14} style={{ marginRight: 4 }} />
              {monitoringHook.confirming ? t('monitoring.confirming') : t('monitoring.fixConfirmed')}
            </Button>
            <Button
              $variant="danger"
              onClick={() => setShowIneffective(true)}
            >
              <XCircle size={14} style={{ marginRight: 4 }} />
              {t('monitoring.fixDidntWork')}
            </Button>
          </ButtonGroup>
        )}
      </div>
    );
  }

  // Not monitoring — show start monitoring button/form
  if (issue.status !== 'in_progress') return null;

  if (showForm) {
    return (
      <FormSection>
        {monitoringHook.error && <ErrorMessage>{monitoringHook.error}</ErrorMessage>}
        <FormGroup>
          <CustomInput
            type="text"
            value={fixApplied}
            onChange={e => setFixApplied(e.target.value)}
            placeholder={t('monitoring.describeFix')}
            maxLength={500}
          />
        </FormGroup>
        <FormGroup>
          <ModalSelect
            value={expectedMinutes}
            onChange={e => setExpectedMinutes(e.target.value)}
          >
            <option value="">{t('monitoring.expectedTime')}</option>
            <option value="15">{t('monitoring.minutes15')}</option>
            <option value="30">{t('monitoring.minutes30')}</option>
            <option value="60">{t('monitoring.hour1')}</option>
            <option value="120">{t('monitoring.hours2')}</option>
            <option value="240">{t('monitoring.hours4')}</option>
            <option value="480">{t('monitoring.hours8')}</option>
          </ModalSelect>
        </FormGroup>
        <ButtonGroup>
          <Button $variant="secondary" onClick={() => setShowForm(false)}>{t('common:actions.cancel')}</Button>
          <Button
            onClick={handleStartMonitoring}
            disabled={!fixApplied.trim() || monitoringHook.starting}
          >
            {monitoringHook.starting ? t('monitoring.starting') : t('monitoring.start')}
          </Button>
        </ButtonGroup>
      </FormSection>
    );
  }

  return (
    <ActionButton onClick={() => setShowForm(true)}>
      <ButtonIcon><Eye size={14} /></ButtonIcon>
      {t('monitoring.fixAppliedMonitor')}
    </ActionButton>
  );
}

MonitoringControls.propTypes = {
  lineId: PropTypes.string.isRequired,
  issue: PropTypes.object.isRequired,
  user: PropTypes.object,
  onUpdate: PropTypes.func
};
