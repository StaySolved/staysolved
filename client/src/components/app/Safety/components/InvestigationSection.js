// client/src/components/app/Safety/components/InvestigationSection.js
// Incident details > Investigation: the root cause, contributing factors and findings,
// or the form to add them.

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { Search, Plus, Calendar, User } from 'lucide-react';

// 7. Common components
import {
  Button, EmptyState, FlexBetween, FormGroup, InputLabel, Select, TextArea, FormActions,
  MgmtCheckboxLabel, MgmtCheckbox
} from '../../common';

// 10. Local constants/config
import { DetailCard, DetailTitle, Subheading, Stack, Chips, Chip, Panel, InfoItem, InfoValue } from './detailStyles';
import i18n from '../../../../i18n';
import { formatDate as formatPlantDate } from '../../../../i18n/format';

const ROOT_CAUSES = [
  { value: 'unsafe_condition', get label() { return i18n.t('safety:investigationSection.unsafeCondition'); } },
  { value: 'equipment_failure', get label() { return i18n.t('safety:investigationSection.equipmentFailure'); } },
  { value: 'procedure_violation', get label() { return i18n.t('safety:investigationSection.procedureViolation'); } },
  { value: 'inadequate_procedure', get label() { return i18n.t('safety:investigationSection.inadequateProcedure'); } },
  { value: 'inadequate_training', get label() { return i18n.t('safety:investigationSection.inadequateTraining'); } },
  { value: 'human_error', get label() { return i18n.t('safety:investigationSection.humanError'); } },
  { value: 'ppe_issue', get label() { return i18n.t('safety:investigationSection.ppeIssue'); } },
  { value: 'environmental_factor', get label() { return i18n.t('safety:investigationSection.environmentalFactor'); } },
  { value: 'other', get label() { return i18n.t('safety:investigationSection.other'); } }
];

const CONTRIBUTING_FACTORS = [
  { value: 'fatigue', get label() { return i18n.t('safety:investigationSection.fatigue'); } },
  { value: 'time_pressure', get label() { return i18n.t('safety:investigationSection.timePressure'); } },
  { value: 'inadequate_lighting', get label() { return i18n.t('safety:investigationSection.inadequateLighting'); } },
  { value: 'weather_conditions', get label() { return i18n.t('safety:investigationSection.weatherConditions'); } },
  { value: 'equipment_maintenance', get label() { return i18n.t('safety:investigationSection.equipmentMaintenance'); } },
  { value: 'training_gaps', get label() { return i18n.t('safety:investigationSection.trainingGaps'); } },
  { value: 'communication_failure', get label() { return i18n.t('safety:investigationSection.communicationFailure'); } },
  { value: 'workplace_organization', get label() { return i18n.t('safety:investigationSection.workplaceOrganization'); } },
  { value: 'other', get label() { return i18n.t('safety:investigationSection.other'); } }
];

const EMPTY_FORM = { rootCause: '', findings: '', contributingFactors: [] };

const labelFor = (list, value) => list.find(item => item.value === value)?.label
  || (value ? value.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()) : '');

const formatDate = dateString => (dateString ? formatPlantDate(dateString, 'longDate') : '');

// ==================== STYLED COMPONENTS ====================

const Meta = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[4]};
`;

const FactorList = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing[2]};
  max-height: 12rem;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
`;

// ==================== COMPONENT ====================

export function InvestigationSection({
  incident, showForm, setShowForm, formData, setFormData, onSubmit, submitting, canManage
}) {
  const { t } = useTranslation('safety');
  const theme = useTheme();
  const { investigation } = incident;
  const open = incident.status !== 'closed';

  const toggleFactor = (value, checked) => setFormData(prev => {
    const factors = prev.contributingFactors || [];
    return { ...prev, contributingFactors: checked ? [...factors, value] : factors.filter(f => f !== value) };
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <DetailCard>
      <FlexBetween>
        <DetailTitle $iconColor={theme.colors.primary.textSoft}><Search size={20} /> {t('investigationSection.investigation')}</DetailTitle>
        {canManage && !investigation && !showForm && open && (
          <Button $variant="primary" $size="sm" onClick={() => setShowForm(true)}>
            <Plus size={16} /> {t('investigationSection.addInvestigation')}
          </Button>
        )}
      </FlexBetween>

      {investigation ? (
        <Stack $gap={4}>
          <Meta>
            <InfoItem><User size={16} /><InfoValue>{t('investigationSection.conductedBy', { name: investigation.conductedBy?.name || t('shared.unknown') })}</InfoValue></InfoItem>
            <InfoItem><Calendar size={16} /><InfoValue>{t('investigationSection.completed', { date: formatDate(investigation.dateCompleted) })}</InfoValue></InfoItem>
          </Meta>

          <div>
            <Subheading $plain>{t('investigationSection.rootCause')}</Subheading>
            <Chip $color={theme.colors.primary.textSoft}>{labelFor(ROOT_CAUSES, investigation.rootCause)}</Chip>
          </div>

          {investigation.contributingFactors?.length > 0 && (
            <div>
              <Subheading $plain>{t('investigationSection.contributingFactors')}</Subheading>
              <Chips>
                {investigation.contributingFactors.map(factor => (
                  <Chip key={factor}>{labelFor(CONTRIBUTING_FACTORS, factor)}</Chip>
                ))}
              </Chips>
            </div>
          )}

          {investigation.findings && (
            <div>
              <Subheading $plain>{t('investigationSection.investigationFindings')}</Subheading>
              <Panel $flush><InfoValue $preWrap>{investigation.findings}</InfoValue></Panel>
            </div>
          )}
        </Stack>
      ) : !showForm && (
        <EmptyState
          icon={Search}
          title={t('investigationSection.noInvestigationConductedYet')}
          message={canManage && open ? t('investigationSection.addInvestigationFindingsToDocument') : ''}
        />
      )}

      {showForm && (
        <Panel as="form" onSubmit={handleSubmit}>
          <Subheading $plain>{t('investigationSection.addInvestigationFindings')}</Subheading>

          <FormGroup>
            <InputLabel htmlFor="investigation-root-cause">{t('investigationSection.rootCause2')}</InputLabel>
            <Select
              id="investigation-root-cause"
              value={formData.rootCause}
              onChange={e => setFormData(prev => ({ ...prev, rootCause: e.target.value }))}
              required
            >
              <option value="">{t('investigationSection.selectRootCause')}</option>
              {ROOT_CAUSES.map(cause => <option key={cause.value} value={cause.value}>{cause.label}</option>)}
            </Select>
          </FormGroup>

          <FormGroup>
            <InputLabel>{t('investigationSection.contributingFactors')}</InputLabel>
            <FactorList>
              {CONTRIBUTING_FACTORS.map(factor => (
                <MgmtCheckboxLabel key={factor.value}>
                  <MgmtCheckbox
                    type="checkbox"
                    checked={formData.contributingFactors?.includes(factor.value) || false}
                    onChange={e => toggleFactor(factor.value, e.target.checked)}
                  />
                  {factor.label}
                </MgmtCheckboxLabel>
              ))}
            </FactorList>
          </FormGroup>

          <FormGroup>
            <InputLabel htmlFor="investigation-findings">{t('investigationSection.investigationFindings2')}</InputLabel>
            <TextArea
              id="investigation-findings"
              value={formData.findings}
              onChange={e => setFormData(prev => ({ ...prev, findings: e.target.value }))}
              rows={4}
              placeholder={t('investigationSection.describeTheInvestigationFindingsRoot')}
              required
            />
          </FormGroup>

          <FormActions>
            <Button type="submit" $variant="primary" disabled={submitting || !formData.rootCause || !formData.findings}>
              {submitting ? t('investigationSection.saving') : t('investigationSection.saveInvestigation')}
            </Button>
            <Button
              type="button"
              $variant="outline"
              onClick={() => {
                setShowForm(false);
                setFormData(EMPTY_FORM);
              }}
            >
              {t('investigationSection.cancel')}
            </Button>
          </FormActions>
        </Panel>
      )}
    </DetailCard>
  );
}

InvestigationSection.propTypes = {
  incident: PropTypes.object.isRequired,
  showForm: PropTypes.bool,
  setShowForm: PropTypes.func.isRequired,
  formData: PropTypes.shape({
    rootCause: PropTypes.string,
    findings: PropTypes.string,
    contributingFactors: PropTypes.arrayOf(PropTypes.string)
  }).isRequired,
  setFormData: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  submitting: PropTypes.bool,
  canManage: PropTypes.bool
};
