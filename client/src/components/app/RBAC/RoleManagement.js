// components/app/RBAC/RoleManagement.js
// Roles (list left, form right). What a role holds is set as a level per area with a few
// single ticks (RoleLevels); "Show every permission" lists each one as before.

import { useState, useEffect, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { api } from '../../../utils/apiClient';
import { usePlantTerms, usePlantSettings } from '../../../hooks';
import { mixins } from '../../../styles/app/theme';
import {
  ErrorMessage,
  SuccessMessage,
  MessageBanner,
  TextArea,
  Th,
  Td,
  LoadingSpinner,
  EmptyState,
  ConfirmationModal,
  ElectronicSignatureModal,
  FormGroup,
  InputLabel,
  HelperText,
  Select,
  IconActionButton,
  SimpleCheckbox,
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
  MgmtCardBody as CardBody,
  MgmtStyledButton as StyledButton,
  MgmtStyledInput as StyledInput,
  Spin
} from '../common';
import { 
  Plus, 
  Edit3, 
  Copy,
  Trash2, 
  Save,
  X,
  Shield,
  Settings,
  RefreshCw,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { errorMessage } from '../../../i18n/errors';
import RoleLevels from './RoleLevels';

// A role's key is made from its name: lower-case letters and underscores
const keyFromName = name => name.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z_]/g, '');

// The Administrator's role: it holds the one permission that is every permission, and is not copied
const holdsEverything = role => role.isSystem || (role.permissions || []).some(permission => permission.key === 'SUPER_ADMIN');

// ==================== STYLED COMPONENTS ====================

const Form = styled.form`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

const ControlsRight = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  flex-wrap: wrap;
`;

const CheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
  white-space: nowrap;
  
  input {
    width: 16px;
    height: 16px;
    accent-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const TableActionButtons = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
`;

const SystemBadge = styled.span`
  background-color: ${({ theme }) => theme.colors.neutral.text.secondary}20;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  text-transform: uppercase;
`;

// Permission selector - compact collapsible
const PermissionSection = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const PermissionCategoryContainer = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  overflow: hidden;
`;

const PermissionCategoryHeader = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: none;
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  text-transform: capitalize;
  
  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

const CategoryInfo = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const CategoryCount = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  padding: ${({ theme }) => `2px ${theme.spacing[2]}`};
  background-color: ${({ theme, $hasSelected }) => 
    $hasSelected ? theme.colors.primary.main : theme.colors.neutral.background.dark};
  color: ${({ theme, $hasSelected }) => 
    $hasSelected ? theme.colors.neutral.white : theme.colors.neutral.text.secondary};
  border-radius: ${({ theme }) => theme.borderRadius.full};
`;

const PermissionCategoryContent = styled.div`
  display: ${({ $isOpen }) => ($isOpen ? 'flex' : 'none')};
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => theme.spacing[2]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  max-height: 300px;
  overflow-y: auto;
`;

const ShowEvery = styled.button`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  margin: ${({ theme }) => theme.spacing[3]} 0 ${({ theme }) => theme.spacing[2]};
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.primary.main};
`;

const PermissionCheckbox = styled.label`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => theme.spacing[2]};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  background-color: ${({ $checked, theme }) =>
    $checked ? theme.colors.primary.main + '10' : 'transparent'};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }

  input {
    margin: 2px 0 0 0;
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    accent-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const PermissionInfo = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`;

const PermissionName = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  line-height: 1.3;
`;

const PermissionDescription = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;

// The offer to add the starting roles the plant has none of: words, then the button
const StartersNote = styled(MessageBanner)`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  margin: ${({ theme }) => theme.spacing[3]};
`;

// ==================== COMPONENT ====================

const RoleManagement = ({ onUpdate }) => {
  const { t } = useTranslation(['admin', 'nav']);
  const terms = usePlantTerms();
  // The pages a role can land on: the ones a menu lists, of what is switched on
  const { pages, isModuleOn } = usePlantSettings();
  const startPages = useMemo(() => (pages || [])
    .filter(page => page.menu?.length && !/[:*]/.test(page.path) && isModuleOn(page.module))
    .map(page => ({ to: page.path, label: t(`nav:menu.${page.menu[0].label}`, { line: terms.line, lines: terms.lines, toolings: terms.toolings, products: terms.products }) }))
    .sort((a, b) => a.label.localeCompare(b.label)), [pages, isModuleOn, t, terms]);
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [newPermissions, setNewPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showSystemRoles, setShowSystemRoles] = useState(true);
  const [editingRole, setEditingRole] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState({});
  // Every permission as a tick, under the levels (for a plant that wants the detail)
  const [showEvery, setShowEvery] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState(null);

  const [formData, setFormData] = useState({
    name: '',
    key: '',
    description: '',
    duties: '',
    startPage: '',
    permissions: [],
    requiresTwoFactor: false,
    // The kind of starting role a copy was made from, if any
    starter: null,
    // The role above this one: where its people report when nobody is set for them
    reportsTo: ''
  });
  // The kinds of starting role this plant has none of
  const [missingStarters, setMissingStarters] = useState([]);
  const [signatureModal, setSignatureModal] = useState({ isOpen: false, error: '' });

  // Group permissions by category
  const permissionsByCategory = useMemo(() => {
    const grouped = {};
    permissions.forEach(perm => {
      const category = perm.category || 'other';
      if (!grouped[category]) grouped[category] = [];
      grouped[category].push(perm);
    });
    return Object.keys(grouped).sort().reduce((acc, key) => {
      acc[key] = grouped[key].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      return acc;
    }, {});
  }, [permissions]);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      
      const [rolesResponse, permissionsResponse, startersResponse] = await Promise.all([
        api.rbac.roles.getAll({ isActive: 'all', limit: 100 }),
        api.rbac.permissions.getAll({ isActive: true, limit: 500 }),
        // The page works without it: the offer to add the starting roles is then not made
        api.rbac.roles.starters().catch(() => null)
      ]);
      setMissingStarters((startersResponse?.data?.starters || []).filter(starter => !starter.exists));
      
      setRoles(rolesResponse.data?.roles || rolesResponse.roles || []);
      setPermissions(permissionsResponse.data?.permissions || permissionsResponse.permissions || []);
      setNewPermissions(permissionsResponse.data?.newPermissions || []);
    } catch (err) {
      setError(t('roleManagement.loadFailed', { error: errorMessage(err) }));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filteredRoles = useMemo(() => {
    let filtered = roles;
    if (searchTerm) {
      filtered = filtered.filter(role =>
        role.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        role.key?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }
    if (!showSystemRoles) {
      filtered = filtered.filter(role => !role.isSystem);
    }
    return filtered;
  }, [roles, searchTerm, showSystemRoles]);

  const clearMessages = useCallback(() => { setError(''); setSuccess(''); }, []);

  const resetForm = useCallback(() => {
    setFormData({ name: '', key: '', description: '', duties: '', startPage: '', permissions: [], requiresTwoFactor: false, starter: null, reportsTo: '' });
    setExpandedCategories({});
  }, []);

  // Check if permissions changed compared to the editing role
  const permissionsChanged = editingRole && (() => {
    const original = (editingRole.permissions || []).map(p => (p._id || p).toString()).sort();
    const current = [...formData.permissions].map(p => p.toString()).sort();
    if (original.length !== current.length) return true;
    return original.some((id, i) => id !== current[i]);
  })();

  const handleSubmit = async (e, signatureFields = null) => {
    if (e) e.preventDefault();
    clearMessages();

    if (!formData.name?.trim() || !formData.description?.trim()) {
      setError(t('roleManagement.nameAndDescriptionAreRequired'));
      return;
    }
    if (!editingRole && (!formData.key?.trim() || !/^[a-z_]+$/.test(formData.key))) {
      setError(t('roleManagement.validRoleKeyIsRequired'));
      return;
    }

    // If editing and permissions changed, require electronic signature
    if (editingRole && permissionsChanged && !signatureFields) {
      setSignatureModal({ isOpen: true, error: '' });
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingRole) {
        const updatePayload = {
          name: formData.name.trim(),
          description: formData.description.trim(),
          duties: formData.duties.trim(),
          startPage: formData.startPage || '',
          requiresTwoFactor: formData.requiresTwoFactor,
          isActive: true,
          reportsTo: formData.reportsTo || null,
          ...(permissionsChanged ? { permissions: formData.permissions } : {}),
          ...(signatureFields || {})
        };
        await api.rbac.roles.update(editingRole._id, updatePayload);
        setSuccess(t('roleManagement.roleUpdatedSuccessfully'));
      } else {
        await api.rbac.roles.create({
          name: formData.name.trim(),
          key: formData.key.trim().toLowerCase(),
          description: formData.description.trim(),
          duties: formData.duties.trim(),
          startPage: formData.startPage || '',
          permissions: formData.permissions,
          requiresTwoFactor: formData.requiresTwoFactor,
          ...(formData.starter && { starter: formData.starter }),
          ...(formData.reportsTo && { reportsTo: formData.reportsTo })
        });
        setSuccess(t('roleManagement.roleCreatedSuccessfully'));
      }

      setEditingRole(null);
      resetForm();
      setSignatureModal({ isOpen: false, error: '' });
      await fetchData();
      onUpdate?.();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      const msg = t('roleManagement.saveFailed', { error: errorMessage(err) });
      if (signatureFields) {
        setSignatureModal(prev => ({ ...prev, error: errorMessage(err, 'admin:roleManagement.verificationFailed') }));
      } else {
        setError(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // The form opens with the groups in which the role holds something
  const openGroupsOf = (role) => {
    const expanded = {};
    Object.keys(permissionsByCategory).forEach(cat => {
      const catPermIds = permissionsByCategory[cat].map(p => p._id);
      expanded[cat] = role.permissions?.some(p => catPermIds.includes(p._id || p));
    });
    setExpandedCategories(expanded);
  };

  const handleEdit = (role) => {
    setEditingRole(role);
    setFormData({
      name: role.name || '',
      key: role.key || '',
      description: role.description || '',
      duties: role.duties || '',
      startPage: role.startPage || '',
      permissions: role.permissions ? role.permissions.map(p => p._id || p) : [],
      requiresTwoFactor: role.requiresTwoFactor || false,
      starter: role.starter || null,
      reportsTo: role.reportsTo?._id || role.reportsTo || ''
    });
    openGroupsOf(role);
    clearMessages();
  };

  // A copy: the form opens as a new role with what this one holds, to rename and change
  const handleCopy = (role) => {
    setEditingRole(null);
    setFormData({
      name: t('roleManagement.copyOf', { name: role.name }),
      key: keyFromName(t('roleManagement.copyOf', { name: role.name })),
      description: role.description || '',
      duties: role.duties || '',
      startPage: role.startPage || '',
      permissions: role.permissions ? role.permissions.map(p => p._id || p) : [],
      requiresTwoFactor: role.requiresTwoFactor || false,
      starter: role.starter || null,
      reportsTo: role.reportsTo?._id || role.reportsTo || ''
    });
    openGroupsOf(role);
    clearMessages();
  };

  // A role for each kind of starting role the plant has none of
  const addStarters = async () => {
    try {
      const res = await api.rbac.roles.addStarters();
      setSuccess(t('roleManagement.startersAdded', { count: res.data?.added?.length || 0 }));
      await fetchData();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const handleCancelEdit = () => {
    setEditingRole(null);
    resetForm();
    clearMessages();
  };

  const handleDelete = (role) => {
    if (role.isSystem) { setError(t('roleManagement.cannotDeleteSystemRoles')); return; }
    setConfirmDialog({
      title: t('roleManagement.deleteRole'),
      message: t('roleManagement.areYouSureYouWant'),
      itemName: role.name,
      warningMessage: t('roleManagement.usersAssignedToThisRole'),
      variant: 'danger',
      confirmText: t('roleManagement.delete'),
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          await api.rbac.roles.delete(role._id);
          setSuccess(t('roleManagement.roleDeletedSuccessfully'));
          await fetchData();
          onUpdate?.();
          setTimeout(() => setSuccess(''), 3000);
        } catch (err) {
          setError(t('roleManagement.deleteFailed', { error: errorMessage(err) }));
        }
      }
    });
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value,
      ...(name === 'name' && !editingRole && {
        key: keyFromName(value)
      })
    }));
  };

  const handlePermissionChange = (permissionId, checked) => {
    setFormData(prev => ({
      ...prev,
      permissions: checked
        ? [...prev.permissions, permissionId]
        : prev.permissions.filter(id => id !== permissionId)
    }));
  };

  const toggleCategory = (category) => {
    setExpandedCategories(prev => ({ ...prev, [category]: !prev[category] }));
  };

  const getSelectedCountForCategory = (category) => {
    const catPermIds = permissionsByCategory[category]?.map(p => p._id) || [];
    return formData.permissions.filter(id => catPermIds.includes(id)).length;
  };

  const renderPermissionName = (permission) => {
    if (typeof permission === 'string') return permission;
    return permission?.name || permission?.key || t('roleManagement.unknown');
  };

  if (loading) return <LoadingSpinner message={t('roleManagement.loadingRoles')} />;

  return (
    <>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {success && <SuccessMessage>{success}</SuccessMessage>}
      {/* A newer version's permissions are given to no role: say which, until someone holds them */}
      {newPermissions.length > 0 && (
        <MessageBanner $variant="info" role="status">
          {t('roleManagement.newPermissions', { count: newPermissions.length, names: newPermissions.map(p => p.name).join(', ') })}
        </MessageBanner>
      )}

      <FormListGrid>
        {/* List Section - LEFT */}
        <ListCard>
          <ListCardHeader>
            <ListCardTitle>
              <Shield size={20} />
              {t('roleManagement.roles')}
              <CountBadge>{t('roleManagement.total', { count: filteredRoles.length })}</CountBadge>
            </ListCardTitle>
          </ListCardHeader>

          {/* The kinds of role the app knows how to start that this plant has none of */}
          {missingStarters.length > 0 && (
            <StartersNote data-testid="missing-starters">
              <span>{t('roleManagement.startersMissing', { count: missingStarters.length, names: missingStarters.map(starter => starter.name).join(', ') })}</span>
              <StyledButton type="button" $variant="outline" onClick={addStarters}>{t('roleManagement.addStarters')}</StyledButton>
            </StartersNote>
          )}

          <ControlsBar>
            <SearchContainer>
              <SearchIcon size={16} />
              <SearchInput
                type="text"
                aria-label={t('roleManagement.searchRoles')}
                placeholder={t('roleManagement.searchRoles')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </SearchContainer>

            <ControlsRight>
              <CheckboxLabel>
                <input
                  type="checkbox"
                  checked={showSystemRoles}
                  onChange={(e) => setShowSystemRoles(e.target.checked)}
                />
                {t('roleManagement.showSystemRoles')}
              </CheckboxLabel>
              <StyledButton $variant="outline" onClick={() => { fetchData(); clearMessages(); }}>
                <RefreshCw size={16} />
                {t('roleManagement.refresh')}
              </StyledButton>
            </ControlsRight>
          </ControlsBar>

          <CardBody>
            {filteredRoles.length === 0 ? (
              <EmptyState
                icon={Shield}
                title={t('roleManagement.noRolesFound')}
                message={searchTerm ? t('roleManagement.tryAdjustingYourSearch') : t('roleManagement.createYourFirstRole')}
              />
            ) : (
              <TableContainer>
                <ResponsiveTable>
                  <thead>
                    <tr>
                      <Th>{t('roleManagement.name')}</Th>
                      <Th>{t('roleManagement.permissions')}</Th>
                      <Th>{t('roleManagement.type')}</Th>
                      <Th>{t('roleManagement.actions')}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRoles.map(role => (
                      <tr key={role._id}>
                        <Td data-label={t('roleManagement.name')}>{role.name || t('roleManagement.unnamed')}</Td>
                        <Td data-label={t('roleManagement.permissions')}>{role.permissions?.length || 0}</Td>
                        <Td data-label={t('roleManagement.type')}>{role.isSystem && <SystemBadge>{t('roleManagement.system')}</SystemBadge>}</Td>
                        <Td>
                          <TableActionButtons>
                            <IconActionButton onClick={() => handleEdit(role)} title={t('roleManagement.editRole')}>
                              <Edit3 size={15} />
                            </IconActionButton>
                            {!holdsEverything(role) && (
                              <IconActionButton onClick={() => handleCopy(role)} title={t('roleManagement.copyRole', { name: role.name })}>
                                <Copy size={15} />
                              </IconActionButton>
                            )}
                            {!role.isSystem && (
                              <IconActionButton onClick={() => handleDelete(role)} $variant="danger" title={t('roleManagement.deleteRole2')}>
                                <Trash2 size={15} />
                              </IconActionButton>
                            )}
                          </TableActionButtons>
                        </Td>
                      </tr>
                    ))}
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
              {editingRole ? t('roleManagement.editRole2') : t('roleManagement.addRole')}
            </FormTitle>
            {editingRole && (
              <FormCloseButton type="button" onClick={handleCancelEdit}>
                <X size={20} />
              </FormCloseButton>
            )}
          </FormHeader>
          <FormContent>
            <Form onSubmit={handleSubmit}>
              <FormGroup>
                <InputLabel htmlFor="role-name">{t('roleManagement.roleName')}</InputLabel>
                <StyledInput
                  id="role-name"
                  name="name"
                  placeholder={t('roleManagement.eGProductionManager')}
                  value={formData.name}
                  onChange={handleInputChange}
                  disabled={isSubmitting}
                  required
                />
              </FormGroup>

              <FormGroup>
                <InputLabel htmlFor="role-description">{t('roleManagement.description')}</InputLabel>
                <TextArea
                  id="role-description"
                  name="description"
                  placeholder={t('roleManagement.briefDescription')}
                  value={formData.description}
                  onChange={handleInputChange}
                  disabled={isSubmitting}
                  rows={2}
                  required
                />
              </FormGroup>

              <FormGroup>
                <InputLabel htmlFor="role-start">{t('roleManagement.startPage')}</InputLabel>
                <Select id="role-start" name="startPage" value={formData.startPage} onChange={handleInputChange} disabled={isSubmitting}>
                  <option value="">{t('roleManagement.startUsual')}</option>
                  {startPages.map(page => <option key={page.to} value={page.to}>{page.label}</option>)}
                </Select>
                <HelperText>{t('roleManagement.startHelp')}</HelperText>
              </FormGroup>

              <FormGroup>
                <InputLabel htmlFor="role-duties">{t('roleManagement.duties')}</InputLabel>
                <TextArea
                  id="role-duties"
                  name="duties"
                  placeholder={t('roleManagement.whatDoesThisRoleDo')}
                  value={formData.duties}
                  onChange={handleInputChange}
                  disabled={isSubmitting}
                  rows={3}
                />
              </FormGroup>

              {/* Where this role's people report when nobody is set for them: to the people
                  in the role above who share their crew or an area */}
              <FormGroup>
                <InputLabel htmlFor="role-above">{t('roleManagement.roleAbove')}</InputLabel>
                <Select id="role-above" name="reportsTo" value={formData.reportsTo} onChange={handleInputChange} disabled={isSubmitting}>
                  <option value="">{t('roleManagement.noRoleAbove')}</option>
                  {roles.filter(role => role._id !== editingRole?._id && !role.deletedAt).map(role => <option key={role._id} value={role._id}>{role.name}</option>)}
                </Select>
                <HelperText>{t('roleManagement.roleAboveHelp')}</HelperText>
              </FormGroup>

              <PermissionSection>
                <InputLabel>{t('roleManagement.permissionsSelected', { count: formData.permissions.length })}</InputLabel>
                <HelperText>{t('roleManagement.levelsHelp')}</HelperText>
                <RoleLevels
                  permissions={permissions}
                  selected={formData.permissions}
                  onChange={ids => setFormData(prev => ({ ...prev, permissions: ids }))}
                  disabled={isSubmitting}
                />
                <ShowEvery type="button" onClick={() => setShowEvery(open => !open)} aria-expanded={showEvery}>
                  {showEvery ? t('roleManagement.hideEvery') : t('roleManagement.showEvery')}
                  {showEvery ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </ShowEvery>

                {showEvery && Object.keys(permissionsByCategory).map(category => {
                  const selectedCount = getSelectedCountForCategory(category);
                  const totalCount = permissionsByCategory[category].length;
                  const isOpen = expandedCategories[category];
                  
                  return (
                    <PermissionCategoryContainer key={category}>
                      <PermissionCategoryHeader type="button" onClick={() => toggleCategory(category)}>
                        <CategoryInfo>
                          <span>{t(`roleManagement.groups.${category}`, { defaultValue: category.replace(/_/g, ' '), lines: terms.lower.lines })}</span>
                          <CategoryCount $hasSelected={selectedCount > 0}>
                            {selectedCount}/{totalCount}
                          </CategoryCount>
                        </CategoryInfo>
                        {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </PermissionCategoryHeader>
                      
                      <PermissionCategoryContent $isOpen={isOpen}>
                        {permissionsByCategory[category].map(permission => (
                          <PermissionCheckbox
                            key={permission._id}
                            $checked={formData.permissions.includes(permission._id)}
                          >
                            <input
                              type="checkbox"
                              checked={formData.permissions.includes(permission._id)}
                              onChange={(e) => handlePermissionChange(permission._id, e.target.checked)}
                              disabled={isSubmitting}
                            />
                            <PermissionInfo>
                              <PermissionName>{renderPermissionName(permission)}</PermissionName>
                              {permission.description && (
                                <PermissionDescription>{permission.description}</PermissionDescription>
                              )}
                            </PermissionInfo>
                          </PermissionCheckbox>
                        ))}
                      </PermissionCategoryContent>
                    </PermissionCategoryContainer>
                  );
                })}
              </PermissionSection>

              <FormGroup>
                <SimpleCheckbox>
                  <input
                    type="checkbox"
                    checked={formData.requiresTwoFactor}
                    onChange={(e) => setFormData(prev => ({ ...prev, requiresTwoFactor: e.target.checked }))}
                    disabled={isSubmitting}
                  />
                  {t('roleManagement.requireTwoFactorAuthentication')}
                </SimpleCheckbox>
                <HelperText>{t('roleManagement.usersWithThisRoleMust')}</HelperText>
              </FormGroup>

              <SubmitButton type="submit" disabled={isSubmitting || !formData.name?.trim() || !formData.description?.trim()}>
                {isSubmitting ? (
                  <><Spin><RefreshCw size={16} /></Spin> {t('roleManagement.saving')}</>
                ) : (
                  <>{editingRole ? <Save size={16} /> : <Plus size={16} />} {editingRole ? t('roleManagement.updateRole') : t('roleManagement.addRole')}</>
                )}
              </SubmitButton>
            </Form>
          </FormContent>
        </StickyFormCard>
      </FormListGrid>

      <ConfirmationModal
        isOpen={!!confirmDialog}
        onClose={() => setConfirmDialog(null)}
        onConfirm={confirmDialog?.onConfirm || (() => {})}
        title={confirmDialog?.title || t('roleManagement.confirm')}
        message={confirmDialog?.message || t('roleManagement.areYouSure')}
        itemName={confirmDialog?.itemName}
        warningMessage={confirmDialog?.warningMessage}
        variant={confirmDialog?.variant || 'danger'}
        confirmText={confirmDialog?.confirmText || t('roleManagement.confirm')}
      />

      <ElectronicSignatureModal
        isOpen={signatureModal.isOpen}
        onClose={() => setSignatureModal({ isOpen: false, error: '' })}
        onConfirm={(sigFields) => handleSubmit(null, sigFields)}
        title={t('roleManagement.confirmPermissionChanges')}
        description={t('roleManagement.changingRolePermissionsRequiresRe')}
        isLoading={isSubmitting}
        error={signatureModal.error}
      />
    </>
  );
};

RoleManagement.propTypes = {
  onUpdate: PropTypes.func
};

export default RoleManagement;
