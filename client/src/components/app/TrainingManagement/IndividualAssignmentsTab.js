// client/src/components/app/TrainingManagement/IndividualAssignmentsTab.js
// Individual training assignment - assign specific trainings to specific users
// Part of the Training Assignments tabbed page

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { api } from '../../../utils/apiClient';
import {
  ErrorMessage,
  SuccessMessage,
  Badge,
  Button,
  Input,
  Select,
  FormGroup,
  RequiredIndicator,
  HelperText,
  InputLabel,
  SimpleCheckbox,
  FlexBetween,
  IconActionButton,
  Switch
} from '../common';
import { getStatusBadgeVariant } from './trainingHelpers';
import { getCurrentESTDate } from '../../../utils/timezone/timezoneUtils';
import { errorMessage } from '../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================

const SearchInput = styled(Input)`
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
  border-bottom: none;

  &:focus {
    border-bottom: none;
  }
`;

const SelectionList = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-top: none;
  border-bottom-left-radius: ${({ theme }) => theme.borderRadius.base};
  border-bottom-right-radius: ${({ theme }) => theme.borderRadius.base};
  max-height: 200px;
  overflow-y: auto;
`;

const SelectionItem = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  cursor: pointer;
  transition: background-color ${({ theme }) => theme.transitions.base};

  &:last-child {
    border-bottom: none;
  }

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

const SelectionInfo = styled.div`
  flex: 1;
`;

const SelectionName = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const SelectionMeta = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const SelectedBadges = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

const SelectedBadge = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ theme }) => theme.colors.primary.light}20;
  border: 1px solid ${({ theme }) => theme.colors.primary.light};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.primary.text};
`;

const RecurrenceSection = styled.div`
  margin-top: ${({ theme }) => theme.spacing[4]};
  padding: ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const RecurrenceSettings = styled.div`
  display: ${({ $show }) => ($show ? 'flex' : 'none')};
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const ToggleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]} 0;
`;

const ToggleInfo = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const ToggleName = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const ToggleDescription = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ==================== MAIN COMPONENT ====================

function IndividualAssignmentsTab({ user }) {
  const { t } = useTranslation('training');
  const [trainings, setTrainings] = useState([]);
  // "Assign users" on the training list opens this screen with ?training=<id>
  const [searchParams] = useSearchParams();
  const [selectedTraining, setSelectedTraining] = useState(() => searchParams.get('training') || '');
  const [users, setUsers] = useState([]);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [error, setError] = useState(null);
  const [assignmentSuccess, setAssignmentSuccess] = useState(null);
  const [isRecurring, setIsRecurring] = useState(false);
  const [frequency, setFrequency] = useState('');
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('');
  const [frequencies, setFrequencies] = useState([]);
  const [existingAssignments, setExistingAssignments] = useState([]);
  const [assignmentPage, setAssignmentPage] = useState(1);
  const ASSIGNMENTS_PER_PAGE = 20;

  // Set of user IDs who already have assignments for this training
  const assignedUserIds = useMemo(() => {
    return new Set(existingAssignments.map(a => (a.user?._id || a.user?.id || '').toString()));
  }, [existingAssignments]);

  // Filter users by search term
  const filteredUsers = useMemo(() => {
    if (!userSearch.trim()) return users;
    const search = userSearch.toLowerCase();
    return users.filter(u => {
      const name = (u.name || '').toLowerCase();
      const role = (u.primaryRole || u.role || '').toLowerCase();
      return name.includes(search) || role.includes(search);
    });
  }, [users, userSearch]);

  // Fetch trainings, users, and frequencies on mount
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [trainingsRes, usersRes, freqRes] = await Promise.all([
          api.training.getForDropdown(),
          api.users.getForDropdown(),
          api.training.getFrequencies()
        ]);

        setTrainings(trainingsRes.data?.trainings || trainingsRes.trainings || []);
        setUsers(usersRes.data?.users || usersRes.users || []);
        setFrequencies(freqRes.data?.frequencies || freqRes.frequencies || []);
      } catch (err) {
        console.error('Error fetching data:', err);
        setError(t('individualAssignmentsTab.failedToLoadData'));
      }
    };

    fetchData();
  }, [t]);

  // Fetch existing assignments when training selection changes
  const fetchExistingAssignments = useCallback(async (trainingId) => {
    if (!trainingId) {
      setExistingAssignments([]);
      return;
    }
    try {
      const response = await api.training.reports.getByTraining(trainingId);
      const data = response.data || response;
      setExistingAssignments(data.assignments || []);
    } catch (err) {
      console.error('Error fetching existing assignments:', err);
    }
  }, []);

  const handleTrainingChange = (trainingId) => {
    setSelectedTraining(trainingId);
    setError(null);
    setAssignmentSuccess(null);
    setAssignmentPage(1);
    fetchExistingAssignments(trainingId);
  };

  const handleUserToggle = (userId) => {
    setSelectedUsers(prev =>
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  };

  const removeSelectedUser = (userId) => {
    setSelectedUsers(prev => prev.filter(id => id !== userId));
  };

  const handleAssign = async () => {
    if (!selectedTraining) {
      setError(t('individualAssignmentsTab.pleaseSelectATrainingTo'));
      return;
    }

    if (selectedUsers.length === 0) {
      setError(t('individualAssignmentsTab.pleaseSelectAtLeastOne'));
      return;
    }

    if (isRecurring) {
      if (!frequency) {
        setError(t('individualAssignmentsTab.pleaseSelectAFrequencyFor'));
        return;
      }
      if (!dueDate) {
        setError(t('individualAssignmentsTab.dueDateIsRequiredFor'));
        return;
      }
    }

    setIsAssigning(true);
    setError(null);
    setAssignmentSuccess(null);

    try {
      const assignmentData = {
        trainingId: selectedTraining,
        assignmentType: 'users',
        userIds: selectedUsers,
        roleIds: [],
        dueDate: dueDate || null,
        isRecurring,
        frequency: isRecurring ? frequency : null,
        recurrenceEndDate: isRecurring && recurrenceEndDate ? recurrenceEndDate : null
      };

      await api.training.assignments.create(assignmentData);

      const recurringText = isRecurring
        ? t('individualAssignmentsTab.recurring', { label: frequencies.find(f => f.value === frequency)?.label || frequency })
        : '';
      setAssignmentSuccess(t('individualAssignmentsTab.trainingAssignedSuccessfully', { recurringText }));
      setSelectedUsers([]);
      setDueDate('');
      setIsRecurring(false);
      setFrequency('');
      setRecurrenceEndDate('');

      fetchExistingAssignments(selectedTraining);
    } catch (err) {
      console.error('Error assigning training:', err);
      setError(errorMessage(err, 'training:individualAssignmentsTab.failedToAssignTraining'));
    } finally {
      setIsAssigning(false);
    }
  };

  return (
    <>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {assignmentSuccess && <SuccessMessage>{assignmentSuccess}</SuccessMessage>}

      {/* Training Selector */}
      <FormGroup>
        <InputLabel>{t('individualAssignmentsTab.training')}<RequiredIndicator>*</RequiredIndicator></InputLabel>
        <Select
          value={selectedTraining}
          onChange={(e) => handleTrainingChange(e.target.value)}
        >
          <option value="">{t('individualAssignmentsTab.selectATraining')}</option>
          {trainings.map(t => (
            <option key={t._id} value={t._id}>
              {t.title} {t.category ? `(${t.category})` : ''}
            </option>
          ))}
        </Select>
      </FormGroup>

      {/* User Selector */}
      {selectedTraining && (
        <>
          <FormGroup style={{ marginTop: '16px' }}>
            <InputLabel>{t('individualAssignmentsTab.selectUsers')}<RequiredIndicator>*</RequiredIndicator></InputLabel>
            {selectedUsers.length > 0 && (
              <SelectedBadges style={{ marginTop: 0, marginBottom: '8px' }}>
                {selectedUsers.map(userId => {
                  const u = users.find(usr => (usr._id || usr.id) === userId);
                  return u ? (
                    <SelectedBadge key={userId}>
                      {u.name}
                      <IconActionButton $variant="danger" $size="sm" onClick={() => removeSelectedUser(userId)} aria-label={t('common:actions.removeNamed', { name: u.name })}>
                        <X size={10} />
                      </IconActionButton>
                    </SelectedBadge>
                  ) : null;
                })}
              </SelectedBadges>
            )}
            <SearchInput
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              aria-label={t('individualAssignmentsTab.searchUsersByNameOr')}
              placeholder={t('individualAssignmentsTab.searchUsersByNameOr')}
            />
            <SelectionList>
              {filteredUsers.length > 0 ? (
                filteredUsers.map(u => (
                  <SelectionItem key={u._id || u.id}>
                    <SimpleCheckbox>
                      <input
                        type="checkbox"
                        checked={selectedUsers.includes(u._id || u.id)}
                        onChange={() => handleUserToggle(u._id || u.id)}
                      />
                    </SimpleCheckbox>
                    <SelectionInfo>
                      <SelectionName>{u.name}</SelectionName>
                      <SelectionMeta>{u.primaryRole || u.role || t('individualAssignmentsTab.noRole')}</SelectionMeta>
                    </SelectionInfo>
                    {assignedUserIds.has((u._id || u.id)?.toString()) && (
                      <Badge $variant="neutral" style={{ fontSize: '10px' }}>{t('individualAssignmentsTab.alreadyAssigned')}</Badge>
                    )}
                  </SelectionItem>
                ))
              ) : (
                <SelectionItem as="div" style={{ cursor: 'default' }}>
                  <SelectionInfo>
                    <SelectionMeta>
                      {userSearch ? t('individualAssignmentsTab.noUsersMatch', { userSearch }) : t('individualAssignmentsTab.noUsersAvailable')}
                    </SelectionMeta>
                  </SelectionInfo>
                </SelectionItem>
              )}
            </SelectionList>
          </FormGroup>

          {/* Due Date */}
          <FormGroup style={{ marginTop: '16px' }}>
            <InputLabel>
              {t(isRecurring ? 'individualAssignmentsTab.dueDateFirst' : 'individualAssignmentsTab.dueDateOptional')}
              {isRecurring && <RequiredIndicator>*</RequiredIndicator>}
            </InputLabel>
            <Input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              min={getCurrentESTDate()}
            />
            <HelperText>
              {isRecurring
                ? t('individualAssignmentsTab.firstDueDateForThe')
                : t('individualAssignmentsTab.leaveBlankForNoDeadline')}
            </HelperText>
          </FormGroup>

          {/* Recurrence Section */}
          <RecurrenceSection>
            <FlexBetween style={{ marginBottom: '12px' }}>
              <strong>{t('individualAssignmentsTab.recurringTraining')}</strong>
              {isRecurring && (
                <Badge $variant="info">{t('individualAssignmentsTab.recurring2')}</Badge>
              )}
            </FlexBetween>

            <ToggleRow>
              <ToggleInfo>
                <ToggleName>{t('individualAssignmentsTab.makeRecurring')}</ToggleName>
                <ToggleDescription>{t('individualAssignmentsTab.usersMustReCompleteThis')}</ToggleDescription>
              </ToggleInfo>
              <Switch checked={isRecurring} onChange={setIsRecurring} label={t('individualAssignmentsTab.makeRecurring')} />
            </ToggleRow>

            <RecurrenceSettings $show={isRecurring}>
              <FormGroup>
                <InputLabel>{t('individualAssignmentsTab.frequency')}<RequiredIndicator>*</RequiredIndicator></InputLabel>
                <Select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                >
                  <option value="">{t('individualAssignmentsTab.selectFrequency')}</option>
                  {frequencies.map(freq => (
                    <option key={freq.value} value={freq.value}>
                      {freq.label}
                    </option>
                  ))}
                </Select>
                <HelperText>{t('individualAssignmentsTab.howOftenUsersMustRetake')}</HelperText>
              </FormGroup>

              <FormGroup>
                <InputLabel>{t('individualAssignmentsTab.endDateOptional')}</InputLabel>
                <Input
                  type="date"
                  value={recurrenceEndDate}
                  onChange={(e) => setRecurrenceEndDate(e.target.value)}
                  min={dueDate || getCurrentESTDate()}
                />
                <HelperText>{t('individualAssignmentsTab.whenToStopRecurringLeave')}</HelperText>
              </FormGroup>

            </RecurrenceSettings>
          </RecurrenceSection>

          {selectedUsers.some(uid => assignedUserIds.has(uid?.toString())) && (
            <div style={{ fontSize: '12px', color: '#e67e22', marginTop: '8px' }}>
              {t('individualAssignmentsTab.noteSelectedUserSAlready', { count: selectedUsers.filter(uid => assignedUserIds.has(uid?.toString())).length })}
            </div>
          )}

          <Button
            onClick={handleAssign}
            disabled={isAssigning || selectedUsers.length === 0}
            style={{ marginTop: '16px', width: '100%' }}
          >
            {isAssigning ? t('individualAssignmentsTab.assigning') : (isRecurring ? t('individualAssignmentsTab.assignRecurringTraining') : t('individualAssignmentsTab.assignTraining'))}
          </Button>

          {/* Existing Assignments for selected training */}
          {existingAssignments.length > 0 && (() => {
            const paginatedAssignments = existingAssignments.slice(0, assignmentPage * ASSIGNMENTS_PER_PAGE);
            const hasMoreAssignments = existingAssignments.length > paginatedAssignments.length;
            return (
              <FormGroup style={{ marginTop: '16px' }}>
                <InputLabel>{t('individualAssignmentsTab.currentAssignments', { count: existingAssignments.length })}</InputLabel>
                <SelectionList>
                  {paginatedAssignments.map(assignment => (
                    <SelectionItem as="div" key={assignment._id} style={{ cursor: 'default' }}>
                      <SelectionInfo>
                        <SelectionName style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {assignment.user?.name || t('individualAssignmentsTab.unknownUser')}
                          {assignment.recurrence?.isRecurring && (
                            <Badge $variant="info" style={{ fontSize: '10px' }}>
                              {assignment.recurrenceInfo?.frequencyLabel || t('individualAssignmentsTab.recurring2')}
                            </Badge>
                          )}
                        </SelectionName>
                        <SelectionMeta>
                          {assignment.user?.dynamicRole?.name || t('individualAssignmentsTab.noRole')}
                          {assignment.recurrenceInfo && (
                            <span>
                              {' · '}{t('individualAssignmentsTab.cycle', { cycle: assignment.recurrenceInfo.currentCycle })}
                              {assignment.recurrenceInfo.totalCompletions > 0 &&
                                ` · ${t('individualAssignmentsTab.completedCount', { count: assignment.recurrenceInfo.totalCompletions })}`}
                            </span>
                          )}
                        </SelectionMeta>
                      </SelectionInfo>
                      <Badge $variant={getStatusBadgeVariant(assignment.status)}>
                        {assignment.status?.replace('_', ' ') || t('individualAssignmentsTab.notStarted')}
                      </Badge>
                    </SelectionItem>
                  ))}
                </SelectionList>
                {hasMoreAssignments && (
                  <Button $variant="secondary" onClick={() => setAssignmentPage(p => p + 1)} style={{ width: '100%', marginTop: '8px', fontSize: '12px' }}>
                    {t('individualAssignmentsTab.loadMoreRemaining', { value: existingAssignments.length - paginatedAssignments.length })}
                  </Button>
                )}
              </FormGroup>
            );
          })()}
        </>
      )}
    </>
  );
}

IndividualAssignmentsTab.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.array
  })
};

export default IndividualAssignmentsTab;
