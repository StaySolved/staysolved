// components/app/RBAC/UserRoleAssignment.js
// The people in a list on the left, the chosen person's role on the right

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import LabelledGroup from '../common/Form/LabelledGroup';
import { useTranslation } from 'react-i18next';
import { api } from '../../../utils/apiClient';
import { mixins } from '../../../styles/app/theme';
import {
  ErrorMessage,
  SuccessMessage,
  Select,
  Th,
  Td,
  LoadingSpinner,
  EmptyState,
  FormListGrid,
  StickyFormCard,
  ListCard,
  ListCardHeader,
  ListCardTitle,
  CountBadge,
  FormHeader,
  FormTitle,
  FormContent,
  FormCloseButton,
  ControlsBar,
  SubmitButton,
  MgmtSearchContainer as SearchContainer,
  MgmtSearchIcon as SearchIcon,
  MgmtSearchInput as SearchInput,
  MgmtResponsiveTable as ResponsiveTable,
  MgmtTableContainer as TableContainer,
  MgmtActionButton as ActionButton,
  MgmtCardBody as CardBody,
  MgmtStyledButton as StyledButton,
  IconActionButton,
  Spin
} from '../common';
import { 
  Users, 
  UserPlus,
  CheckCircle,
  AlertCircle, 
  X, 
  RefreshCw,
  Save,
  Settings
} from 'lucide-react';
import { errorMessage } from '../../../i18n/errors';
import { pressable } from '../../../utils/pressable';

// ==================== STYLED COMPONENTS ====================

const Form = styled.form`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

const FormGroup = styled(LabelledGroup)`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[2]};
`;

const Label = styled.label`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const EmptyFormState = styled.div`
  ${mixins.flexCenter};
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[6]};
  text-align: center;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const EmptyFormIcon = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;

const EmptyFormText = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const UserInfoCard = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const UserInfoName = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const UserInfoEmail = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const UserInfoRole = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.primary.text};
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

const AdditionalRolesSection = styled.div`
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const AdditionalRolesLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;

const AdditionalRolesList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const AdditionalRoleTag = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ theme }) => theme.colors.primary.main}15;
  color: ${({ theme }) => theme.colors.primary.text};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const NoAdditionalRoles = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  font-style: italic;
`;


const FilterContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[3]};
  flex: 1;
  flex-direction: column;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
  }
`;

const FilterSelect = styled(Select)`
  height: 40px;
  min-width: 150px;
`;

const RadioGroup = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[2]};
`;

const RadioLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  cursor: pointer;
  
  input {
    margin: 0;
  }
`;

const StatusBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  background-color: ${({ theme, $type }) => 
    $type === 'assigned' ? theme.colors.status.success + '20' : theme.colors.status.warning + '20'};
  color: ${({ theme, $type }) => 
    $type === 'assigned' ? theme.colors.status.success : theme.colors.status.warning};
`;

const RoleCountBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 ${({ theme }) => theme.spacing[1]};
  background-color: ${({ theme }) => theme.colors.primary.main}20;
  color: ${({ theme }) => theme.colors.primary.text};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin-left: ${({ theme }) => theme.spacing[1]};
`;

const ClickableRow = styled.tr`
  cursor: pointer;
  transition: background-color ${({ theme }) => theme.transitions.base};
  
  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }

  ${({ $selected, theme }) => $selected && `
    background-color: ${theme.colors.primary.main}10;
    &:hover {
      background-color: ${theme.colors.primary.main}15;
    }
  `}
`;

// ==================== COMPONENT ====================

const UserRoleAssignment = ({ onUpdate }) => {
  const { t } = useTranslation('admin');
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [removingRoleId, setRemovingRoleId] = useState(null);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  
  const [selectedUser, setSelectedUser] = useState(null);
  const [assignmentData, setAssignmentData] = useState({
    roleId: '',
    isPrimary: true
  });

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      
      const [usersResponse, rolesResponse] = await Promise.all([
        api.users.getAll({ limit: 100 }),
        api.rbac.roles.getAll({ isActive: true, limit: 100 })
      ]);
      
      setUsers(usersResponse.data?.users || usersResponse.users || []);
      setRoles(rolesResponse.data?.roles || rolesResponse.roles || []);
    } catch (err) {
      setError(t('userRoleAssignment.loadFailed', { error: errorMessage(err) }));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const getUserRoleStatus = useCallback((user) => {
    return (user.primaryRole || user.dynamicRole || user.role) ? 'assigned' : 'unassigned';
  }, []);

  const getUserPrimaryRoleName = useCallback((user) => {
    if (user.primaryRole) {
      return typeof user.primaryRole === 'object' ? 
        (user.primaryRole.name || user.primaryRole.key || t('userRoleAssignment.unknown')) : user.primaryRole;
    }
    if (user.dynamicRole) {
      return typeof user.dynamicRole === 'object' ? 
        (user.dynamicRole.name || user.dynamicRole.key || t('userRoleAssignment.unknown')) : user.dynamicRole;
    }
    if (user.role) {
      return typeof user.role === 'object' ? 
        (user.role.name || user.role.key || t('userRoleAssignment.unknown')) : user.role;
    }
    return t('userRoleAssignment.noRole');
  }, [t]);

  const getUserAdditionalRoles = useCallback((user) => {
    return user.additionalRoles || [];
  }, []);

  const filteredUsers = useMemo(() => {
    let filtered = users;
    if (searchTerm) {
      filtered = filtered.filter(user =>
        user.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.email?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }
    if (statusFilter !== 'all') {
      filtered = filtered.filter(user => getUserRoleStatus(user) === statusFilter);
    }
    return filtered;
  }, [users, searchTerm, statusFilter, getUserRoleStatus]);

  const totalUsers = users.length;
  const usersWithRoles = users.filter(user => getUserRoleStatus(user) === 'assigned').length;

  const clearMessages = useCallback(() => { setError(''); setSuccess(''); }, []);

  const handleSelectUser = (user) => {
    setSelectedUser(user);
    setAssignmentData({ roleId: '', isPrimary: true });
    clearMessages();
  };

  const handleCancelSelection = () => {
    setSelectedUser(null);
    setAssignmentData({ roleId: '', isPrimary: true });
    clearMessages();
  };

  const handleAssignRole = async (e) => {
    e.preventDefault();
    clearMessages();

    if (!assignmentData.roleId) {
      setError(t('userRoleAssignment.pleaseSelectARole'));
      return;
    }

    setIsSubmitting(true);
    try {
      await api.rbac.users.assignRole(selectedUser._id, {
        roleId: assignmentData.roleId,
        isPrimary: assignmentData.isPrimary
      });
      
      setSuccess(t('userRoleAssignment.roleAssignedSuccessfully'));
      setAssignmentData({ roleId: '', isPrimary: true });
      await fetchData();
      
      // Update selectedUser with fresh data
      const updatedUsers = await api.users.getAll({ limit: 100 });
      const freshUserList = updatedUsers.data?.users || updatedUsers.users || [];
      const freshUser = freshUserList.find(u => u._id === selectedUser._id);
      if (freshUser) {
        setSelectedUser(freshUser);
      }
      
      onUpdate?.();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(t('userRoleAssignment.assignFailed', { error: errorMessage(err) }));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveAdditionalRole = async (roleId) => {
    if (!selectedUser || !roleId) return;
    
    clearMessages();
    setRemovingRoleId(roleId);
    
    try {
      await api.rbac.users.removeRole(selectedUser._id, roleId);
      
      setSuccess(t('userRoleAssignment.additionalRoleRemovedSuccessfully'));
      await fetchData();
      
      // Update selectedUser with fresh data
      const updatedUsers = await api.users.getAll({ limit: 100 });
      const freshUserList = updatedUsers.data?.users || updatedUsers.users || [];
      const freshUser = freshUserList.find(u => u._id === selectedUser._id);
      if (freshUser) {
        setSelectedUser(freshUser);
      }
      
      onUpdate?.();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(t('userRoleAssignment.removeFailed', { error: errorMessage(err) }));
    } finally {
      setRemovingRoleId(null);
    }
  };

  if (loading) return <LoadingSpinner message={t('userRoleAssignment.loadingUsers')} />;

  const selectedUserAdditionalRoles = selectedUser ? getUserAdditionalRoles(selectedUser) : [];

  return (
    <>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {success && <SuccessMessage>{success}</SuccessMessage>}

      <FormListGrid $formWidth="350px">
        {/* List Section - LEFT */}
        <ListCard>
          <ListCardHeader>
            <ListCardTitle>
              <Users size={20} />
              {t('userRoleAssignment.users')}
              <CountBadge>{t('userRoleAssignment.assigned', { usersWithRoles, totalUsers })}</CountBadge>
            </ListCardTitle>
          </ListCardHeader>

          <ControlsBar>
            <FilterContainer>
              <SearchContainer>
                <SearchIcon size={16} />
                <SearchInput
                  type="text"
                  aria-label={t('userRoleAssignment.searchUsers')}
                  placeholder={t('userRoleAssignment.searchUsers')}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </SearchContainer>
              <FilterSelect
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">{t('userRoleAssignment.allUsers')}</option>
                <option value="assigned">{t('userRoleAssignment.withRoles')}</option>
                <option value="unassigned">{t('userRoleAssignment.withoutRoles')}</option>
              </FilterSelect>
            </FilterContainer>
            <StyledButton $variant="outline" onClick={() => { fetchData(); clearMessages(); }}>
              <RefreshCw size={16} />
              {t('userRoleAssignment.refresh')}
            </StyledButton>
          </ControlsBar>

          <CardBody>
            {filteredUsers.length === 0 ? (
              <EmptyState
                icon={Users}
                title={t('userRoleAssignment.noUsersFound')}
                message={searchTerm ? t('userRoleAssignment.tryAdjustingYourSearch') : t('userRoleAssignment.noUsersAvailable')}
              />
            ) : (
              <TableContainer>
                <ResponsiveTable>
                  <thead>
                    <tr>
                      <Th>{t('userRoleAssignment.name')}</Th>
                      <Th>{t('userRoleAssignment.email')}</Th>
                      <Th>{t('userRoleAssignment.roles')}</Th>
                      <Th>{t('userRoleAssignment.status')}</Th>
                      <Th>{t('userRoleAssignment.action')}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map(user => {
                      const roleStatus = getUserRoleStatus(user);
                      const isSelected = selectedUser?._id === user._id;
                      const additionalRolesCount = getUserAdditionalRoles(user).length;
                      
                      return (
                        <ClickableRow 
                          key={user._id} 
                          $selected={isSelected}
                          {...pressable(() => handleSelectUser(user))}
                        >
                          <Td data-label={t('userRoleAssignment.name')}>{user.name}</Td>
                          <Td data-label={t('userRoleAssignment.email')}>{user.email}</Td>
                          <Td data-label={t('userRoleAssignment.roles')}>
                            {getUserPrimaryRoleName(user)}
                            {additionalRolesCount > 0 && (
                              <RoleCountBadge title={t('userRoleAssignment.additionalRoleS', { additionalRolesCount })}>
                                +{additionalRolesCount}
                              </RoleCountBadge>
                            )}
                          </Td>
                          <Td data-label={t('userRoleAssignment.status')}>
                            <StatusBadge $type={roleStatus}>
                              {roleStatus === 'assigned' ? (
                                <><CheckCircle size={12} /> {t('userRoleAssignment.assigned2')}</>
                              ) : (
                                <><AlertCircle size={12} /> {t('userRoleAssignment.noRole')}</>
                              )}
                            </StatusBadge>
                          </Td>
                          <Td>
                            <ActionButton 
                              onClick={(e) => { e.stopPropagation(); handleSelectUser(user); }}
                              $variant={isSelected ? 'primary' : 'secondary'}
                            >
                              <UserPlus size={14} /> 
                              {isSelected ? t('userRoleAssignment.selected') : t('userRoleAssignment.select')}
                            </ActionButton>
                          </Td>
                        </ClickableRow>
                      );
                    })}
                  </tbody>
                </ResponsiveTable>
              </TableContainer>
            )}
          </CardBody>
        </ListCard>

        {/* Form Section - RIGHT */}
        <StickyFormCard>
          <FormHeader>
            <FormTitle>
              <Settings size={20} />
              {t('userRoleAssignment.assignRole')}
            </FormTitle>
            {selectedUser && (
              <FormCloseButton type="button" onClick={handleCancelSelection}>
                <X size={20} />
              </FormCloseButton>
            )}
          </FormHeader>
          <FormContent>
            {selectedUser ? (
              <>
                <UserInfoCard>
                  <UserInfoName>{selectedUser.name}</UserInfoName>
                  <UserInfoEmail>{selectedUser.email}</UserInfoEmail>
                  <UserInfoRole>{t('userRoleAssignment.primary', { selectedUser: getUserPrimaryRoleName(selectedUser) })}</UserInfoRole>
                  
                  <AdditionalRolesSection>
                    <AdditionalRolesLabel>{t('userRoleAssignment.additionalRoles')}</AdditionalRolesLabel>
                    <AdditionalRolesList>
                      {selectedUserAdditionalRoles.length > 0 ? (
                        selectedUserAdditionalRoles.map(role => (
                          <AdditionalRoleTag key={role.id || role._id}>
                            {role.name || role.key || t('userRoleAssignment.unknown')}
                            <IconActionButton
                              $variant="danger"
                              type="button"
                              onClick={() => handleRemoveAdditionalRole(role.id || role._id)}
                              disabled={removingRoleId === (role.id || role._id)}
                              title={t('userRoleAssignment.removeThisAdditionalRole')}
                            >
                              <X size={12} />
                            </IconActionButton>
                          </AdditionalRoleTag>
                        ))
                      ) : (
                        <NoAdditionalRoles>{t('userRoleAssignment.noneAssigned')}</NoAdditionalRoles>
                      )}
                    </AdditionalRolesList>
                  </AdditionalRolesSection>
                </UserInfoCard>

                <Form onSubmit={handleAssignRole}>
                  <FormGroup>
                    <Label htmlFor="role-select">{t('userRoleAssignment.selectRole')}</Label>
                    <Select
                      id="role-select"
                      value={assignmentData.roleId}
                      onChange={(e) => setAssignmentData(prev => ({ ...prev, roleId: e.target.value }))}
                      disabled={isSubmitting}
                      required
                    >
                      <option value="">{t('userRoleAssignment.chooseARole')}</option>
                      {roles.map(role => (
                        <option key={role._id} value={role._id}>
                          {role.name || role.key || t('userRoleAssignment.unknown')}
                        </option>
                      ))}
                    </Select>
                  </FormGroup>

                  <FormGroup>
                    <Label>{t('userRoleAssignment.roleType')}</Label>
                    <RadioGroup>
                      <RadioLabel>
                        <input
                          type="radio"
                          name="roleType"
                          checked={assignmentData.isPrimary === true}
                          onChange={() => setAssignmentData(prev => ({ ...prev, isPrimary: true }))}
                          disabled={isSubmitting}
                        />
                        {t('userRoleAssignment.primaryRoleReplacesCurrent')}
                      </RadioLabel>
                      <RadioLabel>
                        <input
                          type="radio"
                          name="roleType"
                          checked={assignmentData.isPrimary === false}
                          onChange={() => setAssignmentData(prev => ({ ...prev, isPrimary: false }))}
                          disabled={isSubmitting}
                        />
                        {t('userRoleAssignment.additionalRole')}
                      </RadioLabel>
                    </RadioGroup>
                  </FormGroup>

                  <SubmitButton type="submit" disabled={isSubmitting || !assignmentData.roleId}>
                    {isSubmitting ? (
                      <><Spin><RefreshCw size={16} /></Spin> {t('userRoleAssignment.assigning')}</>
                    ) : (
                      <><Save size={16} /> {t('userRoleAssignment.assignRole')}</>
                    )}
                  </SubmitButton>
                </Form>
              </>
            ) : (
              <EmptyFormState>
                <EmptyFormIcon>
                  <Users size={48} />
                </EmptyFormIcon>
                <EmptyFormText>
                  {t('userRoleAssignment.selectAUserFromThe')}
                </EmptyFormText>
              </EmptyFormState>
            )}
          </FormContent>
        </StickyFormCard>
      </FormListGrid>
    </>
  );
};

UserRoleAssignment.propTypes = {
  onUpdate: PropTypes.func
};

export default UserRoleAssignment;
