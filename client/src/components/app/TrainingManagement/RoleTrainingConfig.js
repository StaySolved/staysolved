// client/src/components/app/TrainingManagement/RoleTrainingConfig.js
// Admin page for managing recurring training requirements per role.
// Role-anchored two-panel layout: select a role on the left, manage its trainings on the right.

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  Plus, Edit3, Trash2, RefreshCw, X, Search, Save,
  ChevronDown, ChevronUp
} from 'lucide-react';
import { api } from '../../../utils/apiClient';
import { useUserPermissions } from '../../../utils/permissions';
import {
  ErrorMessage, SuccessMessage,
  Badge, StatsContainer, StatCardComponent,
  LoadingContainer, EmptyState, IconActionButton, ConfirmationModal,
  ModalBackground, ModalContent, ModalHeader, ModalTitle, CloseButton,
  Button, Td,
  TextInput as FormInput,
  ModalSelect as FormSelect,
  ModalFormActions as ModalActions,
  SimpleCheckbox as CheckboxLabel,
  FormGroup, InputLabel,
  FormListGrid, StickyFormCard, FormHeader, FormTitle, FormContent, FormCloseButton,
  CollapsibleFilterBar, FilterBar, FilterGroup, FilterLabel,
  FilterInput as CommonFilterInput, FilterSelect,
  Spin
} from '../common';
import {
  ListCard, ListCardHeader, ListCardTitle,
  ResponsiveTable, TableContainer, TableActionButtons,
  SortableHeader, SortIcon, StyledInput, Form, SubmitButton,
  CountBadge
} from '../AssetManagement/shared';
import { getCategoryVariant, FREQUENCY_OPTIONS } from './trainingHelpers';
import { errorMessage } from '../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================

const SearchWrapper = styled.div`
  position: relative;
  padding: ${({ theme }) => `0 ${theme.spacing[2]} ${theme.spacing[2]}`};

  svg {
    position: absolute;
    left: ${({ theme }) => theme.spacing[4]};
    top: 50%;
    transform: translateY(-50%);
    color: ${({ theme }) => theme.colors.neutral.text.tertiary};
    pointer-events: none;
  }
`;

const SearchInput = styled(FormInput)`
  padding-left: ${({ theme }) => theme.spacing[8]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const TrainingSelectionList = styled.div`
  max-height: 400px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `0 ${theme.spacing[4]} ${theme.spacing[4]}`};
`;

const TrainingSelectionRow = styled.div`
  border: 1px solid ${({ theme, $selected }) =>
    $selected ? theme.colors.primary.main + '40' : theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  padding: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme, $selected }) =>
    $selected ? theme.colors.primary.main + '06' : 'transparent'};
  transition: all ${({ theme }) => theme.transitions.base};
`;

const TrainingCheckRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const TrainingSettingsRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[2]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  flex-wrap: wrap;
`;

const SettingGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 120px;
`;

const SettingLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const SelectedCount = styled.div`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[4]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

// ==================== SORT / FILTER CONFIG ====================

const FILTER_FIELDS = [
  { key: 'training', accessor: (c) => c.training?.title || '' },
  { key: 'category', accessor: (c) => c.training?.category || '' }
];

const SORT_ACCESSORS = {
  training: (c) => c.training?.title || '',
  category: (c) => c.training?.category || '',
  frequency: (c) => c.frequency || '',
  dueDaysOffset: (c) => c.dueDaysOffset ?? 0
};

// ==================== MAIN COMPONENT ====================

const DEFAULT_ADD_SETTINGS = {
  frequency: 'annual',
  dueDaysOffset: 30,
  isMandatory: true
};

const INITIAL_EDIT_STATE = {
  frequency: 'annual',
  dueDaysOffset: 30,
  isMandatory: true
};

function useSortedAndFiltered(items, filters, sortField, sortDirection) {
  return useMemo(() => {
    let result = [...items];

    for (const { key, accessor } of FILTER_FIELDS) {
      if (filters[key]) {
        const search = filters[key].toLowerCase();
        result = result.filter(item => accessor(item).toLowerCase().includes(search));
      }
    }

    if (sortField && SORT_ACCESSORS[sortField]) {
      const accessor = SORT_ACCESSORS[sortField];
      result.sort((a, b) => {
        const aValue = accessor(a);
        const bValue = accessor(b);
        if (typeof aValue === 'string') {
          return sortDirection === 'asc' ? aValue.localeCompare(bValue) : bValue.localeCompare(aValue);
        }
        return sortDirection === 'asc' ? aValue - bValue : bValue - aValue;
      });
    }

    return result;
  }, [items, filters, sortField, sortDirection]);
}

function RoleTrainingConfig({ user }) {
  const { t } = useTranslation('training');
  // Data state
  const [configs, setConfigs] = useState([]);
  const [roles, setRoles] = useState([]);
  const [trainings, setTrainings] = useState([]);

  // UI state
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [selectedRoleId, setSelectedRoleId] = useState('');

  // Edit form state (side panel, matching AssetManagement pattern)
  const [editingConfig, setEditingConfig] = useState(null);
  const [editFormData, setEditFormData] = useState(INITIAL_EDIT_STATE);
  const [isSaving, setIsSaving] = useState(false);

  // Sort & filter state
  const [sortField, setSortField] = useState('training');
  const [sortDirection, setSortDirection] = useState('asc');
  const [filters, setFilters] = useState({ training: '', category: '' });

  // Add modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [addSelections, setAddSelections] = useState({});
  const [isAdding, setIsAdding] = useState(false);
  const [addSearchTerm, setAddSearchTerm] = useState('');

  // Delete confirmation (matching AssetManagement pattern)
  const [confirmDialog, setConfirmDialog] = useState(null);

  const { hasPermission } = useUserPermissions(user);
  const canManage = hasPermission('MANAGE_TRAINING');

  // Fetch all configs (no role filter — derive per-role in useMemo)
  const fetchConfigs = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await api.training.roleConfigs.getAll();
      const allConfigs = response.data?.configs || [];
      setConfigs(allConfigs.filter(c => !c.deletedAt));
    } catch (err) {
      setError(errorMessage(err, 'training:roleTrainingConfig.failedToLoadConfigurations'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchDropdownData = useCallback(async () => {
    try {
      const [rolesRes, trainingsRes] = await Promise.all([
        api.rbac.roles.getAll({ isActive: 'true' }),
        api.training.getForDropdown()
      ]);
      setRoles(rolesRes.data?.roles || []);
      setTrainings(trainingsRes.data?.trainings || []);
    } catch (err) {
      setError(errorMessage(err, 'training:roleTrainingConfig.failedToLoadRolesTrainings'));
    }
  }, []);

  useEffect(() => { fetchConfigs(); }, [fetchConfigs]);
  useEffect(() => { fetchDropdownData(); }, [fetchDropdownData]);

  // Auto-select first role when roles load
  useEffect(() => {
    if (roles.length > 0 && !selectedRoleId) {
      setSelectedRoleId(roles[0]._id);
    }
  }, [roles, selectedRoleId]);

  // Clear success after 3s
  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  // Derived data
  const roleConfigCounts = useMemo(() => {
    const counts = {};
    configs.forEach(c => {
      const rid = c.role?._id;
      if (rid) counts[rid] = (counts[rid] || 0) + 1;
    });
    return counts;
  }, [configs]);

  const roleConfigs = useMemo(() =>
    configs.filter(c => c.role?._id === selectedRoleId),
    [configs, selectedRoleId]
  );

  const selectedRoleName = useMemo(() =>
    roles.find(r => r._id === selectedRoleId)?.name || '',
    [roles, selectedRoleId]
  );

  const availableTrainings = useMemo(() => {
    const assignedIds = new Set(roleConfigs.map(c => c.training?._id));
    let available = trainings.filter(t => !assignedIds.has(t._id));
    if (addSearchTerm) {
      const term = addSearchTerm.toLowerCase();
      available = available.filter(t =>
        t.title.toLowerCase().includes(term) || t.category?.toLowerCase().includes(term)
      );
    }
    return available;
  }, [trainings, roleConfigs, addSearchTerm]);

  const stats = useMemo(() => ({
    total: roleConfigs.length,
    mandatory: roleConfigs.filter(c => c.isMandatory).length,
    optional: roleConfigs.filter(c => !c.isMandatory).length
  }), [roleConfigs]);

  const hasFilters = useMemo(() => Object.values(filters).some(v => Boolean(v)), [filters]);
  const activeFilterCount = useMemo(() => Object.values(filters).filter(v => Boolean(v)).length, [filters]);

  const sortedAndFilteredConfigs = useSortedAndFiltered(roleConfigs, filters, sortField, sortDirection);

  const getFrequencyLabel = (freq) =>
    FREQUENCY_OPTIONS.find(f => f.value === freq)?.label || freq;

  // ---- Sort / Filter handlers ----
  const handleSort = useCallback((field) => {
    if (sortField === field) {
      setSortDirection(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  }, [sortField]);

  const handleFilterChange = useCallback((key) => (e) => {
    setFilters(prev => ({ ...prev, [key]: e.target.value }));
  }, []);

  // ---- Edit handlers (form panel, like AssetManagement) ----
  const handleEdit = useCallback((config) => {
    setEditingConfig(config);
    setEditFormData({
      frequency: config.frequency || 'annual',
      dueDaysOffset: config.dueDaysOffset ?? 30,
      isMandatory: config.isMandatory ?? true
    });
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingConfig(null);
    setEditFormData(INITIAL_EDIT_STATE);
  }, []);

  const handleSaveEdit = useCallback(async (e) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    try {
      await api.training.roleConfigs.update(editingConfig._id, {
        frequency: editFormData.frequency,
        dueDaysOffset: parseInt(editFormData.dueDaysOffset),
        isMandatory: editFormData.isMandatory
      });
      setSuccess(t('roleTrainingConfig.configurationUpdated'));
      setEditingConfig(null);
      setEditFormData(INITIAL_EDIT_STATE);
      fetchConfigs();
    } catch (err) {
      setError(errorMessage(err, 'training:roleTrainingConfig.failedToUpdateConfiguration'));
    } finally {
      setIsSaving(false);
    }
  }, [editingConfig, editFormData, fetchConfigs, t]);

  // ---- Delete handler (ConfirmationModal state pattern, like AssetManagement) ----
  const handleDelete = useCallback((config) => {
    setConfirmDialog({
      title: t('roleTrainingConfig.removeTraining'),
      message: t('roleTrainingConfig.removeFromRoleRequirementsActive', { title: config.training?.title, selectedRoleName }),
      onConfirm: async () => {
        try {
          await api.training.roleConfigs.delete(config._id);
          setSuccess(t('roleTrainingConfig.trainingRemovedFromRoleActive'));
          fetchConfigs();
          if (editingConfig?._id === config._id) {
            setEditingConfig(null);
            setEditFormData(INITIAL_EDIT_STATE);
          }
        } catch (err) {
          setError(errorMessage(err, 'training:roleTrainingConfig.failedToDelete'));
        }
        setConfirmDialog(null);
      },
      onCancel: () => setConfirmDialog(null)
    });
  }, [selectedRoleName, fetchConfigs, editingConfig, t]);

  // ---- Add modal handlers ----
  const handleOpenAddModal = () => {
    setAddSelections({});
    setAddSearchTerm('');
    setShowAddModal(true);
  };

  const handleToggleTraining = (trainingId) => {
    setAddSelections(prev => {
      const current = prev[trainingId];
      if (current?.selected) {
        const next = { ...prev };
        delete next[trainingId];
        return next;
      }
      return { ...prev, [trainingId]: { ...DEFAULT_ADD_SETTINGS, selected: true } };
    });
  };

  const handleUpdateAddSetting = (trainingId, field, value) => {
    setAddSelections(prev => ({
      ...prev,
      [trainingId]: { ...prev[trainingId], [field]: value }
    }));
  };

  const handleBatchAdd = async () => {
    const selected = Object.entries(addSelections).filter(([, v]) => v.selected);
    if (selected.length === 0) return;

    setIsAdding(true);
    setError(null);
    try {
      const results = await Promise.allSettled(
        selected.map(([trainingId, settings]) =>
          api.training.roleConfigs.create({
            roleId: selectedRoleId,
            trainingId,
            frequency: settings.frequency,
            dueDaysOffset: parseInt(settings.dueDaysOffset),
            isMandatory: settings.isMandatory
          })
        )
      );

      const succeeded = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;
      const totalAssigned = results
        .filter(r => r.status === 'fulfilled')
        .reduce((sum, r) => {
          const ar = r.value?.data?.assignmentResults || r.value?.assignmentResults;
          return sum + (ar?.created || 0);
        }, 0);

      if (failed > 0) {
        setError(t('roleTrainingConfig.trainingSFailedToAdd', { failed }));
      }
      const assignMsg = totalAssigned > 0 ? t('roleTrainingConfig.userAssignmentSCreated', { totalAssigned }) : '';
      setSuccess(t('roleTrainingConfig.trainingSAddedTo', { succeeded, selectedRoleName, assignMsg }));
      setShowAddModal(false);
      fetchConfigs();
    } catch (err) {
      setError(errorMessage(err, 'training:roleTrainingConfig.failedToAddTrainings'));
    } finally {
      setIsAdding(false);
    }
  };

  const selectedAddCount = Object.values(addSelections).filter(v => v.selected).length;

  return (
    <>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {success && <SuccessMessage>{success}</SuccessMessage>}

      <StatsContainer>
        <StatCardComponent title={t('roleTrainingConfig.assignedTrainings')} value={stats.total} variant="blue" />
        <StatCardComponent title={t('roleTrainingConfig.mandatory')} value={stats.mandatory} variant="green" />
        <StatCardComponent title={t('roleTrainingConfig.optional')} value={stats.optional} variant="neutral" />
      </StatsContainer>

      <CollapsibleFilterBar
        title={t('roleTrainingConfig.filterSearch')}
        activeFilterCount={activeFilterCount}
        defaultOpen={true}
      >
        <FilterBar>
          <FilterGroup>
            <FilterLabel>{t('roleTrainingConfig.role')}</FilterLabel>
            <FilterSelect
              value={selectedRoleId}
              onChange={(e) => { setSelectedRoleId(e.target.value); handleCancelEdit(); }}
            >
              {roles.length === 0 && <option value="">{t('roleTrainingConfig.loadingRoles')}</option>}
              {roles.map(role => (
                <option key={role._id} value={role._id}>
                  {role.name} ({roleConfigCounts[role._id] || 0})
                </option>
              ))}
            </FilterSelect>
          </FilterGroup>
          <FilterGroup>
            <FilterLabel>{t('roleTrainingConfig.training')}</FilterLabel>
            <CommonFilterInput
              type="text"
              aria-label={t('roleTrainingConfig.searchTrainings')}
              placeholder={t('roleTrainingConfig.searchTrainings')}
              value={filters.training}
              onChange={handleFilterChange('training')}
            />
          </FilterGroup>
          <FilterGroup>
            <FilterLabel>{t('roleTrainingConfig.category')}</FilterLabel>
            <CommonFilterInput
              type="text"
              aria-label={t('roleTrainingConfig.searchCategories')}
              placeholder={t('roleTrainingConfig.searchCategories')}
              value={filters.category}
              onChange={handleFilterChange('category')}
            />
          </FilterGroup>
        </FilterBar>
      </CollapsibleFilterBar>

      <FormListGrid>
        {/* Training Config List */}
        <ListCard>
          <ListCardHeader>
            <ListCardTitle>
              {t('roleTrainingConfig.trainings', { selectedRoleName })}
              <CountBadge>
                {hasFilters ? t('roleTrainingConfig.totalShown', { total: roleConfigs.length, shown: sortedAndFilteredConfigs.length }) : t('roleTrainingConfig.total', { total: roleConfigs.length })}
              </CountBadge>
            </ListCardTitle>
            <TableActionButtons>
              <IconActionButton onClick={fetchConfigs} title={t('roleTrainingConfig.refresh')}>
                <RefreshCw size={16} />
              </IconActionButton>
              {canManage && (
                <IconActionButton onClick={handleOpenAddModal} title={t('roleTrainingConfig.addTrainings')}>
                  <Plus size={16} />
                </IconActionButton>
              )}
            </TableActionButtons>
          </ListCardHeader>

          {isLoading ? (
                  <LoadingContainer>{t('roleTrainingConfig.loadingConfigurations')}</LoadingContainer>
                ) : sortedAndFilteredConfigs.length === 0 ? (
                  <EmptyState
                    title={hasFilters ? t('roleTrainingConfig.noTrainingsMatchYourFilters') : t('roleTrainingConfig.noTrainingsAssigned')}
                    message={hasFilters ? t('roleTrainingConfig.tryAdjustingYourSearchCriteria') : t('roleTrainingConfig.addRecurringTrainingRequirementsFor', { selectedRoleName })}
                  />
                ) : (
                  <TableContainer>
                    <ResponsiveTable>
                      <thead>
                        <tr>
                          <SortableHeader onClick={() => handleSort('training')}>
                            {t('roleTrainingConfig.training')}
                            {sortField === 'training' && <SortIcon>{sortDirection === 'asc' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</SortIcon>}
                          </SortableHeader>
                          <SortableHeader onClick={() => handleSort('category')}>
                            {t('roleTrainingConfig.category')}
                            {sortField === 'category' && <SortIcon>{sortDirection === 'asc' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</SortIcon>}
                          </SortableHeader>
                          <SortableHeader onClick={() => handleSort('frequency')}>
                            {t('roleTrainingConfig.frequency')}
                            {sortField === 'frequency' && <SortIcon>{sortDirection === 'asc' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</SortIcon>}
                          </SortableHeader>
                          <SortableHeader onClick={() => handleSort('dueDaysOffset')}>
                            {t('roleTrainingConfig.dueOffset')}
                            {sortField === 'dueDaysOffset' && <SortIcon>{sortDirection === 'asc' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</SortIcon>}
                          </SortableHeader>
                          <Td as="th">{t('roleTrainingConfig.mandatory')}</Td>
                          {canManage && <Td as="th">{t('roleTrainingConfig.actions')}</Td>}
                        </tr>
                      </thead>
                      <tbody>
                        {sortedAndFilteredConfigs.map((config) => (
                          <tr key={config._id}>
                            <Td data-label={t('roleTrainingConfig.training')}>{config.training?.title || t('roleTrainingConfig.unknown')}</Td>
                            <Td data-label={t('roleTrainingConfig.category')}>
                              <Badge $variant={getCategoryVariant(config.training?.category)}>
                                {config.training?.category || '-'}
                              </Badge>
                            </Td>
                            <Td data-label={t('roleTrainingConfig.frequency')}>{config.frequencyLabel || getFrequencyLabel(config.frequency)}</Td>
                            <Td data-label={t('roleTrainingConfig.dueOffset')}>{t('roleTrainingConfig.days', { dueDaysOffset: config.dueDaysOffset })}</Td>
                            <Td data-label={t('roleTrainingConfig.mandatory')}>{config.isMandatory ? t('roleTrainingConfig.yes') : t('roleTrainingConfig.no')}</Td>
                            {canManage && (
                              <Td>
                                <TableActionButtons>
                                  <IconActionButton onClick={() => handleEdit(config)} title={t('roleTrainingConfig.editConfig')}>
                                    <Edit3 size={15} />
                                  </IconActionButton>
                                  <IconActionButton onClick={() => handleDelete(config)} $variant="danger" title={t('roleTrainingConfig.removeTraining2')}>
                                    <Trash2 size={15} />
                                  </IconActionButton>
                                </TableActionButtons>
                              </Td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </ResponsiveTable>
                  </TableContainer>
                )}
              </ListCard>

              {/* Edit Form Panel (sticky sidebar, like AssetManagement) */}
              <StickyFormCard>
                <FormHeader>
                  <FormTitle>
                    {editingConfig ? t('roleTrainingConfig.editConfig2') : t('roleTrainingConfig.selectToEdit')}
                  </FormTitle>
                  {editingConfig && (
                    <FormCloseButton type="button" onClick={handleCancelEdit} disabled={isSaving}>
                      <X size={16} />
                    </FormCloseButton>
                  )}
                </FormHeader>

                <FormContent>
                  {editingConfig ? (
                    <Form onSubmit={handleSaveEdit}>
                      <FormGroup>
                        <InputLabel>{t('roleTrainingConfig.training')}</InputLabel>
                        <StyledInput
                          value={editingConfig.training?.title || 'Unknown'}
                          disabled
                        />
                      </FormGroup>

                      <FormGroup>
                        <InputLabel htmlFor="editFrequency">{t('roleTrainingConfig.frequency')}</InputLabel>
                        <FormSelect
                          id="editFrequency"
                          value={editFormData.frequency}
                          onChange={(e) => setEditFormData(prev => ({ ...prev, frequency: e.target.value }))}
                          disabled={isSaving}
                        >
                          {FREQUENCY_OPTIONS.map(f => (
                            <option key={f.value} value={f.value}>{f.label}</option>
                          ))}
                        </FormSelect>
                      </FormGroup>

                      <FormGroup>
                        <InputLabel htmlFor="editDueDays">{t('roleTrainingConfig.dueOffsetDays')}</InputLabel>
                        <StyledInput
                          id="editDueDays"
                          type="number"
                          min="0"
                          max="365"
                          value={editFormData.dueDaysOffset}
                          onChange={(e) => setEditFormData(prev => ({ ...prev, dueDaysOffset: e.target.value }))}
                          disabled={isSaving}
                        />
                      </FormGroup>

                      <FormGroup>
                        <CheckboxLabel>
                          <input
                            type="checkbox"
                            checked={editFormData.isMandatory}
                            onChange={(e) => setEditFormData(prev => ({ ...prev, isMandatory: e.target.checked }))}
                            disabled={isSaving}
                          />
                          {t('roleTrainingConfig.mandatory')}
                        </CheckboxLabel>
                      </FormGroup>

                      <SubmitButton type="submit" disabled={isSaving}>
                        {isSaving ? (
                          <><Spin><RefreshCw size={16} /></Spin>{t('roleTrainingConfig.saving')}</>
                        ) : (
                          <><Save size={16} />{t('roleTrainingConfig.updateConfig')}</>
                        )}
                      </SubmitButton>
                    </Form>
                  ) : (
                    <EmptyState
                      title={t('roleTrainingConfig.noConfigSelected')}
                      message={t('roleTrainingConfig.clickTheEditButtonOn')}
                    />
                  )}
                </FormContent>
        </StickyFormCard>
      </FormListGrid>

      {/* Add Trainings Modal */}
      {showAddModal && (
        <ModalBackground onClick={() => setShowAddModal(false)}>
          <ModalContent onClick={(e) => e.stopPropagation()} style={{ maxWidth: '650px' }}>
            <ModalHeader>
              <ModalTitle>{t('roleTrainingConfig.addTrainingsTo', { selectedRoleName })}</ModalTitle>
              <CloseButton onClick={() => setShowAddModal(false)}><X size={18} /></CloseButton>
            </ModalHeader>

            <SearchWrapper>
              <Search size={16} />
              <SearchInput
                aria-label={t('roleTrainingConfig.searchTrainings')}
                placeholder={t('roleTrainingConfig.searchTrainings')}
                value={addSearchTerm}
                onChange={(e) => setAddSearchTerm(e.target.value)}
              />
            </SearchWrapper>

            {selectedAddCount > 0 && (
              <SelectedCount>{t('roleTrainingConfig.selectedCount', { count: selectedAddCount })}</SelectedCount>
            )}

            <TrainingSelectionList>
              {availableTrainings.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#888', fontSize: '13px' }}>
                  {addSearchTerm ? t('roleTrainingConfig.noTrainingsMatchYourSearch') : t('roleTrainingConfig.allPublishedTrainingsAreAlready')}
                </div>
              ) : (
                availableTrainings.map(training => {
                  const sel = addSelections[training._id];
                  const isSelected = sel?.selected;
                  return (
                    <TrainingSelectionRow key={training._id} $selected={isSelected}>
                      <TrainingCheckRow>
                        <CheckboxLabel>
                          <input
                            type="checkbox"
                            checked={!!isSelected}
                            onChange={() => handleToggleTraining(training._id)}
                          />
                          {training.title}
                        </CheckboxLabel>
                        <Badge $variant={getCategoryVariant(training.category)}>
                          {training.category}
                        </Badge>
                      </TrainingCheckRow>

                      {isSelected && (
                        <TrainingSettingsRow>
                          <SettingGroup>
                            <SettingLabel>{t('roleTrainingConfig.frequency')}</SettingLabel>
                            <FormSelect
                              value={sel.frequency}
                              onChange={(e) => handleUpdateAddSetting(training._id, 'frequency', e.target.value)}
                              style={{ fontSize: '12px', padding: '3px 4px' }}
                            >
                              {FREQUENCY_OPTIONS.map(f => (
                                <option key={f.value} value={f.value}>{f.label}</option>
                              ))}
                            </FormSelect>
                          </SettingGroup>
                          <SettingGroup>
                            <SettingLabel>{t('roleTrainingConfig.dueOffsetDays')}</SettingLabel>
                            <FormInput
                              type="number"
                              min="0"
                              max="365"
                              value={sel.dueDaysOffset}
                              onChange={(e) => handleUpdateAddSetting(training._id, 'dueDaysOffset', e.target.value)}
                              style={{ width: '70px', fontSize: '12px', padding: '3px 4px' }}
                            />
                          </SettingGroup>
                          <CheckboxLabel style={{ fontSize: '12px' }}>
                            <input
                              type="checkbox"
                              checked={sel.isMandatory}
                              onChange={(e) => handleUpdateAddSetting(training._id, 'isMandatory', e.target.checked)}
                            />
                            {t('roleTrainingConfig.mandatory')}
                          </CheckboxLabel>
                        </TrainingSettingsRow>
                      )}
                    </TrainingSelectionRow>
                  );
                })
              )}
            </TrainingSelectionList>

            <ModalActions>
              <Button $variant="secondary" onClick={() => setShowAddModal(false)}>{t('roleTrainingConfig.cancel')}</Button>
              <Button
                onClick={handleBatchAdd}
                disabled={isAdding || selectedAddCount === 0}
              >
                {isAdding ? t('roleTrainingConfig.adding') : t('roleTrainingConfig.addCount', { count: selectedAddCount })}
              </Button>
            </ModalActions>
          </ModalContent>
        </ModalBackground>
      )}

      {/* Delete Confirmation Modal (AssetManagement pattern) */}
      {confirmDialog && (
        <ConfirmationModal
          title={confirmDialog.title}
          message={confirmDialog.message}
          onConfirm={confirmDialog.onConfirm}
          onCancel={confirmDialog.onCancel}
          confirmLabel={t('roleTrainingConfig.remove')}
          variant="danger"
        />
      )}
    </>
  );
}

RoleTrainingConfig.propTypes = {
  user: PropTypes.object
};

export default RoleTrainingConfig;
