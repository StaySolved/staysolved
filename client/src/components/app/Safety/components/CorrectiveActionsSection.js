// client/src/components/app/Safety/components/CorrectiveActionsSection.js
// Incident details > Actions: the corrective actions with their status, and the form
// to add one.

// 1. React and React hooks
import React, { useState, useEffect } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useList } from '../../../../hooks/useList';

// 4. Icons
import { CheckSquare, Plus, CheckCircle2, AlertCircle, UserCheck, Target } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';

// 7. Common components
import {
  Button, EmptyState, FlexBetween, FormRow, FormGroup, InputLabel, Select, TextInput, TextArea, FormActions
} from '../../common';

// 10. Local constants/config
import { DetailCard, DetailTitle, Subheading, Stack, Columns, Chips, Chip, Panel, InfoItem, InfoValue, Divided } from './detailStyles';
import i18n from '../../../../i18n';
import { formatDate, formatDay, plantToday } from '../../../../i18n/format';
import { actionIsOverdue } from '../../../../utils/actions';

// A corrective action is an action hung on the incident (Operations > Actions lists it for
// its owner): open, done, and verified once someone who manages incidents has checked it
const ACTION_STATUSES = [
  { value: 'open', get label() { return i18n.t('safety:correctiveActionsSection.pending'); } },
  { value: 'done', get label() { return i18n.t('safety:correctiveActionsSection.completed'); } },
  { value: 'verified', get label() { return i18n.t('safety:correctiveActionsSection.verified'); } }
];
const EMPTY_FORM = { type: '', description: '', assignedTo: '', targetDate: '', notes: '' };
/** Where an action stands, in the three words the incident uses */
const statusOf = action => (action?.check?.at ? 'verified' : action?.state === 'done' ? 'done' : 'open');
const labelOf = (list, value) => list.find(item => item.value === value)?.label || String(value || '').replace(/_/g, ' ');

// Colour and icon per status and per type
const statusStyle = (status, theme) => {
  if (status !== 'open') return { color: theme.colors.status.success, Icon: CheckCircle2 };
  return { color: theme.colors.status.warning, Icon: AlertCircle };
};
const typeColor = (type, theme) => {
  if (type === 'immediate') return theme.colors.status.error;
  if (type === 'short_term') return theme.colors.secondary.main;
  return theme.colors.status.info;
};

// ==================== STYLED COMPONENTS ====================

const ActionRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    flex-direction: row;
    align-items: flex-start;
    justify-content: space-between;
  }
`;

const ActionText = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const Strong = styled.strong`
  color: ${({ theme, $late }) => ($late ? theme.colors.status.error : theme.colors.neutral.text.primary)};
`;

const NoteLine = styled.span`
  display: block;
`;

const StatusSelect = styled(Select)`
  width: auto;
  min-width: 10rem;
`;

// ==================== COMPONENT ====================

export function CorrectiveActionsSection({
  incident, showForm, setShowForm, formData, setFormData, onSubmit, onUpdateStatus, submitting, canManage
}) {
  const { t } = useTranslation('safety');
  const theme = useTheme();
  // The plant's kinds of corrective action, in its own words (Plant Settings > Lists)
  const kinds = useList('corrective_action_kinds');
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const actions = incident.correctiveActions || [];

  // People to assign actions to, loaded when the form opens
  useEffect(() => {
    if (!showForm) return;
    setLoadingUsers(true);
    api.users.getForDropdown()
      .then(response => setUsers(response?.data?.users || response?.users || []))
      .catch((error) => {
        console.error('Failed to fetch users:', error);
        setUsers([]);
      })
      .finally(() => setLoadingUsers(false));
  }, [showForm]);

  // The server records who completed an action and when; the page reloads the incident itself
  const handleStatusChange = (actionId, newStatus) => onUpdateStatus(actionId, newStatus);

  const update = field => e => setFormData(prev => ({ ...prev, [field]: e.target.value }));

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <DetailCard>
      <FlexBetween>
        <DetailTitle><CheckSquare size={20} /> {t('correctiveActionsSection.correctiveActions')}</DetailTitle>
        {canManage && !showForm && (
          <Button $variant="primary" $size="sm" onClick={() => setShowForm(true)}>
            <Plus size={16} /> {t('correctiveActionsSection.addAction')}
          </Button>
        )}
      </FlexBetween>

      {actions.length > 0 ? (
        <Stack>
          {actions.filter(entry => entry.action && entry.action.state !== 'dropped').map((entry) => {
            const { action } = entry;
            const status = statusOf(action);
            const { color, Icon } = statusStyle(status, theme);
            return (
              <Panel key={action._id} $flush $accent $color={color}>
                <ActionRow>
                  <Stack>
                    <Chips>
                      <Chip $small $color={color}><Icon size={14} aria-hidden="true" /> {labelOf(ACTION_STATUSES, status)}</Chip>
                      <Chip $small $color={typeColor(entry.type, theme)}>{kinds.nameOf(entry.type)}</Chip>
                    </Chips>
                    <ActionText>{action.what}</ActionText>
                    <Columns $gap={3}>
                      <InfoItem><UserCheck size={16} /><span>{t('correctiveActionsSection.assignedTo')} <Strong>{action.owner?.name || t('correctiveActionsSection.unassigned')}</Strong></span></InfoItem>
                      {action.due?.date && (
                        <InfoItem><Target size={16} /><span>{t('correctiveActionsSection.targetDate')} <Strong $late={actionIsOverdue(action)}>{formatDay(action.due.date, 'longDate')}</Strong></span></InfoItem>
                      )}
                    </Columns>
                    {action.doneAt && (
                      <InfoValue $muted>
                        {t('correctiveActionsSection.completedOnBy', { date: formatDate(action.doneAt, 'longDate'), name: action.doneBy?.name || t('shared.unknown') })}
                      </InfoValue>
                    )}
                  </Stack>

                  {canManage && status !== 'verified' && (
                    <StatusSelect
                      value={status}
                      onChange={e => handleStatusChange(action._id, e.target.value)}
                      aria-label={t('correctiveActionsSection.actionStatus')}
                    >
                      {ACTION_STATUSES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </StatusSelect>
                  )}
                </ActionRow>

                {action.notes?.length > 0 && (
                  <Divided>
                    <strong>{t('correctiveActionsSection.notes')}</strong>
                    {action.notes.map(note => <NoteLine key={`${note.at}-${note.text}`}>{note.text}</NoteLine>)}
                  </Divided>
                )}
              </Panel>
            );
          })}
        </Stack>
      ) : !showForm && (
        <EmptyState
          icon={CheckSquare}
          title={t('correctiveActionsSection.noCorrectiveActionsYet')}
          message={t('correctiveActionsSection.addCorrectiveActionsToPrevent')}
        />
      )}

      {showForm && (
        <Panel as="form" onSubmit={handleSubmit}>
          <Subheading $plain>{t('correctiveActionsSection.addCorrectiveAction')}</Subheading>

          <FormRow columns={2}>
            <FormGroup>
              <InputLabel htmlFor="action-type">{t('correctiveActionsSection.actionType')}</InputLabel>
              <Select id="action-type" value={formData.type} onChange={update('type')} required>
                <option value="">{t('correctiveActionsSection.pickKind')}</option>
                {kinds.entries.map(kind => <option key={kind.key} value={kind.key}>{kinds.nameOf(kind.key)}</option>)}
              </Select>
            </FormGroup>
            <FormGroup>
              <InputLabel htmlFor="action-target-date">{t('correctiveActionsSection.targetDate2')}</InputLabel>
              <TextInput
                id="action-target-date"
                type="date"
                value={formData.targetDate}
                onChange={update('targetDate')}
                min={plantToday()}
                required
              />
            </FormGroup>
          </FormRow>

          <FormGroup>
            <InputLabel htmlFor="action-description">{t('correctiveActionsSection.description')}</InputLabel>
            <TextArea
              id="action-description"
              value={formData.description}
              onChange={update('description')}
              rows={3}
              placeholder={t('correctiveActionsSection.describeTheCorrectiveAction')}
              required
            />
          </FormGroup>

          <FormGroup>
            <InputLabel htmlFor="action-assigned-to">{t('correctiveActionsSection.assignedTo2')}</InputLabel>
            <Select id="action-assigned-to" value={formData.assignedTo} onChange={update('assignedTo')} disabled={loadingUsers} required>
              <option value="">{loadingUsers ? t('correctiveActionsSection.loadingUsers') : t('correctiveActionsSection.selectAUser')}</option>
              {users.map(user => <option key={user._id} value={user._id}>{user.name}</option>)}
            </Select>
          </FormGroup>

          <FormGroup>
            <InputLabel htmlFor="action-notes">{t('correctiveActionsSection.notes2')}</InputLabel>
            <TextArea
              id="action-notes"
              value={formData.notes}
              onChange={update('notes')}
              rows={2}
              placeholder={t('correctiveActionsSection.additionalNotesOrRequirements')}
            />
          </FormGroup>

          <FormActions>
            <Button
              type="submit"
              $variant="primary"
              disabled={submitting || !formData.type || !formData.description || !formData.targetDate || !formData.assignedTo}
            >
              {submitting ? t('correctiveActionsSection.adding') : t('correctiveActionsSection.addAction')}
            </Button>
            <Button
              type="button"
              $variant="outline"
              onClick={() => {
                setShowForm(false);
                setFormData(EMPTY_FORM);
              }}
            >
              {t('correctiveActionsSection.cancel')}
            </Button>
          </FormActions>
        </Panel>
      )}
    </DetailCard>
  );
}

CorrectiveActionsSection.propTypes = {
  incident: PropTypes.object.isRequired,
  showForm: PropTypes.bool,
  setShowForm: PropTypes.func.isRequired,
  formData: PropTypes.shape({
    type: PropTypes.string,
    description: PropTypes.string,
    assignedTo: PropTypes.string,
    targetDate: PropTypes.string,
    notes: PropTypes.string
  }).isRequired,
  setFormData: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  onUpdateStatus: PropTypes.func.isRequired,
  submitting: PropTypes.bool,
  canManage: PropTypes.bool
};
