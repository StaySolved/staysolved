// client/src/components/app/AssetManagement/tabs/ToolingTab.js
// The plant's tooling: dies, moulds, fixtures, change parts. Each with the lines it fits and
// where it is now: in a line, or out of any (on the rack, in repair, at a vendor), with a
// note and the date it is due back. Tooling is optional: a plant that swaps none skips this.
// Uses the shared hooks, AssetMultiSelector and ConfirmationModal.

import React, { useMemo, useCallback, useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { api } from '../../../../utils/apiClient';
import { useApiCall } from '../../../../utils/apiUtils';
import { usePlantTerms } from '../../../../hooks';
import { useNotifications } from '../../../../hooks/useNotifications';
import { hasPermission } from '../../../../utils/permissions';
import { errorMessage } from '../../../../i18n/errors';
import ToolingWhere from './ToolingWhere';
import AwayStatuses from './AwayStatuses';
import {
  ErrorMessage,
  SuccessMessage,
  Td,
  LoadingSpinner,
  EmptyState,
  DashboardSection,
  CardContent,
  FormGroup,
  HelperText,
  InputLabel,
  IconActionButton,
  StatsGrid,
  StatCardComponent,
  ConfirmationModal,
  ClassificationBadge,
  useLabelsShown,
  Spin,
  TranslatedNamesFields,
  useConfirm
} from '../../common';
import {
  Plus,
  Edit3,
  Trash2,
  Save,
  X,
  Filter,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Package,
  Settings,
  Box,
  Activity,
  LogIn,
  LogOut,
  Archive,
  ArchiveRestore
} from 'lucide-react';
import validationRules from '../../../../utils/validationRules';

import {
  FormListGrid,
  StickyFormCard,
  ListCard,
  ListCardHeader,
  ListCardTitle,
  FormHeader,
  FormTitle,
  FormContent,
  Form,
  FormCloseButton,
  StyledInput,
  ControlsBar,
  FilterContainer,
  FilterInput,
  SubmitButton,
  ResponsiveTable,
  TableContainer,
  TableActionButtons,
  SortableHeader,
  SortIcon,
  CountBadge,
  AssetSectionHeader,
  AssetSectionTitle,
  useAssetForm,
  useAssetSort,
  useAssetFilter,
  useSortedAndFiltered,
  AssetMultiSelector,
  StageSelect,
  StageBadge
} from '../shared';

// ============================================================================
// CONFIGURATION
// ============================================================================

const INITIAL_FORM_STATE = {
  name: '',
  // Names in other languages
  names: {},
  selectedLines: [],
  stage: ''
};

const FILTER_FIELDS = [
  { key: 'tooling', accessor: (m) => m.name },
  { key: 'line', accessor: (m) => m.associatedLines?.map(x => x.name).join(' ') || '' }
];

const SORT_ACCESSORS = {
  name: (m) => m.name || '',
  line: (m) => m.associatedLines?.[0]?.name || ''
};

// ============================================================================
// MAIN COMPONENT
// ============================================================================

function ToolingTab({ user }) {
  const { t } = useTranslation('assets');
  // The label column, while security and records is on
  const labelsShown = useLabelsShown();
  const terms = usePlantTerms();
  const confirm = useConfirm();
  const { showNotification } = useNotifications();
  const canManage = hasPermission(user, 'MANAGE_TOOLING');
  const { data: toolingsData, loading: toolingsLoading, error: toolingsError, refetch: refetchToolings } = useApiCall('/tooling');
  const { data: linesData, loading: linesLoading, error: linesError } = useApiCall('/lines?fields=basic');
  // The plant's words for where a tooling is while it is out
  const [statuses, setStatuses] = useState([]);
  const refetchStatuses = useCallback(() => api.toolings.awayStatuses.getAll()
    .then(({ data }) => setStatuses(data?.statuses || []))
    .catch(() => setStatuses([])), []);
  useEffect(() => { refetchStatuses(); }, [refetchStatuses]);
  const changed = useCallback(() => { refetchToolings(); refetchStatuses(); }, [refetchToolings, refetchStatuses]);
  // The plant's stages (the products page keeps the list): being introduced, released
  const [stages, setStages] = useState([]);
  useEffect(() => {
    api.products.stages.getAll().then(({ data }) => setStages(data?.stages || [])).catch(() => setStages([]));
  }, []);

  const lines = useMemo(() => linesData?.data?.lines || [], [linesData]);
  const toolings = useMemo(() => toolingsData?.data?.toolings || [], [toolingsData]);

  // Shared form hook
  const {
    formState, dispatch, error, setError, success, isSubmitting,
    editingEntity: editingTooling, selectorSearch: lineSearch,
    setSelectorSearch: setLineSearch, handleSubmit, handleEdit, handleCancelEdit
  } = useAssetForm({
    initialFormState: INITIAL_FORM_STATE,
    validateFn: (state) => {
      const nameErr = validationRules.toolingName(state.name, terms.tooling);
      if (nameErr) return nameErr;
      return null;
    },
    createFn: (state) => api.toolings.create({
      name: state.name,
      names: state.names,
      associatedLines: state.selectedLines,
      stage: state.stage || null
    }),
    updateFn: (entity, state) => api.toolings.update(entity._id, {
      name: state.name,
      names: state.names,
      associatedLines: state.selectedLines,
      stage: state.stage || null
    }),
    refetch: refetchToolings,
    mapEntityToForm: (tooling) => ({
      name: tooling.name,
      names: tooling.names || {},
      selectedLines: tooling.associatedLines.map(m => m._id),
      stage: tooling.stage?._id || ''
    }),
    entityLabel: terms.tooling
  });

  // Shared sort/filter hooks
  const { sortField, sortDirection, handleSort } = useAssetSort('name');
  const { filters, handleFilterChange, hasFilters } = useAssetFilter({ tooling: '', line: '' });

  const sortedAndFilteredToolings = useSortedAndFiltered(
    toolings, { filterFields: FILTER_FIELDS, sortAccessors: SORT_ACCESSORS },
    filters, sortField, sortDirection
  );

  // Delete confirmation via ConfirmationModal
  const [confirmDialog, setConfirmDialog] = React.useState(null);

  const handleDelete = useCallback((toolingId, toolingName) => {
    setConfirmDialog({
      title: t('toolingTab.delete', { tooling: terms.tooling }),
      message: t('toolingTab.areYouSureYouWant', { tooling: terms.lower.tooling, toolingName }),
      onConfirm: async () => {
        try {
          await api.toolings.delete(toolingId);
          refetchToolings();
        } catch (err) {
          setError(err.message || t('toolingTab.errorDeleting', { tooling: terms.lower.tooling }));
        }
        setConfirmDialog(null);
      },
      onCancel: () => setConfirmDialog(null)
    });
  }, [refetchToolings, setError, terms, t]);

  // Multi-selector handlers
  const handleLineToggle = useCallback((lineId) => {
    const current = formState.selectedLines;
    const newSelected = current.includes(lineId)
      ? current.filter(id => id !== lineId)
      : [...current, lineId];
    dispatch({ type: 'SET_FIELD', field: 'selectedLines', value: newSelected });
  }, [formState.selectedLines, dispatch]);

  const handleRemoveLine = useCallback((lineId) => {
    dispatch({ type: 'SET_FIELD', field: 'selectedLines', value: formState.selectedLines.filter(id => id !== lineId) });
  }, [formState.selectedLines, dispatch]);

  // Stats
  // Where the toolings are: in a line, or out of any
  const stats = useMemo(() => {
    const inUse = toolings.filter(tooling => !tooling.switchedOffAt);
    return { total: inUse.length, inALine: inUse.filter(tooling => tooling.installedIn).length, out: inUse.filter(tooling => !tooling.installedIn).length };
  }, [toolings]);

  // Retire a tooling, or bring it back: off every list people pick from, kept in history
  const setRetired = useCallback(async (tooling, retired) => {
    if (retired && !(await confirm({
      title: t('toolingTab.retireTitle', { tooling: terms.lower.tooling }),
      message: t('toolingTab.retireMessage'),
      itemName: tooling.name,
      variant: 'warning',
      confirmText: t('toolingTab.retire')
    }))) return;
    try {
      await (retired ? api.toolings.retire(tooling._id) : api.toolings.bringBack(tooling._id));
      showNotification({ type: 'success', message: t(retired ? 'toolingTab.retiredDone' : 'toolingTab.broughtBack', { name: tooling.name }) });
      refetchToolings();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'assets:toolingTab.retireFailed') });
    }
  }, [confirm, showNotification, refetchToolings, terms, t]);

  const isLoading = toolingsLoading || linesLoading;
  const hasError = toolingsError || linesError;
  // A name is all it needs: a tooling can wait on the rack with no line yet
  const isFormValid = Boolean(formState.name.trim());

  if (isLoading) return <LoadingSpinner message={t('toolingTab.loadingData', { tooling: terms.lower.tooling })} />;
  if (hasError) return <ErrorMessage>{toolingsError || linesError}</ErrorMessage>;

  return (
    <>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {success && <SuccessMessage>{success}</SuccessMessage>}

      <DashboardSection>
        <AssetSectionHeader>
          <Activity size={20} />
          <AssetSectionTitle>{t('toolingTab.overview')}</AssetSectionTitle>
        </AssetSectionHeader>

        <StatsGrid>
          <StatCardComponent title={t('toolingTab.totalTitle', { toolings: terms.toolings })} value={stats.total} icon={Box} variant="blue" subtitle={t('toolingTab.registeredInSystem')} />
          <StatCardComponent title={t('toolingTab.inALine', { line: terms.line })} value={stats.inALine} icon={LogIn} variant="green" subtitle={t('toolingTab.inALineSubtitle')} />
          <StatCardComponent title={t('toolingTab.outOfAny')} value={stats.out} icon={LogOut} variant="orange" subtitle={t('toolingTab.outSubtitle')} />
        </StatsGrid>

        <AssetSectionHeader>
          <Settings size={20} />
          <AssetSectionTitle>{t('toolingTab.configuration', { tooling: terms.tooling })}</AssetSectionTitle>
        </AssetSectionHeader>

        <FormListGrid>
          {/* List Section */}
          <ListCard>
            <ListCardHeader>
              <ListCardTitle>
                <Package size={20} />
                {t('toolingTab.library', { tooling: terms.tooling })}
                <CountBadge>{hasFilters ? t('toolingTab.totalShown', { total: toolings.length, shown: sortedAndFilteredToolings.length }) : t('toolingTab.total', { total: toolings.length })}</CountBadge>
              </ListCardTitle>
            </ListCardHeader>

            <ControlsBar>
              <FilterContainer>
                <FilterInput type="text" aria-label={t('toolingTab.filterBy', { tooling: terms.lower.tooling })} placeholder={t('toolingTab.filterBy', { tooling: terms.lower.tooling })} value={filters.tooling} onChange={handleFilterChange('tooling')} />
                <FilterInput type="text" aria-label={t('toolingTab.filterBy2', { line: terms.lower.line })} placeholder={t('toolingTab.filterBy2', { line: terms.lower.line })} value={filters.line} onChange={handleFilterChange('line')} />
              </FilterContainer>
            </ControlsBar>

            <CardContent>
              {sortedAndFilteredToolings.length === 0 ? (
                <EmptyState
                  icon={Filter}
                  title={hasFilters ? t('toolingTab.noMatchYourFilters', { toolings: terms.lower.toolings }) : t('toolingTab.noCreatedYet', { toolings: terms.lower.toolings })}
                  message={hasFilters ? t('toolingTab.tryAdjustingYourSearchCriteria') : t('toolingTab.addYourFirstUsingThe', { tooling: terms.lower.tooling })}
                />
              ) : (
                <TableContainer>
                  <ResponsiveTable>
                    <thead>
                      <tr>
                        <SortableHeader onClick={() => handleSort('name')}>
                          {t('toolingTab.name', { tooling: terms.tooling })}
                          {sortField === 'name' && <SortIcon>{sortDirection === 'asc' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</SortIcon>}
                        </SortableHeader>
                        {labelsShown && <Td as="th">{t('toolingTab.classification')}</Td>}
                        <SortableHeader onClick={() => handleSort('line')}>
                          {t('toolingTab.associated', { lines: terms.lines })}
                          {sortField === 'line' && <SortIcon>{sortDirection === 'asc' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</SortIcon>}
                        </SortableHeader>
                        <Td as="th">{t('toolingTab.whereItIs')}</Td>
                        <Td as="th">{t('toolingTab.actions')}</Td>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedAndFilteredToolings.map(tooling => (
                        <tr key={tooling._id}>
                          <Td data-label={t('toolingTab.name', { tooling: terms.tooling })}>{tooling.name} <StageBadge stage={tooling.stage} /></Td>
                          {labelsShown && (
                            <Td data-label={t('toolingTab.classification')}>
                              <ClassificationBadge classification={tooling.classification} />
                            </Td>
                          )}
                          <Td data-label={t('toolingTab.associated', { lines: terms.lines })}>
                            {tooling.associatedLines?.length > 0
                              ? tooling.associatedLines.slice().sort((a, b) => a.name.localeCompare(b.name)).map(m => m.name).join(', ')
                              : t('toolingTab.noAssigned', { lines: terms.lower.lines })}
                          </Td>
                          <Td data-label={t('toolingTab.whereItIs')}>
                            <ToolingWhere tooling={tooling} lines={lines} statuses={statuses} canManage={canManage} onChanged={changed} />
                          </Td>
                          <Td>
                            <TableActionButtons>
                              {/* Retire once it is out of its line; a retired one comes back */}
                              {canManage && tooling.switchedOffAt && (
                                <IconActionButton onClick={() => setRetired(tooling, false)} title={t('toolingTab.bringBack2', { name: tooling.name })}><ArchiveRestore size={15} /></IconActionButton>
                              )}
                              {canManage && !tooling.switchedOffAt && !tooling.installedIn && (
                                <IconActionButton onClick={() => setRetired(tooling, true)} title={t('toolingTab.retire2', { name: tooling.name })}><Archive size={15} /></IconActionButton>
                              )}
                              <IconActionButton onClick={() => handleEdit(tooling)} title={t('toolingTab.edit', { tooling: terms.lower.tooling })}><Edit3 size={15} /></IconActionButton>
                              <IconActionButton onClick={() => handleDelete(tooling._id, tooling.name)} $variant="danger" title={t('toolingTab.delete', { tooling: terms.lower.tooling })}><Trash2 size={15} /></IconActionButton>
                            </TableActionButtons>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </ResponsiveTable>
                </TableContainer>
              )}
            </CardContent>
          </ListCard>

          {/* Form Section */}
          <StickyFormCard>
            <FormHeader>
              <FormTitle>
                <Settings size={20} />
                {editingTooling ? t('toolingTab.edit', { tooling: terms.tooling }) : t('toolingTab.addNew', { tooling: terms.tooling })}
              </FormTitle>
              {editingTooling && (
                <FormCloseButton type="button" onClick={handleCancelEdit} disabled={isSubmitting}>
                  <X size={20} />
                </FormCloseButton>
              )}
            </FormHeader>

            <FormContent>
              <Form onSubmit={handleSubmit}>
                <FormGroup>
                  <InputLabel htmlFor="toolingName">{t('toolingTab.name', { tooling: terms.tooling })}</InputLabel>
                  <StyledInput
                    id="toolingName"
                    type="text"
                    value={formState.name}
                    onChange={(e) => dispatch({ type: 'SET_FIELD', field: 'name', value: e.target.value })}
                    placeholder={t('toolingTab.enterName', { tooling: terms.lower.tooling })}
                    disabled={isSubmitting}
                    required
                  />
                </FormGroup>

                <TranslatedNamesFields
                  value={formState.names}
                  onChange={names => dispatch({ type: 'SET_FIELD', field: 'names', value: names })}
                  idPrefix="tooling"
                  disabled={isSubmitting}
                />

                <FormGroup>
                  <InputLabel>{t('toolingTab.associated', { lines: terms.lines })}</InputLabel>
                  <AssetMultiSelector
                    items={lines}
                    selectedIds={formState.selectedLines}
                    onToggle={handleLineToggle}
                    onRemove={handleRemoveLine}
                    displayField="name"
                    searchPlaceholder={t('toolingTab.search', { lines: terms.lower.lines })}
                    emptyText={t('toolingTab.noSelected', { lines: terms.lower.lines })}
                    noMatchText={t('toolingTab.noMatchYourSearch', { lines: terms.lower.lines })}
                    noItemsText={t('toolingTab.noAvailable', { lines: terms.lower.lines })}
                    disabled={isSubmitting}
                    searchValue={lineSearch}
                    onSearchChange={setLineSearch}
                  />
                  <HelperText>{t('toolingTab.selectThatCanUseThis', { lines: terms.lower.lines, tooling: terms.lower.tooling })}</HelperText>
                </FormGroup>

                <StageSelect
                  id="toolingStage"
                  stages={stages}
                  value={formState.stage}
                  onChange={value => dispatch({ type: 'SET_FIELD', field: 'stage', value })}
                  disabled={isSubmitting}
                />

                <SubmitButton type="submit" disabled={isSubmitting || !isFormValid}>
                  {isSubmitting ? (
                    <><Spin><RefreshCw size={16} /></Spin>{editingTooling ? t('toolingTab.updating') : t('toolingTab.adding')}</>
                  ) : (
                    <>{editingTooling ? <Save size={16} /> : <Plus size={16} />}{editingTooling ? t('toolingTab.update', { tooling: terms.tooling }) : t('toolingTab.add', { tooling: terms.tooling })}</>
                  )}
                </SubmitButton>
              </Form>
            </FormContent>
          </StickyFormCard>
        </FormListGrid>

        <AwayStatuses statuses={statuses} onChanged={changed} />
      </DashboardSection>

      {confirmDialog && (
        <ConfirmationModal
          title={confirmDialog.title}
          message={confirmDialog.message}
          onConfirm={confirmDialog.onConfirm}
          onCancel={confirmDialog.onCancel}
          confirmLabel={t('toolingTab.delete2')}
          variant="danger"
        />
      )}
    </>
  );
}

ToolingTab.propTypes = {
  user: PropTypes.object
};

export default React.memo(ToolingTab);
