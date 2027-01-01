// client/src/components/app/ComplianceReporting/components/IncidentsTab.js
// Security incidents: the server opens one from a critical security event (its
// hooks/securityIncidentHook.js). Each is acknowledged, resolved with what caused it and what
// was done, and closed, by whoever manages incidents; the steps and who took them are kept.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';

// 6. Custom hooks
import { useNotifications } from '../../../../hooks/useNotifications';

// 7. Common components
import { Badge, Button, ErrorMessage, FormGroup, Input, InputLabel, LoadingSpinner, SecondaryText, Table, Td, TextArea, Th } from '../../common';
import { EmptyRow, SmallSelect, FilterGroup, FilterLabel, FilterRow, SectionTitle } from './complianceStyles';
import { formatDate } from '../utils/format';

const STATUSES = ['open', 'acknowledged', 'investigating', 'resolved', 'closed'];
const PRIORITY_BADGE = { critical: 'error', high: 'warning', medium: 'info', low: 'neutral' };

export function IncidentsTab({ canManage }) {
  const { t } = useTranslation('compliance');
  const { showNotification } = useNotifications();
  const [incidents, setIncidents] = useState(null);
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState('');
  // The incident being resolved or closed, and its words
  const [step, setStep] = useState(null);
  const [form, setForm] = useState({});

  const load = useCallback(async () => {
    setFailed('');
    try {
      const response = await api.securityIncidents.list({ ...(status && { status }), limit: 100 });
      setIncidents((response.data || response).incidents || []);
    } catch (err) {
      setIncidents([]);
      setFailed(errorMessage(err, 'compliance:incidents.loadFailed'));
    }
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const run = async (call) => {
    try {
      await call();
      setStep(null);
      setForm({});
      showNotification({ type: 'success', message: t('incidents.saved') });
      load();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'compliance:incidents.failed') });
    }
  };
  const resolve = id => run(() => api.securityIncidents.resolve(id, {
    rootCause: (form.rootCause || '').trim(),
    remediationSteps: (form.steps || '').split('\n').map(line => line.trim()).filter(Boolean),
    preventiveMeasures: (form.preventive || '').trim()
  }));

  if (incidents === null) return <LoadingSpinner />;
  return (
    <div data-testid="incidents">
      <SecondaryText as="p">{t('incidents.about')}</SecondaryText>
      <FilterRow>
        <FilterGroup>
          <FilterLabel>{t('common.status')}</FilterLabel>
          <SmallSelect value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">{t('security.all')}</option>
            {STATUSES.map(one => <option key={one} value={one}>{t(`incidents.statuses.${one}`)}</option>)}
          </SmallSelect>
        </FilterGroup>
      </FilterRow>
      {failed && <ErrorMessage>{failed}</ErrorMessage>}
      <Table>
        <thead>
          <tr>
            <Th>{t('incidents.number')}</Th>
            <Th>{t('incidents.what')}</Th>
            <Th>{t('incidents.priority')}</Th>
            <Th>{t('common.status')}</Th>
            <Th>{t('incidents.opened')}</Th>
            {canManage && <Th>{t('common.actions')}</Th>}
          </tr>
        </thead>
        <tbody>
          {incidents.length === 0 ? (
            <tr><EmptyRow colSpan={canManage ? 6 : 5}>{t('incidents.none')}</EmptyRow></tr>
          ) : incidents.map(incident => (
            <tr key={incident._id} data-incident={incident._id}>
              <Td>{incident.incidentNumber || '-'}</Td>
              <Td>
                {incident.title}
                {incident.rootCause && <SecondaryText as="p">{t('incidents.cause', { cause: incident.rootCause })}</SecondaryText>}
                {(incident.ackSlaBreached || incident.resolveSlaBreached) && <Badge $variant="error">{t('incidents.late')}</Badge>}
              </Td>
              <Td><Badge $variant={PRIORITY_BADGE[incident.priority] || 'neutral'}>{t(`incidents.priorities.${incident.priority}`, { defaultValue: incident.priority })}</Badge></Td>
              <Td>{t(`incidents.statuses.${incident.status}`, { defaultValue: incident.status })}</Td>
              <Td>{formatDate(incident.createdAt)}</Td>
              {canManage && (
                <Td>
                  {incident.status === 'open' && <Button $size="sm" onClick={() => run(() => api.securityIncidents.acknowledge(incident._id))}>{t('incidents.acknowledge')}</Button>}
                  {['acknowledged', 'investigating'].includes(incident.status) && step !== incident._id && (
                    <Button $size="sm" $variant="outline" onClick={() => { setStep(incident._id); setForm({}); }}>{t('incidents.resolve')}</Button>
                  )}
                  {incident.status === 'resolved' && step !== incident._id && (
                    <Button $size="sm" $variant="outline" onClick={() => { setStep(incident._id); setForm({}); }}>{t('incidents.close')}</Button>
                  )}
                  {step === incident._id && incident.status !== 'resolved' && (
                    <div data-testid={`resolve-${incident._id}`}>
                      <FormGroup>
                        <InputLabel htmlFor={`cause-${incident._id}`}>{t('incidents.rootCause')}</InputLabel>
                        <Input id={`cause-${incident._id}`} maxLength={1000} value={form.rootCause || ''} onChange={e => setForm(prev => ({ ...prev, rootCause: e.target.value }))} />
                      </FormGroup>
                      <FormGroup>
                        <InputLabel htmlFor={`steps-${incident._id}`}>{t('incidents.steps')}</InputLabel>
                        <TextArea id={`steps-${incident._id}`} rows={3} value={form.steps || ''} onChange={e => setForm(prev => ({ ...prev, steps: e.target.value }))} />
                      </FormGroup>
                      <FormGroup>
                        <InputLabel htmlFor={`preventive-${incident._id}`}>{t('incidents.preventive')}</InputLabel>
                        <Input id={`preventive-${incident._id}`} maxLength={1000} value={form.preventive || ''} onChange={e => setForm(prev => ({ ...prev, preventive: e.target.value }))} />
                      </FormGroup>
                      <Button $size="sm" disabled={!(form.rootCause || '').trim()} onClick={() => resolve(incident._id)}>{t('common.save')}</Button>
                      <Button $size="sm" $variant="ghost" onClick={() => setStep(null)}>{t('common.cancel')}</Button>
                    </div>
                  )}
                  {step === incident._id && incident.status === 'resolved' && (
                    <div data-testid={`close-${incident._id}`}>
                      <FormGroup>
                        <InputLabel htmlFor={`closure-${incident._id}`}>{t('incidents.closureNotes')}</InputLabel>
                        <Input id={`closure-${incident._id}`} maxLength={500} value={form.closure || ''} onChange={e => setForm(prev => ({ ...prev, closure: e.target.value }))} />
                      </FormGroup>
                      <Button $size="sm" onClick={() => run(() => api.securityIncidents.close(incident._id, (form.closure || '').trim()))}>{t('common.save')}</Button>
                      <Button $size="sm" $variant="ghost" onClick={() => setStep(null)}>{t('common.cancel')}</Button>
                    </div>
                  )}
                </Td>
              )}
            </tr>
          ))}
        </tbody>
      </Table>
      <SectionTitle as="p">{t('incidents.count', { count: incidents.length })}</SectionTitle>
    </div>
  );
}

IncidentsTab.propTypes = {
  canManage: PropTypes.bool.isRequired
};

export default IncidentsTab;
