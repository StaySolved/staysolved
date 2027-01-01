// client/src/components/app/AssetTree/components/AssetTypeManager.js
// Admin panel for managing asset type definitions
// Styled to match ProblemManagement / ResolutionManagement pattern

import React, { useState, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2, Database, X, Search, Settings, Edit2, List, RefreshCw } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { useNotifications } from '../../../../hooks/useNotifications';
import { usePlantTerms } from '../../../../hooks';
import { generateKey } from '../../../../utils/generateKey';
import { askedFields } from '../../../../utils/fields';
import { getIconComponent, PURDUE_LEVEL_OPTIONS } from '../../../../utils/assetConstants';
import { TypeIconBox, SmallIconButton } from '../shared/AssetTreeShared';
import {
  Input,
  Select,
  TextArea,
  StatsGrid,
  StatCardComponent,
  EmptyState,
  ConfirmationModal,
  FormGroup,
  InputLabel,
  ModalForm,
  SectionHeader,
  DashboardSectionTitle,
  FormRow,
  HelperText,
  CloseButton,
  Badge,
  BadgeContainer,
  IconActionButton,
  FormListGrid,
  StickyFormCard,
  ListCard,
  ListCardHeader,
  ListCardTitle,
  CountBadge,
  FormHeader,
  FormTitle,
  FormContent,
  ControlsBar,
  SubmitButton,
  Spin,
  FieldsEditor,
  useLabelsShown
} from '../../common';
import i18n from '../../../../i18n';
import { errorMessage } from '../../../../i18n/errors';
import { pressable } from '../../../../utils/pressable';

// A sample color for the color field (not words)
const DEFAULT_COLOR = '#3b82f6';

// ==================== STYLED COMPONENTS ====================
// Layout primitives (FormListGrid, StickyFormCard, ListCard, ListCardHeader,
// ListCardTitle, CountBadge, FormHeader, FormTitle, FormContent, ControlsBar,
// SubmitButton) are imported from common/FormListLayout.

const SearchContainer = styled.div`
  position: relative;
  flex: 1;
  min-width: 200px;
`;

const SearchIcon = styled(Search)`
  position: absolute;
  left: ${({ theme }) => theme.spacing[3]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  pointer-events: none;
`;

const SearchInput = styled(Input)`
  width: 100%;
  height: 40px;
  padding-left: ${({ theme }) => theme.spacing[10]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;


// FormGroup, InputLabel, ModalForm, FormRow imported from common
// Input, Select, TextArea used directly from common (no styled wrappers needed)

// List item styles
const TypeListItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  cursor: pointer;
  transition: all 0.15s ease;

  ${({ $isSelected, theme }) => $isSelected && `
    background-color: ${theme.colors.primary.light}20;
    color: ${theme.colors.primary.text};
    font-weight: ${theme.typography.fontWeights.medium};
  `}

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.hover};
  }

  &:last-child {
    border-bottom: none;
  }
`;

const TypeInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const TypeName = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const TypeMeta = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
`;


const CategoryHeader = styled.div`
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[4]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  font-size: 11px;
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;


const ColorPreview = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ColorSwatch = styled.div`
  width: 24px;
  height: 24px;
  border-radius: 4px;
  background: ${({ $color }) => $color};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  flex-shrink: 0;
`;










const CheckboxRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const CheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  cursor: pointer;

  input[type="checkbox"] {
    width: 16px;
    height: 16px;
    cursor: pointer;
  }
`;


// ==================== CONSTANTS ====================
const CATEGORY_LABELS = {
  get infrastructure() { return i18n.t('assets:assetTypeManager.infrastructure'); },
  get control() { return i18n.t('assets:assetTypeManager.controlSystems'); },
  get field_device() { return i18n.t('assets:assetTypeManager.fieldDevices'); },
  get network() { return i18n.t('assets:assetTypeManager.network'); },
  get production() { return i18n.t('assets:assetTypeManager.production'); },
  get tooling() { return i18n.t('assets:assetTypeManager.tooling'); },
  get other() { return i18n.t('assets:assetTypeManager.other'); }
};

const CATEGORY_ORDER = ['infrastructure', 'production', 'control', 'field_device', 'network', 'tooling', 'other'];

// What the app takes a thing of a type for (the server's ASSET_ROLE): a line is on the board,
// a station is on the report form, an area groups the board
const ROLES = ['plant', 'area', 'line', 'station', 'tooling', 'other'];

// ==================== COMPONENT ====================
function AssetTypeManager({ user, assetTypes, onTypesChanged }) {
  const { t } = useTranslation('assets');
  const labelsShown = useLabelsShown();
  const { showNotification } = useNotifications();
  const terms = usePlantTerms();
  const roleLabel = role => t(`assetTypeManager.roles.${role}`, { line: terms.line, tooling: terms.tooling });

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, type: null });

  // Form state
  const [form, setForm] = useState({
    name: '', key: '', description: '', category: 'other', role: 'other',
    icon: 'box', color: '#6b7280', defaultPurdueLevel: '',
    fieldVisibility: { criticality: true, purdueLevel: false, securityZone: false, location: true },
    fields: [], allowedChildTypes: [], allowedLinks: []
  });
  const [autoKey, setAutoKey] = useState(true);

  // Stats
  const activeTypes = useMemo(() => assetTypes.filter(t => !t.deletedAt), [assetTypes]);
  const stats = useMemo(() => {
    const total = activeTypes.length;
    const categories = new Set(activeTypes.map(t => t.category)).size;
    const withMetadata = activeTypes.filter(t => askedFields(t.fields).length > 0).length;
    return { total, categories, withMetadata };
  }, [activeTypes]);

  // Reset form when selecting a type
  useEffect(() => {
    if (selectedType) {
      setForm({
        name: selectedType.name || '',
        key: selectedType.key || '',
        description: selectedType.description || '',
        category: selectedType.category || 'other',
        role: selectedType.role || 'other',
        icon: selectedType.icon || 'box',
        color: selectedType.color || '#6b7280',
        defaultPurdueLevel: selectedType.defaultPurdueLevel != null ? String(selectedType.defaultPurdueLevel) : '',
        fieldVisibility: selectedType.fieldVisibility || { criticality: true, purdueLevel: false, securityZone: false, location: true },
        fields: selectedType.fields || [],
        allowedChildTypes: selectedType.allowedChildTypes || [],
        allowedLinks: selectedType.allowedLinks || []
      });
      setAutoKey(false);
      setIsCreating(false);
    }
  }, [selectedType]);

  const handleNew = () => {
    setSelectedType(null);
    setIsCreating(true);
    setAutoKey(true);
    setForm({
      name: '', key: '', description: '', category: 'other', role: 'other',
      icon: 'box', color: '#6b7280', defaultPurdueLevel: '',
      fieldVisibility: { criticality: true, purdueLevel: false, securityZone: false, location: true },
      fields: [], allowedChildTypes: [], allowedLinks: []
    });
  };

  const handleFormChange = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
  };

  useEffect(() => {
    if (autoKey && isCreating && form.name) {
      setForm(prev => ({ ...prev, key: generateKey(prev.name) }));
    }
  }, [form.name, autoKey, isCreating]);

  const handleFieldVisibilityChange = (field, checked) => {
    setForm(prev => ({
      ...prev,
      fieldVisibility: { ...prev.fieldVisibility, [field]: checked }
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.key.trim()) return;

    try {
      setLoading(true);
      const payload = {
        ...form,
        defaultPurdueLevel: form.defaultPurdueLevel !== '' ? parseInt(form.defaultPurdueLevel) : null
      };

      if (isCreating) {
        await api.assetTypes.create(payload);
        showNotification({ type: 'success', message: t('assetTypeManager.assetTypeCreated', { name: form.name }) });
      } else {
        await api.assetTypes.update(selectedType._id, payload);
        showNotification({ type: 'success', message: t('assetTypeManager.assetTypeUpdated', { name: form.name }) });
      }

      onTypesChanged();
      setIsCreating(false);
      setSelectedType(null);
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:assetTypeManager.failedToSaveAssetType') });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    const type = deleteDialog.type;
    if (!type) return;

    try {
      await api.assetTypes.delete(type._id);
      showNotification({ type: 'success', message: t('assetTypeManager.assetTypeDeleted', { name: type.name }) });
      setDeleteDialog({ open: false, type: null });
      if (selectedType?._id === type._id) {
        setSelectedType(null);
        setIsCreating(false);
      }
      onTypesChanged();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:assetTypeManager.failedToDelete') });
    }
  };

  const handleCancelEdit = () => {
    setSelectedType(null);
    setIsCreating(false);
  };

  // Group and filter types
  const filteredGrouped = useMemo(() => {
    return CATEGORY_ORDER.reduce((acc, cat) => {
      const types = activeTypes.filter(t =>
        t.category === cat &&
        (searchTerm ? t.name.toLowerCase().includes(searchTerm.toLowerCase()) || t.key.includes(searchTerm.toLowerCase()) : true)
      );
      if (types.length > 0) acc.push({ category: cat, types });
      return acc;
    }, []);
  }, [activeTypes, searchTerm]);

  const filteredCount = useMemo(() => {
    return filteredGrouped.reduce((sum, g) => sum + g.types.length, 0);
  }, [filteredGrouped]);

  const showForm = isCreating || selectedType;

  return (
    <>
      {/* Statistics Section */}
      <SectionHeader $withBorder>
        <Database size={20} />
        <DashboardSectionTitle>{t('assetTypeManager.overview')}</DashboardSectionTitle>
      </SectionHeader>

      <StatsGrid>
        <StatCardComponent
          title={t('assetTypeManager.totalTypes')}
          value={stats.total}
          icon={List}
          variant="blue"
          subtitle={t('assetTypeManager.activeAssetTypes')}
        />
        <StatCardComponent
          title={t('assetTypeManager.categories')}
          value={stats.categories}
          icon={Database}
          variant="green"
          subtitle={t('assetTypeManager.uniqueCategories')}
        />
        <StatCardComponent
          title={t('assetTypeManager.withMetadata')}
          value={stats.withMetadata}
          icon={Settings}
          variant="orange"
          subtitle={t('assetTypeManager.haveCustomFields')}
        />
        <StatCardComponent
          title={t('assetTypeManager.showing')}
          value={filteredCount}
          icon={Search}
          variant="purple"
          subtitle={searchTerm ? t('assetTypeManager.matchingFilter') : t('assetTypeManager.allTypes')}
        />
      </StatsGrid>

      {/* Main Content Grid */}
      <SectionHeader $withBorder>
        <Database size={20} />
        <DashboardSectionTitle>{t('assetTypeManager.assetTypeConfiguration')}</DashboardSectionTitle>
      </SectionHeader>

      <FormListGrid $formWidth="420px">
        {/* Type List */}
        <ListCard>
          <ListCardHeader>
            <ListCardTitle>
              <Database size={20} />
             {t('assetTypeManager.assetTypeLibrary')}
              <CountBadge>{t('assetTypeManager.total', { total: stats.total })}</CountBadge>
            </ListCardTitle>
            <IconActionButton onClick={handleNew} title={t('assetTypeManager.newAssetType')}>
              <Plus size={15} />
            </IconActionButton>
          </ListCardHeader>

          {/* Search Controls */}
          <ControlsBar>
            <SearchContainer>
              <SearchIcon size={16} />
              <SearchInput
                type="text"
                aria-label={t('assetTypeManager.searchAssetTypes')}
                placeholder={t('assetTypeManager.searchAssetTypes')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </SearchContainer>
          </ControlsBar>

          <FormContent>
            {filteredGrouped.length === 0 ? (
              <EmptyState
                icon={Database}
                title={searchTerm ? t('assetTypeManager.noMatchingTypes') : t('assetTypeManager.noAssetTypesYet')}
                message={searchTerm ? t('assetTypeManager.tryAdjustingYourSearch') : t('assetTypeManager.createYourFirstAssetType')}
              />
            ) : (
              filteredGrouped.map(group => (
                <React.Fragment key={group.category}>
                  <CategoryHeader>{CATEGORY_LABELS[group.category]}</CategoryHeader>
                  {group.types.map(type => {
                    const Icon = getIconComponent(type.icon);
                    return (
                      <TypeListItem
                        key={type._id}
                        $isSelected={selectedType?._id === type._id}
                        {...pressable(() => setSelectedType(type))}
                      >
                        <TypeIconBox $size={36} $color={type.color}>
                          <Icon size={16} />
                        </TypeIconBox>
                        <TypeInfo>
                          <TypeName>{type.name}</TypeName>
                          <TypeMeta>
                            <span>{type.key}</span>
                            {type.role && type.role !== 'other' && <span>{roleLabel(type.role)}</span>}
                            {askedFields(type.fields).length > 0 && <span>{t('assetTypeManager.fields', { count: askedFields(type.fields).length })}</span>}
                          </TypeMeta>
                        </TypeInfo>
                        <SmallIconButton $danger onClick={(e) => { e.stopPropagation(); setDeleteDialog({ open: true, type }); }}>
                          <Trash2 size={14} />
                        </SmallIconButton>
                      </TypeListItem>
                    );
                  })}
                </React.Fragment>
              ))
            )}
          </FormContent>
        </ListCard>

        {/* Form Card */}
        <StickyFormCard>
          {showForm ? (
            <>
              <FormHeader>
                <FormTitle>
                  {isCreating ? <Settings size={20} /> : <Edit2 size={20} />}
                  {isCreating ? t('assetTypeManager.newAssetType2') : `Edit: ${selectedType?.name}`}
                </FormTitle>
                <CloseButton onClick={handleCancelEdit} title={t('assetTypeManager.cancel')}>&times;</CloseButton>
              </FormHeader>
              <FormContent>
                <ModalForm onSubmit={handleSubmit}>
                  <FormRow>
                    <FormGroup>
                      <InputLabel>{t('assetTypeManager.name')}</InputLabel>
                      <Input
                        value={form.name}
                        onChange={(e) => handleFormChange('name', e.target.value)}
                        placeholder={t('assetTypeManager.eGCncMill')}
                        maxLength={50}
                        required
                      />
                    </FormGroup>
                  </FormRow>

                  <FormGroup>
                    <InputLabel>{t('assetTypeManager.description')}</InputLabel>
                    <TextArea
                      value={form.description}
                      onChange={(e) => handleFormChange('description', e.target.value)}
                      placeholder={t('assetTypeManager.briefDescriptionOfThisAsset')}
                      rows={2}
                      maxLength={200}
                    />
                  </FormGroup>

                  <FormRow>
                    <FormGroup>
                      <InputLabel>{t('assetTypeManager.category')}</InputLabel>
                      <Select value={form.category} onChange={(e) => handleFormChange('category', e.target.value)}>
                        {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                      </Select>
                    </FormGroup>
                    <FormGroup>
                      <InputLabel htmlFor="asset-type-role">{t('assetTypeManager.role')}</InputLabel>
                      <Select id="asset-type-role" value={form.role} onChange={(e) => handleFormChange('role', e.target.value)}>
                        {ROLES.map(role => <option key={role} value={role}>{roleLabel(role)}</option>)}
                      </Select>
                      <HelperText>{t('assetTypeManager.roleHelp', { line: terms.lower.line })}</HelperText>
                    </FormGroup>
                    <FormGroup>
                      <InputLabel>{t('assetTypeManager.defaultPurdueLevel')}</InputLabel>
                      <Select value={form.defaultPurdueLevel} onChange={(e) => handleFormChange('defaultPurdueLevel', e.target.value)}>
                        <option value="">{t('assetTypeManager.notSet')}</option>
                        {PURDUE_LEVEL_OPTIONS.map(o => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </Select>
                    </FormGroup>
                  </FormRow>

                  <FormRow>
                    <FormGroup>
                      <InputLabel>{t('assetTypeManager.iconLucideName')}</InputLabel>
                      <Input
                        value={form.icon}
                        onChange={(e) => handleFormChange('icon', e.target.value)}
                        placeholder={t('assetTypeManager.eGCpuCameraBot')}
                      />
                      <HelperText>{t('assetTypeManager.lucideIconNameInKebab')}</HelperText>
                    </FormGroup>
                    <FormGroup>
                      <InputLabel>{t('assetTypeManager.color')}</InputLabel>
                      <ColorPreview>
                        <ColorSwatch $color={form.color} />
                        <Input
                          value={form.color}
                          onChange={(e) => handleFormChange('color', e.target.value)}
                          placeholder={DEFAULT_COLOR}
                          style={{ flex: 1 }}
                        />
                      </ColorPreview>
                    </FormGroup>
                  </FormRow>

                  {/* Field Visibility */}
                  <FormGroup>
                    <InputLabel>{t('assetTypeManager.visibleFieldsOnAssetForm')}</InputLabel>
                    <HelperText>{t('assetTypeManager.chooseWhichBaseFieldsAppear')}</HelperText>
                    <CheckboxRow>
                      <CheckboxLabel>
                        <input
                          type="checkbox"
                          checked={form.fieldVisibility?.criticality !== false}
                          onChange={(e) => handleFieldVisibilityChange('criticality', e.target.checked)}
                        />
                       {t('assetTypeManager.criticality')}
                      </CheckboxLabel>
                      {/* Labels: offered while security and records is on */}
                      {labelsShown && (
                        <>
                          <CheckboxLabel>
                            <input
                              type="checkbox"
                              checked={form.fieldVisibility?.purdueLevel === true}
                              onChange={(e) => handleFieldVisibilityChange('purdueLevel', e.target.checked)}
                            />
                           {t('assetTypeManager.purdueLevel')}
                          </CheckboxLabel>
                          <CheckboxLabel>
                            <input
                              type="checkbox"
                              checked={form.fieldVisibility?.securityZone === true}
                              onChange={(e) => handleFieldVisibilityChange('securityZone', e.target.checked)}
                            />
                           {t('assetTypeManager.securityZone')}
                          </CheckboxLabel>
                        </>
                      )}
                      <CheckboxLabel>
                        <input
                          type="checkbox"
                          checked={form.fieldVisibility?.location !== false}
                          onChange={(e) => handleFieldVisibilityChange('location', e.target.checked)}
                        />
                       {t('assetTypeManager.location')}
                      </CheckboxLabel>
                    </CheckboxRow>
                  </FormGroup>

                  {/* The plant's own fields on a thing of this type */}
                  <FormGroup>
                    <InputLabel as="div">{t('assetTypeManager.metadataFields')}</InputLabel>
                    <FieldsEditor fields={form.fields} onChange={fields => handleFormChange('fields', fields)} />
                  </FormGroup>

                  {/* Allowed Child Types */}
                  <FormGroup>
                    <InputLabel>{t('assetTypeManager.allowedChildTypes')}</InputLabel>
                    <Select
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val && !form.allowedChildTypes.includes(val)) {
                          handleFormChange('allowedChildTypes', [...form.allowedChildTypes, val]);
                        }
                        e.target.value = '';
                      }}
                    >
                      <option value="">{t('assetTypeManager.addChildType')}</option>
                      {assetTypes
                        .filter(t => !t.deletedAt && !form.allowedChildTypes.includes(t.key))
                        .map(t => (
                          <option key={t.key} value={t.key}>{t.name} ({t.key})</option>
                        ))}
                    </Select>
                    {form.allowedChildTypes.length > 0 && (
                      <BadgeContainer>
                        {form.allowedChildTypes.map(key => (
                          <Badge $variant="neutral" key={key}>
                            {key}
                            <SmallIconButton $danger onClick={() => handleFormChange('allowedChildTypes', form.allowedChildTypes.filter(k => k !== key))}>
                              <X size={12} />
                            </SmallIconButton>
                          </Badge>
                        ))}
                      </BadgeContainer>
                    )}
                  </FormGroup>

                  <SubmitButton type="submit" disabled={loading || !form.name.trim() || !form.key.trim()}>
                    {loading ? (
                      <>
                        <Spin><RefreshCw size={16} /></Spin>
                        {isCreating ? t('assetTypeManager.creating') : t('assetTypeManager.saving')}
                      </>
                    ) : (
                      <>
                        {isCreating ? <Plus size={16} /> : <Edit2 size={16} />}
                        {isCreating ? t('assetTypeManager.createAssetType') : t('assetTypeManager.saveChanges')}
                      </>
                    )}
                  </SubmitButton>
                </ModalForm>
              </FormContent>
            </>
          ) : (
            <FormContent>
              <EmptyState
                icon={Database}
                title={t('assetTypeManager.noTypeSelected')}
                message={t('assetTypeManager.selectAnAssetTypeTo')}
              />
            </FormContent>
          )}
        </StickyFormCard>
      </FormListGrid>

      <ConfirmationModal
        isOpen={deleteDialog.open}
        onClose={() => setDeleteDialog({ open: false, type: null })}
        onConfirm={handleDelete}
        title={t('assetTypeManager.deleteAssetType')}
        message={t('assetTypeManager.deleteThisCanOnlyBe', { name: deleteDialog.type?.name })}
        confirmText={t('assetTypeManager.delete')}
        confirmVariant="danger"
      />
    </>
  );
}

AssetTypeManager.propTypes = {
  user: PropTypes.object.isRequired,
  assetTypes: PropTypes.array.isRequired,
  onTypesChanged: PropTypes.func.isRequired,
};

export default AssetTypeManager;
