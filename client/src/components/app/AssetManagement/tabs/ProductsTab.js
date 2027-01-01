// client/src/components/app/AssetManagement/tabs/ProductsTab.js
// The plant's products. A product goes on a line directly; the toolings that make it are
// optional (many lines run none). It can sit in a family and has a revision.
// Uses the shared hooks, AssetMultiSelector and ConfirmationModal.

import React, { useMemo, useCallback, useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { api } from '../../../../utils/apiClient';
import { useApiCall } from '../../../../utils/apiUtils';
import { usePlantTerms, useLocalName, useFormSetup, useFillTime } from '../../../../hooks';
import { askedFields, valuesOf } from '../../../../utils/fields';
import { AnswerInputs, Button,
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
  Badge,
  Select,
  SecondaryText,
  Spin,
  TranslatedNamesFields,
  useConfirm
} from '../../common';
import ProductLimits from '../shared/ProductLimits';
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
  Activity,
  Layers,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  FileUp
} from 'lucide-react';
import validationRules from '../../../../utils/validationRules';
import { hasPermission } from '../../../../utils/permissions';
import ProductFamilies from './ProductFamilies';
import ProductsFromFile from './ProductsFromFile';
import Stages from './Stages';
import { useNotifications } from '../../../../hooks/useNotifications';
import { errorMessage } from '../../../../i18n/errors';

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
  productName: '',
  // Names in other languages
  names: {},
  selectedToolings: [],
  selectedLines: [],
  family: '',
  stage: '',
  revision: '',
  // What it answers to the plant's own fields on this form: { [field key]: value }
  answers: {}
};

const FILTER_FIELDS = [
  { key: 'product', accessor: (p) => p.productName },
  { key: 'tooling', accessor: (p) => p.associatedToolings?.map(m => m.name).join(' ') || '' },
  { key: 'line', accessor: (p) => p.associatedLines?.map(m => m.name).join(' ') || '' }
];

const SORT_ACCESSORS = {
  productName: (p) => p.productName || '',
  tooling: (p) => p.associatedToolings?.[0]?.name || '',
  line: (p) => p.associatedLines?.[0]?.name || ''
};

/** What the form sends for a product; `fields` are the plant's own on this form */
const toSend = (state, fields) => ({
  productName: state.productName,
  names: state.names,
  associatedToolings: state.selectedToolings,
  associatedLines: state.selectedLines,
  family: state.family || null,
  stage: state.stage || null,
  revision: state.revision.trim(),
  // Always sent, so the server knows it is the form's save and asks for what is needed
  answers: Object.fromEntries(askedFields(fields).filter(field => field.key in state.answers).map(field => [field.key, state.answers[field.key]]))
});

// ============================================================================
// MAIN COMPONENT
// ============================================================================

function ProductsTab({ user }) {
  const { t } = useTranslation('assets');
  // The label column, while security and records is on
  const labelsShown = useLabelsShown();
  const terms = usePlantTerms();
  const { data: productsData, loading: productsLoading, error: productsError, refetch: refetchProducts } = useApiCall('/products');
  // The window that brings products in from a file
  const [fileOpen, setFileOpen] = useState(false);
  // The tooling list fills the "used with" picker. Someone who may see products but not
  // tooling still gets the products (the whole tab showed an error for them).
  const canSeeTooling = hasPermission(user, 'VIEW_TOOLING') || hasPermission(user, 'MANAGE_TOOLING');
  const { data: toolingsData, loading: toolingsLoading, error: toolingsError } = useApiCall(canSeeTooling ? '/tooling' : null);

  // The lines a product is put on, and the families it can sit in
  const { data: linesData, loading: linesLoading } = useApiCall(hasPermission(user, 'VIEW_LINES') ? '/lines?fields=basic' : null);
  const [families, setFamilies] = useState([]);
  const refetchFamilies = useCallback(() => api.products.families.getAll()
    .then(({ data }) => setFamilies(data?.families || []))
    // Without them the form asks for no family
    .catch(() => setFamilies([])), []);
  // The plant's stages: being introduced, released
  const [stages, setStages] = useState([]);
  const refetchStages = useCallback(() => api.products.stages.getAll()
    .then(({ data }) => setStages(data?.stages || []))
    .catch(() => setStages([])), []);
  useEffect(() => { refetchFamilies(); refetchStages(); }, [refetchFamilies, refetchStages]);
  const localName = useLocalName();
  // What the plant chose for this form: which fields it shows and needs, and its own
  const form = useFormSetup('product');
  // How long the form takes to fill (Plant Settings > Forms says so)
  const fill = useFillTime();
  const timed = (send) => { const fillSeconds = fill.seconds(); fill.reset(); return send(fillSeconds); };
  const shown = { toolings: form.shows('toolings'), family: form.shows('family'), stage: form.shows('stage'), revision: form.shows('revision') };
  const needed = { family: form.needs('family'), stage: form.needs('stage'), revision: form.needs('revision') };
  const star = ' *';
  const confirm = useConfirm();
  const { showNotification } = useNotifications();
  const [lineSearch, setLineSearch] = useState('');

  const toolings = useMemo(() => toolingsData?.data?.toolings || [], [toolingsData]);
  const products = useMemo(() => productsData?.data?.products || [], [productsData]);
  const lines = useMemo(() => linesData?.data?.lines || [], [linesData]);

  // Shared form hook
  const {
    formState, dispatch, error, setError, success, isSubmitting,
    editingEntity: editingProduct, selectorSearch: toolingSearch,
    setSelectorSearch: setToolingSearch, handleSubmit, handleEdit, handleCancelEdit
  } = useAssetForm({
    initialFormState: INITIAL_FORM_STATE,
    validateFn: (state) => {
      // A name is all a product needs: its lines, its tooling, its family and its revision can wait
      return validationRules.productName(state.productName, terms.product) || null;
    },
    createFn: state => timed(fillSeconds => api.products.create({ ...toSend(state, form.fields), fillSeconds })),
    updateFn: (entity, state) => timed(fillSeconds => api.products.update(entity._id, { ...toSend(state, form.fields), fillSeconds })),
    refetch: () => { refetchProducts(); refetchFamilies(); refetchStages(); },
    mapEntityToForm: (product) => ({
      productName: product.productName,
      names: product.names || {},
      selectedToolings: (product.associatedToolings || []).map(m => m._id),
      selectedLines: (product.associatedLines || []).map(m => m._id),
      family: product.family?._id || '',
      stage: product.stage?._id || '',
      revision: product.revision || '',
      answers: valuesOf(product.answers)
    }),
    entityLabel: terms.product
  });

  // Shared sort/filter hooks
  const { sortField, sortDirection, handleSort } = useAssetSort('productName');
  const { filters, handleFilterChange, hasFilters } = useAssetFilter({ product: '', tooling: '', line: '' });

  const sortedAndFilteredProducts = useSortedAndFiltered(
    products, { filterFields: FILTER_FIELDS, sortAccessors: SORT_ACCESSORS },
    filters, sortField, sortDirection
  );

  // Delete confirmation via ConfirmationModal
  const [confirmDialog, setConfirmDialog] = React.useState(null);

  const handleDelete = useCallback((productId, productName) => {
    setConfirmDialog({
      title: t('productsTab.delete', { product: terms.product }),
      message: t('productsTab.areYouSureYouWant', { product: terms.lower.product, productName }),
      onConfirm: async () => {
        try {
          await api.products.delete(productId);
          refetchProducts();
        } catch (err) {
          setError(err.message || t('productsTab.errorDeleting', { product: terms.lower.product }));
        }
        setConfirmDialog(null);
      },
      onCancel: () => setConfirmDialog(null)
    });
  }, [refetchProducts, setError, terms, t]);

  // The lines it runs on: picked here, one by one
  const handleLineToggle = useCallback((lineId) => {
    const current = formState.selectedLines;
    dispatch({ type: 'SET_FIELD', field: 'selectedLines', value: current.includes(lineId) ? current.filter(id => id !== lineId) : [...current, lineId] });
  }, [formState.selectedLines, dispatch]);

  // The toolings that make it, where any does. Ticking one also ticks the lines it fits
  // (a help, not a rule: they can be unticked).
  const handleToolingToggle = useCallback((toolingId) => {
    const current = formState.selectedToolings;
    const adding = !current.includes(toolingId);
    dispatch({ type: 'SET_FIELD', field: 'selectedToolings', value: adding ? [...current, toolingId] : current.filter(id => id !== toolingId) });
    if (adding) {
      const fits = (toolings.find(m => m._id === toolingId)?.associatedLines || []).map(line => line._id || line);
      dispatch({ type: 'SET_FIELD', field: 'selectedLines', value: [...new Set([...formState.selectedLines, ...fits])] });
    }
  }, [formState.selectedToolings, formState.selectedLines, toolings, dispatch]);

  const handleRemoveTooling = useCallback((toolingId) => {
    dispatch({ type: 'SET_FIELD', field: 'selectedToolings', value: formState.selectedToolings.filter(id => id !== toolingId) });
  }, [formState.selectedToolings, dispatch]);

  // Retire a product, or bring it back: off every list people pick from, kept where it is named
  const setRetired = useCallback(async (product, retired) => {
    if (retired && !(await confirm({
      title: t('productsTab.retireTitle', { product: terms.lower.product }),
      message: t('productsTab.retireMessage'),
      itemName: product.productName,
      variant: 'warning',
      confirmText: t('productsTab.retire')
    }))) return;
    try {
      await (retired ? api.products.retire(product._id) : api.products.bringBack(product._id));
      showNotification({ type: 'success', message: t(retired ? 'productsTab.retiredDone' : 'productsTab.broughtBack', { name: product.productName }) });
      refetchProducts();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'assets:productsTab.retireFailed') });
    }
  }, [confirm, showNotification, refetchProducts, terms, t]);

  // Stats
  const stats = useMemo(() => ({
    total: products.length,
    onNoLine: products.filter(p => !p.associatedLines?.length).length,
    inAFamily: products.filter(p => p.family).length
  }), [products]);

  const isLoading = productsLoading || toolingsLoading || linesLoading;
  const hasError = productsError || toolingsError;
  const isFormValid = Boolean(formState.productName.trim());

  if (isLoading) return <LoadingSpinner message={t('productsTab.loadingData', { product: terms.lower.product })} />;
  if (hasError) return <ErrorMessage>{productsError || toolingsError}</ErrorMessage>;

  return (
    <>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {success && <SuccessMessage>{success}</SuccessMessage>}

      <DashboardSection>
        <AssetSectionHeader>
          <Activity size={20} />
          <AssetSectionTitle>{t('productsTab.overview')}</AssetSectionTitle>
        </AssetSectionHeader>

        <StatsGrid>
          <StatCardComponent title={t('productsTab.totalTitle', { products: terms.products })} value={stats.total} icon={Package} variant="blue" subtitle={t('productsTab.registeredInSystem')} />
          <StatCardComponent title={t('productsTab.onNoLine', { line: terms.line })} value={stats.onNoLine} icon={AlertTriangle} variant={stats.onNoLine ? 'orange' : 'green'} subtitle={t('productsTab.onNoLineSubtitle')} />
          <StatCardComponent title={t('productsTab.inAFamily')} value={stats.inAFamily} icon={Layers} variant="green" subtitle={t('productsTab.inAFamilySubtitle')} />
        </StatsGrid>

        <AssetSectionHeader>
          <Settings size={20} />
          <AssetSectionTitle>{t('productsTab.configuration', { product: terms.product })}</AssetSectionTitle>
        </AssetSectionHeader>

        <FormListGrid>
          {/* List Section */}
          <ListCard>
            <ListCardHeader>
              <ListCardTitle>
                <Package size={20} />
                {t('productsTab.library', { product: terms.product })}
                <CountBadge>{hasFilters ? t('productsTab.totalShown', { total: products.length, shown: sortedAndFilteredProducts.length }) : t('productsTab.total', { total: products.length })}</CountBadge>
              </ListCardTitle>
              {/* Many at once, from a spreadsheet */}
              <Button type="button" $variant="secondary" $size="sm" onClick={() => setFileOpen(true)}>
                <FileUp size={16} />
                {t('assetTree.fromFile')}
              </Button>
            </ListCardHeader>

            <ControlsBar>
              <FilterContainer>
                <FilterInput type="text" aria-label={t('productsTab.filterBy', { product: terms.lower.product })} placeholder={t('productsTab.filterBy', { product: terms.lower.product })} value={filters.product} onChange={handleFilterChange('product')} />
                <FilterInput type="text" aria-label={t('productsTab.filterBy2', { tooling: terms.lower.tooling })} placeholder={t('productsTab.filterBy2', { tooling: terms.lower.tooling })} value={filters.tooling} onChange={handleFilterChange('tooling')} />
                <FilterInput type="text" aria-label={t('productsTab.filterBy3', { line: terms.lower.line })} placeholder={t('productsTab.filterBy3', { line: terms.lower.line })} value={filters.line} onChange={handleFilterChange('line')} />
              </FilterContainer>
            </ControlsBar>

            <CardContent>
              {sortedAndFilteredProducts.length === 0 ? (
                <EmptyState
                  icon={Filter}
                  title={hasFilters ? t('productsTab.noMatchYourFilters', { products: terms.lower.products }) : t('productsTab.noCreatedYet', { products: terms.lower.products })}
                  message={hasFilters ? t('productsTab.tryAdjustingYourSearchCriteria') : t('productsTab.addYourFirstUsingThe', { product: terms.lower.product })}
                />
              ) : (
                <TableContainer>
                  <ResponsiveTable>
                    <thead>
                      <tr>
                        <SortableHeader onClick={() => handleSort('productName')}>
                          {t('productsTab.name', { product: terms.product })}
                          {sortField === 'productName' && <SortIcon>{sortDirection === 'asc' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</SortIcon>}
                        </SortableHeader>
                        <Td as="th">{t('productsTab.family')}</Td>
                        {labelsShown && <Td as="th">{t('productsTab.classification')}</Td>}
                        <SortableHeader onClick={() => handleSort('tooling')}>
                          {t('productsTab.associated', { toolings: terms.toolings })}
                          {sortField === 'tooling' && <SortIcon>{sortDirection === 'asc' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</SortIcon>}
                        </SortableHeader>
                        <SortableHeader onClick={() => handleSort('line')}>
                          {t('productsTab.associated2', { lines: terms.lines })}
                          {sortField === 'line' && <SortIcon>{sortDirection === 'asc' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</SortIcon>}
                        </SortableHeader>
                        <Td as="th">{t('productsTab.actions')}</Td>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedAndFilteredProducts.map(product => (
                        <tr key={product._id}>
                          <Td data-label={t('productsTab.name', { product: terms.product })}>
                            {product.productName}{' '}
                            <StageBadge stage={product.stage} />{' '}
                            {product.switchedOffAt && <Badge $variant="neutral">{t('productsTab.retiredTag')}</Badge>}
                            {product.revision && <SecondaryText as="div">{t('productsTab.revisionIs', { revision: product.revision })}</SecondaryText>}
                          </Td>
                          <Td data-label={t('productsTab.family')}>{product.family ? localName(product.family, 'name') : ''}</Td>
                          {labelsShown && (
                            <Td data-label={t('productsTab.classification')}>
                              <ClassificationBadge classification={product.classification} />
                            </Td>
                          )}
                          <Td data-label={t('productsTab.associated', { toolings: terms.toolings })}>
                            {product.associatedToolings?.length > 0 ? product.associatedToolings.map(m => m.name).join(', ') : t('productsTab.noAssigned', { toolings: terms.lower.toolings })}
                          </Td>
                          <Td data-label={t('productsTab.associated2', { lines: terms.lines })}>
                            {product.associatedLines?.length > 0 ? product.associatedLines.map(m => m.name).join(', ') : t('productsTab.noAssigned2', { lines: terms.lower.lines })}
                          </Td>
                          <Td>
                            <TableActionButtons>
                              <IconActionButton onClick={() => handleEdit(product)} title={t('productsTab.edit', { product: terms.lower.product })}><Edit3 size={15} /></IconActionButton>
                              {product.switchedOffAt
                                ? <IconActionButton onClick={() => setRetired(product, false)} title={t('productsTab.bringBack2', { name: product.productName })}><ArchiveRestore size={15} /></IconActionButton>
                                : <IconActionButton onClick={() => setRetired(product, true)} title={t('productsTab.retire2', { name: product.productName })}><Archive size={15} /></IconActionButton>}
                              <IconActionButton onClick={() => handleDelete(product._id, product.productName)} $variant="danger" title={t('productsTab.delete', { product: terms.lower.product })}><Trash2 size={15} /></IconActionButton>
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
                {editingProduct ? t('productsTab.edit', { product: terms.product }) : t('productsTab.addNew', { product: terms.product })}
              </FormTitle>
              {editingProduct && (
                <FormCloseButton type="button" onClick={handleCancelEdit} disabled={isSubmitting}>
                  <X size={16} />
                </FormCloseButton>
              )}
            </FormHeader>

            <FormContent>
              <Form onSubmit={handleSubmit} {...fill.watch}>
                <FormGroup>
                  <InputLabel htmlFor="productName">{t('productsTab.name', { product: terms.product })}</InputLabel>
                  <StyledInput
                    id="productName"
                    type="text"
                    value={formState.productName}
                    onChange={(e) => dispatch({ type: 'SET_FIELD', field: 'productName', value: e.target.value })}
                    placeholder={t('productsTab.enterName', { product: terms.lower.product })}
                    disabled={isSubmitting}
                    required
                  />
                </FormGroup>

                <TranslatedNamesFields
                  value={formState.names}
                  onChange={names => dispatch({ type: 'SET_FIELD', field: 'names', value: names })}
                  idPrefix="product"
                  disabled={isSubmitting}
                />

                <FormGroup>
                  <InputLabel>{t('productsTab.runsOn', { lines: terms.lines })}</InputLabel>
                  <AssetMultiSelector
                    items={lines}
                    selectedIds={formState.selectedLines}
                    onToggle={handleLineToggle}
                    onRemove={handleLineToggle}
                    displayField="name"
                    searchPlaceholder={t('productsTab.search', { toolings: terms.lower.lines })}
                    emptyText={t('productsTab.noSelected', { toolings: terms.lower.lines })}
                    noMatchText={t('productsTab.noMatchYourSearch', { toolings: terms.lower.lines })}
                    noItemsText={t('productsTab.noAvailable', { toolings: terms.lower.lines })}
                    disabled={isSubmitting}
                    searchValue={lineSearch}
                    onSearchChange={setLineSearch}
                  />
                  <HelperText>{t('productsTab.runsOnHelp', { line: terms.lower.line, product: terms.lower.product })}</HelperText>
                </FormGroup>

                {/* Tooling is optional, and asked only where the plant has any */}
                {toolings.length > 0 && shown.toolings && (
                <FormGroup>
                  <InputLabel>{t('productsTab.madeWith', { toolings: terms.toolings })}</InputLabel>
                  <AssetMultiSelector
                    items={toolings}
                    selectedIds={formState.selectedToolings}
                    onToggle={handleToolingToggle}
                    onRemove={handleRemoveTooling}
                    displayField="name"
                    searchPlaceholder={t('productsTab.search', { toolings: terms.lower.toolings })}
                    emptyText={t('productsTab.noSelected', { toolings: terms.lower.toolings })}
                    noMatchText={t('productsTab.noMatchYourSearch', { toolings: terms.lower.toolings })}
                    noItemsText={t('productsTab.noAvailable', { toolings: terms.lower.toolings })}
                    disabled={isSubmitting}
                    searchValue={toolingSearch}
                    onSearchChange={setToolingSearch}
                  />
                  <HelperText>{t('productsTab.madeWithHelp', { tooling: terms.lower.tooling, lines: terms.lower.lines })}</HelperText>
                </FormGroup>
                )}

                {families.length > 0 && shown.family && (
                <FormGroup>
                  <InputLabel htmlFor="productFamily">{t('productsTab.family')}{needed.family && star}</InputLabel>
                  <Select
                    id="productFamily"
                    value={formState.family}
                    onChange={(e) => dispatch({ type: 'SET_FIELD', field: 'family', value: e.target.value })}
                    disabled={isSubmitting}
                  >
                    <option value="">{t('productsTab.noFamily')}</option>
                    {families.map(family => <option key={family._id} value={family._id}>{localName(family, 'name')}</option>)}
                  </Select>
                </FormGroup>
                )}

                {shown.stage && (
                <StageSelect
                  id="productStage"
                  stages={stages}
                  value={formState.stage}
                  onChange={value => dispatch({ type: 'SET_FIELD', field: 'stage', value })}
                  disabled={isSubmitting}
                  needed={needed.stage}
                />
                )}

                {shown.revision && (
                <FormGroup>
                  <InputLabel htmlFor="productRevision">{needed.revision ? `${t('productsTab.revisionNeeded')}${star}` : t('productsTab.revision')}</InputLabel>
                  <StyledInput
                    id="productRevision"
                    type="text"
                    value={formState.revision}
                    onChange={(e) => dispatch({ type: 'SET_FIELD', field: 'revision', value: e.target.value })}
                    maxLength={30}
                    disabled={isSubmitting}
                  />
                  <HelperText>{t('productsTab.revisionHelp')}</HelperText>
                </FormGroup>
                )}

                {/* The plant's own fields on this form */}
                <AnswerInputs
                  fields={form.fields}
                  values={formState.answers}
                  onChange={(key, value) => dispatch({ type: 'SET_FIELD', field: 'answers', value: { ...formState.answers, [key]: value } })}
                  columns={1}
                  disabled={isSubmitting}
                />

                <SubmitButton type="submit" disabled={isSubmitting || !isFormValid}>
                  {isSubmitting ? (
                    <><Spin><RefreshCw size={16} /></Spin>{editingProduct ? t('productsTab.updating') : t('productsTab.adding')}</>
                  ) : (
                    <>{editingProduct ? <Save size={16} /> : <Plus size={16} />}{editingProduct ? t('productsTab.update', { product: terms.product }) : t('productsTab.add', { product: terms.product })}</>
                  )}
                </SubmitButton>
              </Form>
              {/* Its own limits, saved by themselves: what an inspection check measures against */}
              {editingProduct && <ProductLimits key={editingProduct._id} product={editingProduct} onSaved={refetchProducts} />}
            </FormContent>
          </StickyFormCard>
        </FormListGrid>

        {/* The list is read again when the window closes: reading it sooner would take the page,
            and the window with what it says came in, off the screen while it loads */}
        <ProductsFromFile isOpen={fileOpen} onClose={() => { setFileOpen(false); refetchProducts(); }} onDone={() => {}} />
        <ProductFamilies families={families} onChanged={() => { refetchFamilies(); refetchProducts(); }} />
        <Stages stages={stages} onChanged={() => { refetchStages(); refetchProducts(); }} />
      </DashboardSection>

      {confirmDialog && (
        <ConfirmationModal
          title={confirmDialog.title}
          message={confirmDialog.message}
          onConfirm={confirmDialog.onConfirm}
          onCancel={confirmDialog.onCancel}
          confirmLabel={t('productsTab.delete2')}
          variant="danger"
        />
      )}
    </>
  );
}

ProductsTab.propTypes = {
  user: PropTypes.object
};

export default React.memo(ProductsTab);
