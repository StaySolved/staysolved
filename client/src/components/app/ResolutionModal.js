// client/src/components/app/ResolutionModal.js
// Modal for resolving issues with root cause, actions taken, and attachments

// 1. React and React hooks
import React, { useState, useCallback, useEffect, useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons (lucide-react ONLY)
import { Camera, X, Loader, Search, CheckCircle } from 'lucide-react';

// 5. API and utilities
import { api } from '../../utils/apiClient';
import { formatFileSize, processSingleFile } from '../../utils/imageProcessing';
import { formatDay } from '../../i18n/format';

// 6. Custom hooks
import { usePlantSettings, useSeenBefore, useLocalName, useFormSetup, useFillTime } from '../../hooks';
import { askedFields, valuesOf } from '../../utils/fields';

// 6. Common components
import {
  // Buttons
  ActionButton,
  ButtonGroup,
  // Form components
  TextArea,
  ModalFormContent,
  FormGroup,
  InputLabel,
  RequiredIndicator,
  CharCount,
  ModalLoadingContainer,
  CheckboxRow,
  CheckboxLabel,
  // Search components
  SearchableSelect,
  SearchInput,
  SearchIcon,
  DropdownList,
  DropdownItem,
  useCombobox,
  // File upload components
  FileInput,
  FileList,
  FileItem,
  FileInfo,
  FileName,
  FileSize,
  FileActionButton,
  CameraButtonLabel,
  ProcessingStatus,
  // Feedback components
  ErrorMessage,
  SecondaryText,
  IconActionButton,
  Spin,
  SeenBefore,
  TagMultiSelect,
  AnswerInputs,
  Button
} from './common';
import Modal from './common/Modal/Modal';
import BelongsToField, { belongsToOf, belongsToChanged } from './BelongsToField';

// ==================== STYLED COMPONENTS ====================

// Match WideModalContent sizing from LineDetailsModal
const ResolutionModalContent = styled(Modal.Content)`
  max-width: 700px;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    max-width: 100%;
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    max-width: 800px;
  }
`;

// Multi-select container with search
const QuickPick = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

const MultiSelectContainer = styled.div`
  position: relative;
`;

const MultiSelectInput = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  min-height: 46px;
  padding: ${({ theme }) => theme.spacing[2]};
  padding-right: ${({ theme }) => theme.spacing[8]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  cursor: pointer;
  transition: border-color ${({ theme }) => theme.transitions.base};

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const SelectedTag = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background-color: ${({ theme }) => theme.colors.primary.main}15;
  color: ${({ theme }) => theme.colors.primary.text};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const MultiSelectSearchInput = styled.input`
  border: none;
  outline: none;
  flex: 1;
  min-width: 120px;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  background: transparent;
  padding: ${({ theme }) => theme.spacing[1]};

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }
`;

const MultiSelectSearchIcon = styled.div`
  position: absolute;
  right: ${({ theme }) => theme.spacing[3]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  pointer-events: none;
`;

const MultiSelectDropdown = styled.ul`
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  z-index: ${({ theme }) => theme.zIndex.dropdown};
  margin-top: ${({ theme }) => theme.spacing[1]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.md};
  max-height: 200px;
  overflow-y: auto;
  margin-bottom: 0;
  padding: 0;
  list-style: none;
`;

const MultiSelectOption = styled.li`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background-color: ${({ theme, $isSelected }) =>
    $isSelected ? theme.colors.primary.main + '15' : 'transparent'};
  display: flex;
  align-items: center;
  justify-content: space-between;
  transition: background-color ${({ theme }) => theme.transitions.fast};

  &:hover {
    background-color: ${({ theme, $isSelected }) =>
      $isSelected ? theme.colors.primary.main + '20' : theme.colors.neutral.background.main};
  }

  /* Highlighted from the keyboard (useCombobox) */
  ${({ $active, theme }) => $active && `box-shadow: inset 3px 0 0 ${theme.colors.secondary.main};`}
`;

const NoResults = styled.li`
  padding: ${({ theme }) => theme.spacing[3]};
  text-align: center;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  list-style: none;
`;

// ==================== CONSTANTS ====================

// A few words ("Fuse blown"), not "ok": at 15 characters, fixes that said enough were refused
const MIN_COMMENT_LENGTH = 8;
const MAX_COMMENT_LENGTH = 500;
const MAX_REASON_LENGTH = 200;
const MAX_FILES = 5;

// ==================== COMPONENT ====================

/** Options seen for this problem before come first, most common first */
const seenFirst = (options, seenKeys = []) => {
  if (seenKeys.length === 0) return options;
  const rank = key => (seenKeys.includes(key) ? seenKeys.indexOf(key) : seenKeys.length);
  return [...options].sort((a, b) => rank(a.key) - rank(b.key));
};

const ResolutionModal = ({ isOpen, onClose, onSubmit, isSubmitting = false, submitError = null, correcting = null, lineId = null, issueId = null }) => {
  // Photo uploads are off on the demo site (server/middleware/demoLock.js)
  const { demoMode } = usePlantSettings();
  // What the plant chose for this form (Plant Settings > Forms): what it shows and needs, and its own fields
  const setup = useFormSetup('issue_resolve');
  // How long the form takes to fill, from the first thing touched in it
  const fill = useFillTime();
  const asks = { whoElse: setup.shows('whoElse'), temporary: setup.shows('temporary'), photo: setup.shows('photo') };
  const needs = { details: setup.needs('details'), photo: setup.needs('photo') };
  const { t } = useTranslation('issues');
  // Root causes and actions in the person's language; their keys stay the values
  const localName = useLocalName();
  const label = useCallback(option => localName(option, 'label'), [localName]);
  // Search the plant's name and its names in other languages
  const matches = (option, search) => [option.label, ...Object.values(option.names || {})].some(n => n.toLowerCase().includes(search));

  // ==================== STATE ====================

  // Form state
  const [formState, setFormState] = useState({
    rootCause: '',
    actionsTaken: [],
    additionalComments: '',
    // Only when a recorded fix is being corrected: why
    reason: '',
    // A temporary fix, what the proper one needs, and "this makes the one in place permanent"
    isTemporary: false,
    temporaryNeeds: '',
    makesPermanent: false,
    // The others who fixed it, beside the person recording the fix (a colleague, a contractor)
    alsoFixedBy: [],
    // What it belongs to: its line, until someone says otherwise
    belongsTo: belongsToOf(null),
    // What the fix answers to the plant's own fields on this form: { [field key]: value }
    answers: {}
  });

  // Search state for dropdowns
  const [rootCauseSearch, setRootCauseSearch] = useState('');
  const [rootCauseOpen, setRootCauseOpen] = useState(false);
  const [actionsSearch, setActionsSearch] = useState('');
  const [actionsOpen, setActionsOpen] = useState(false);

  // File state
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isProcessingImages, setIsProcessingImages] = useState(false);

  // Error state
  const [error, setError] = useState('');

  // Options state
  const [optionsState, setOptionsState] = useState({
    rootCauses: [],
    actionsTaken: [],
    loading: true,
    error: ''
  });

  // Refs for click-outside detection

  // ==================== FORM HELPERS ====================

  const updateFormState = useCallback((updates) => {
    setFormState(prev => ({ ...prev, ...updates }));
  }, []);

  const updateOptionsState = useCallback((updates) => {
    setOptionsState(prev => ({ ...prev, ...updates }));
  }, []);

  // ==================== DATA FETCHING ====================

  useEffect(() => {
    const fetchOptions = async () => {
      if (!isOpen) return;

      updateOptionsState({ loading: true, error: '' });

      try {
        const [rootCausesRes, actionsRes] = await Promise.all([
          api.resolution.rootCauses.getAll({ activeOnly: 'true' }),
          api.resolution.actionsTaken.getAll({ activeOnly: 'true' })
        ]);

        updateOptionsState({
          rootCauses: rootCausesRes.data?.rootCauses || rootCausesRes.rootCauses || [],
          actionsTaken: actionsRes.data?.actionsTaken || actionsRes.actionsTaken || [],
          loading: false
        });
      } catch (err) {
        console.error('Error fetching resolution options:', err);
        updateOptionsState({
          loading: false,
          error: t('resolve.loadFailed')
        });
      }
    };

    fetchOptions();
  }, [isOpen, updateOptionsState, t]);

  // The people who can be named on the fix beside the person recording it
  const [fixers, setFixers] = useState([]);
  useEffect(() => {
    if (!isOpen || correcting) return undefined;
    let alive = true;
    api.lines.fixers()
      .then((res) => { if (alive) setFixers(res.data?.people || []); })
      .catch(() => { if (alive) setFixers([]); });
    return () => { alive = false; };
  }, [isOpen, correcting]);

  // Reset form when modal closes
  useEffect(() => {
    if (!isOpen) {
      setFormState({
        rootCause: '',
        actionsTaken: [],
        additionalComments: '',
        reason: '',
        isTemporary: false,
        temporaryNeeds: '',
        makesPermanent: false,
        alsoFixedBy: [],
        belongsTo: belongsToOf(null),
        answers: {}
      });
      setRootCauseSearch('');
      setRootCauseOpen(false);
      setActionsSearch('');
      setActionsOpen(false);
      setSelectedFiles([]);
      setError('');
      fill.reset();
    }
  }, [isOpen, fill]);

  // Correcting a recorded fix: start from the fix as it stands. A cause or an action the
  // plant has since deactivated is left for the person to pick again.
  const correctingId = correcting?._id || null;
  useEffect(() => {
    if (!isOpen || !correctingId || optionsState.loading) return;
    const fix = correcting.resolution || {};
    setFormState({
      rootCause: optionsState.rootCauses.some(c => c.key === fix.rootCause) ? fix.rootCause : '',
      actionsTaken: (fix.actionsTaken || []).filter(key => optionsState.actionsTaken.some(a => a.key === key)),
      additionalComments: fix.additionalComments || '',
      reason: '',
      isTemporary: false,
      temporaryNeeds: '',
      makesPermanent: false,
      // What it was said to belong to
      belongsTo: belongsToOf(correcting),
      answers: valuesOf(fix.answers)
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per issue, when its options are in; a live update of the issue must not wipe what was typed
  }, [isOpen, correctingId, optionsState.loading]);

  // How this problem was fixed before on this line (when the caller says which issue)
  // ...and whether a temporary fix of it is still in place there
  const { seenBefore, temporaryFix } = useSeenBefore(isOpen && !correcting ? lineId : null, issueId);

  /** "Use this fix": the root cause and actions of the fix that held best; the technician still writes the details */
  const useFix = useCallback((data) => {
    const knownActions = data.bestFix.actions.filter(key => optionsState.actionsTaken.some(a => a.key === key));
    updateFormState({ rootCause: data.bestFix.rootCause, actionsTaken: knownActions });
  }, [optionsState.actionsTaken, updateFormState]);

  // ==================== COMPUTED VALUES ====================

  const commentsLength = formState.additionalComments.trim().length;
  // Root cause and actions are the fix that held ("Use this fix", or picked the same by hand)
  const usual = seenBefore?.bestFix?.proven ? seenBefore.bestFix : null;
  const matchesUsualFix = Boolean(usual && formState.rootCause === usual.rootCause
    && formState.actionsTaken.length > 0
    && formState.actionsTaken.length === usual.actions.length
    && usual.actions.every(key => formState.actionsTaken.includes(key)));
  const isNearLimit = commentsLength > (MAX_COMMENT_LENGTH - 100);
  // The fix that held already says what was done, so its details are optional
  const detailsNeeded = !matchesUsualFix || needs.details;
  // The plant's "Not known yet" (a fixed entry of the root causes), offered as one tap
  const notKnown = optionsState.rootCauses.find(rc => rc.key === 'not_known' && rc.isActive !== false);

  const filteredRootCauses = useMemo(() => {
    const ordered = seenFirst(optionsState.rootCauses, seenBefore?.rootCauses);
    if (!rootCauseSearch.trim()) return ordered;
    const search = rootCauseSearch.toLowerCase();
    return ordered.filter(rc => matches(rc, search));
  }, [optionsState.rootCauses, rootCauseSearch, seenBefore]);

  const filteredActions = useMemo(() => {
    const ordered = seenFirst(optionsState.actionsTaken, seenBefore?.actions);
    if (!actionsSearch.trim()) return ordered;
    const search = actionsSearch.toLowerCase();
    return ordered.filter(a => matches(a, search));
  }, [optionsState.actionsTaken, actionsSearch, seenBefore]);

  // Get the label for the selected root cause
  const selectedRootCauseLabel = useMemo(() => {
    if (!formState.rootCause) return '';
    const rc = optionsState.rootCauses.find(r => r.key === formState.rootCause);
    return rc ? label(rc) : formState.rootCause;
  }, [formState.rootCause, optionsState.rootCauses, label]);

  // Dynamic placeholder text based on selections
  const commentPlaceholder = useMemo(() => {
    const rootCause = formState.rootCause;
    const selectedActions = formState.actionsTaken;

    if (!rootCause && selectedActions.length === 0) {
      return t('resolve.placeholderEmpty');
    }

    const prompts = [];

    const selectedRootCause = optionsState.rootCauses.find(rc => rc.key === rootCause);
    if (selectedRootCause) {
      prompts.push(t('resolve.placeholderCause', { cause: label(selectedRootCause).toLowerCase() }));
    }

    if (selectedActions.length > 0) {
      prompts.push(t('resolve.placeholderActions'));
      selectedActions.forEach(actionKey => {
        const action = optionsState.actionsTaken.find(a => a.key === actionKey);
        if (action) {
          prompts.push(t('resolve.placeholderAction', { action: label(action) }));
        }
      });
    }

    return prompts.join(" ");
  }, [formState.rootCause, formState.actionsTaken, optionsState.rootCauses, optionsState.actionsTaken, t, label]);

  // ==================== ROOT CAUSE HANDLERS ====================

  const handleRootCauseSelect = useCallback((rc) => {
    updateFormState({ rootCause: rc.key });
    setRootCauseSearch('');
    setRootCauseOpen(false);
  }, [updateFormState]);

  // ==================== ACTIONS HANDLERS ====================

  const handleActionToggle = useCallback((action) => {
    const value = action.key;
    const current = formState.actionsTaken;
    if (current.includes(value)) {
      updateFormState({ actionsTaken: current.filter(v => v !== value) });
    } else {
      updateFormState({ actionsTaken: [...current, value] });
    }
  }, [formState.actionsTaken, updateFormState]);

  // Both lists work from the keyboard and close on Tab or a click elsewhere
  const rootCauseCombo = useCombobox({
    open: rootCauseOpen,
    setOpen: setRootCauseOpen,
    count: filteredRootCauses.length,
    onPick: index => handleRootCauseSelect(filteredRootCauses[index])
  });
  const actionsCombo = useCombobox({
    open: actionsOpen,
    setOpen: setActionsOpen,
    count: filteredActions.length,
    onPick: index => handleActionToggle(filteredActions[index]),
    multiple: true
  });

  const handleActionRemove = useCallback((e, value) => {
    e.stopPropagation();
    updateFormState({ actionsTaken: formState.actionsTaken.filter(v => v !== value) });
  }, [formState.actionsTaken, updateFormState]);

  const getActionLabel = useCallback((value) => {
    const option = optionsState.actionsTaken.find(a => a.key === value);
    return option ? label(option) : value;
  }, [optionsState.actionsTaken, label]);

  // ==================== FILE HANDLING ====================

  const handleFileSelect = useCallback(async (files) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    setIsProcessingImages(true);
    setError('');

    const processedFiles = [];

    for (const file of fileArray) {
      try {
        const processedFile = await processSingleFile(file);
        processedFiles.push(processedFile);
      } catch (err) {
        console.error('Image processing failed:', err);
        setError(err.message || t('resolve.imageFailed'));
        continue;
      }
    }

    setSelectedFiles(prev => {
      const totalFiles = prev.length + processedFiles.length;
      if (totalFiles > MAX_FILES) {
        setError(t('resolve.maxFiles', { count: MAX_FILES }));
        return prev;
      }
      return [...prev, ...processedFiles];
    });

    setIsProcessingImages(false);
  }, [t]);

  const removeSelectedFile = useCallback((index) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  }, []);

  // ==================== FORM HANDLERS ====================

  const handleSubmit = useCallback(() => {
    setError('');

    if (!formState.rootCause) {
      setError(t('resolve.selectRootCause'));
      return;
    }

    if (formState.actionsTaken.length === 0) {
      setError(t('resolve.selectAction'));
      return;
    }

    const commentLength = formState.additionalComments.trim().length;

    // The usual fix already says what was done, so its details are optional;
    // a fix someone works out themselves needs a few words
    if (commentLength === 0 && detailsNeeded) {
      setError(t('resolve.detailsRequired'));
      return;
    }

    if (commentLength > 0 && commentLength < MIN_COMMENT_LENGTH) {
      const remaining = MIN_COMMENT_LENGTH - commentLength;
      setError(t('resolve.moreDetail', { remaining, min: MIN_COMMENT_LENGTH }));
      return;
    }

    if (correcting && !formState.reason.trim()) {
      setError(t('correct.reasonRequired'));
      return;
    }

    // "Something else in the plant" needs the thing itself
    if (formState.belongsTo.kind !== 'line' && !formState.belongsTo.id) {
      setError(t('belongsTo.pickOne'));
      return;
    }

    const submissionData = {
      ...formState,
      // Sent only where it was changed: an issue belongs to its line until someone says otherwise
      belongsTo: belongsToChanged(correcting, formState.belongsTo) ? formState.belongsTo : undefined,
      reason: formState.reason.trim(),
      fillSeconds: fill.seconds(),
      // Always sent, with what the form asks today: the server then asks for what the plant made needed
      answers: Object.fromEntries(askedFields(setup.fields).filter(field => field.key in formState.answers).map(field => [field.key, formState.answers[field.key]])),
      attachments: selectedFiles
    };

    onSubmit(submissionData);
  }, [formState, selectedFiles, onSubmit, t, detailsNeeded, correcting, setup.fields, fill]);

  // ==================== EARLY RETURN ====================

  if (!isOpen) return null;

  // ==================== RENDER ====================

  return (
    <Modal.Background onClick={onClose}>
      <ResolutionModalContent onClick={e => e.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>{correcting ? t('correct.title') : t('resolve.title')}</Modal.Title>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>

        <ModalFormContent {...fill.watch}>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          {!error && submitError && <ErrorMessage>{submitError}</ErrorMessage>}
          {optionsState.error && <ErrorMessage>{optionsState.error}</ErrorMessage>}

          {correcting && <SecondaryText>{t('correct.intro')}</SecondaryText>}
          {!optionsState.loading && !correcting && <SeenBefore data={seenBefore} onUseFix={useFix} />}

          {optionsState.loading ? (
            <ModalLoadingContainer>
              <Spin><Loader size={20} /></Spin>
              {t('resolve.loadingOptions')}
            </ModalLoadingContainer>
          ) : (
            <>
              {/* Root Cause - Searchable single select */}
              <FormGroup>
                <InputLabel htmlFor="resolve-root-cause">
                  {t('resolve.rootCause')} <RequiredIndicator>*</RequiredIndicator>
                </InputLabel>
                <SearchableSelect ref={rootCauseCombo.containerRef}>
                  <SearchInput
                    {...rootCauseCombo.inputProps}
                    id="resolve-root-cause"
                    value={rootCauseOpen ? rootCauseSearch : selectedRootCauseLabel}
                    onChange={(e) => {
                      setRootCauseSearch(e.target.value);
                      if (!rootCauseOpen) setRootCauseOpen(true);
                    }}
                    onClick={() => {
                      if (rootCauseOpen) {
                        setRootCauseOpen(false);
                      } else {
                        setRootCauseOpen(true);
                        setRootCauseSearch('');
                      }
                    }}
                    placeholder={t('resolve.searchRootCauses')}
                    disabled={optionsState.loading}
                  />
                  <SearchIcon aria-hidden="true">
                    <Search size={18} />
                  </SearchIcon>
                  {rootCauseOpen && (
                    <DropdownList {...rootCauseCombo.listProps}>
                      {filteredRootCauses.length === 0 ? (
                        <NoResults>{t('resolve.noRootCauses')}</NoResults>
                      ) : (
                        filteredRootCauses.map((rc, index) => (
                          <DropdownItem
                            key={rc._id || rc.key}
                            {...rootCauseCombo.optionProps(index, formState.rootCause === rc.key)}
                            onClick={() => handleRootCauseSelect(rc)}
                          >
                            {label(rc)}
                          </DropdownItem>
                        ))
                      )}
                    </DropdownList>
                  )}
                </SearchableSelect>
                {/* "Not known yet" is the honest answer often enough to be one tap, not a search */}
                {!formState.rootCause && notKnown && (
                  <QuickPick>
                    <Button type="button" $variant="outline" $size="sm" onClick={() => handleRootCauseSelect(notKnown)}>
                      {label(notKnown)}
                    </Button>
                  </QuickPick>
                )}
              </FormGroup>

              {/* Actions Taken - Searchable multi-select */}
              <FormGroup>
                <InputLabel htmlFor="resolve-actions">
                  {t('resolve.actionsTaken')} <RequiredIndicator>*</RequiredIndicator>
                </InputLabel>
                <MultiSelectContainer ref={actionsCombo.containerRef}>
                  <MultiSelectInput onClick={() => setActionsOpen(prev => !prev)}>
                    {formState.actionsTaken.map(value => (
                      <SelectedTag key={value}>
                        <span>{getActionLabel(value)}</span>
                        <IconActionButton
                          $variant="danger"
                          $size="sm"
                          type="button"
                          aria-label={t('resolve.removeAction', { action: getActionLabel(value) })}
                          onClick={(e) => handleActionRemove(e, value)}
                        >
                          <X size={14} aria-hidden="true" />
                        </IconActionButton>
                      </SelectedTag>
                    ))}
                    <MultiSelectSearchInput
                      {...actionsCombo.inputProps}
                      id="resolve-actions"
                      value={actionsSearch}
                      onChange={(e) => {
                        setActionsSearch(e.target.value);
                        if (!actionsOpen) setActionsOpen(true);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      onFocus={() => { if (!actionsOpen) setActionsOpen(true); }}
                      placeholder={formState.actionsTaken.length === 0 ? t('resolve.searchActions') : t('resolve.searchMore')}
                    />
                    <MultiSelectSearchIcon aria-hidden="true">
                      <Search size={18} />
                    </MultiSelectSearchIcon>
                  </MultiSelectInput>
                  {actionsOpen && (
                    <MultiSelectDropdown {...actionsCombo.listProps}>
                      {filteredActions.length === 0 ? (
                        <NoResults>{t('resolve.noActions')}</NoResults>
                      ) : (
                        filteredActions.map((action, index) => {
                          const isSelected = formState.actionsTaken.includes(action.key);
                          return (
                            <MultiSelectOption
                              key={action._id || action.key}
                              {...actionsCombo.optionProps(index, isSelected)}
                              $isSelected={isSelected}
                              onClick={() => handleActionToggle(action)}
                            >
                              {label(action)}
                              {isSelected && <CheckCircle size={14} />}
                            </MultiSelectOption>
                          );
                        })
                      )}
                    </MultiSelectDropdown>
                  )}
                </MultiSelectContainer>
              </FormGroup>

              {/* Specific Details */}
              <FormGroup>
                <InputLabel htmlFor="additionalComments">
                  {t('resolve.details')} {detailsNeeded && <RequiredIndicator>*</RequiredIndicator>}
                </InputLabel>
                <TextArea
                  id="additionalComments"
                  value={formState.additionalComments}
                  onChange={e => updateFormState({
                    additionalComments: e.target.value.slice(0, MAX_COMMENT_LENGTH)
                  })}
                  placeholder={commentPlaceholder}
                  maxLength={MAX_COMMENT_LENGTH}
                  rows={4}
                  required={detailsNeeded}
                />
                <CharCount $isNearLimit={isNearLimit}>
                  {detailsNeeded ? t('resolve.detailsMinimum', { min: MIN_COMMENT_LENGTH }) : t('resolve.detailsOptional')}
                  {' · '}
                  {t('resolve.characters', { count: commentsLength, max: MAX_COMMENT_LENGTH })}
                </CharCount>
              </FormGroup>

              {/* The plant's own fields on the resolve form */}
              <AnswerInputs
                fields={setup.fields}
                values={formState.answers}
                onChange={(key, value) => updateFormState({ answers: { ...formState.answers, [key]: value } })}
                columns={1}
                disabled={isSubmitting}
              />

              {/* Who else fixed it: asked when a fix is recorded (who fixed it never changes after) */}
              {!correcting && fixers.length > 0 && asks.whoElse && (
                <FormGroup role="group" aria-label={t('resolve.alsoFixedBy')}>
                  <InputLabel as="span">{t('resolve.alsoFixedBy')}</InputLabel>
                  <TagMultiSelect
                    options={fixers}
                    selectedValues={formState.alsoFixedBy}
                    onChange={alsoFixedBy => updateFormState({ alsoFixedBy })}
                    getOptionLabel={person => (person.noSignIn ? t('resolve.fixerNoSignIn', { name: person.name }) : person.name)}
                    getOptionValue={person => person._id}
                    placeholder={t('resolve.alsoFixedByNone')}
                    disabled={isSubmitting}
                  />
                  <SecondaryText>{t('resolve.alsoFixedByHelp')}</SecondaryText>
                </FormGroup>
              )}

              {/* What it belongs to, if not the line itself. Nothing is asked where nothing is set up. */}
              <BelongsToField
                lineId={lineId}
                issueId={correcting?._id || issueId}
                value={formState.belongsTo}
                onChange={belongsTo => updateFormState({ belongsTo })}
                disabled={isSubmitting}
              />

              {/* A temporary fix stays in front of every shift until it is made permanent */}
              {!correcting && asks.temporary && (
                <FormGroup>
                  <CheckboxRow>
                    <CheckboxLabel $selected={formState.isTemporary}>
                      <input
                        type="checkbox"
                        checked={formState.isTemporary}
                        onChange={e => updateFormState({ isTemporary: e.target.checked, ...(e.target.checked && { makesPermanent: false }) })}
                        disabled={isSubmitting}
                      />
                      {t('resolve.temporary')}
                    </CheckboxLabel>
                  </CheckboxRow>
                  {formState.isTemporary && (
                    <>
                      <InputLabel htmlFor="temporaryNeeds">{t('resolve.temporaryNeeds')}</InputLabel>
                      <TextArea
                        id="temporaryNeeds"
                        value={formState.temporaryNeeds}
                        onChange={e => updateFormState({ temporaryNeeds: e.target.value.slice(0, MAX_REASON_LENGTH) })}
                        placeholder={t('resolve.temporaryNeedsPlaceholder')}
                        maxLength={MAX_REASON_LENGTH}
                        rows={2}
                      />
                    </>
                  )}
                  {temporaryFix && !formState.isTemporary && (
                    <>
                      <SecondaryText>
                        {t('resolve.temporaryInPlace', { date: formatDay(temporaryFix.fixedAt), name: temporaryFix.fixedBy.join(', ') })}
                        {temporaryFix.needs ? ` ${t('resolve.temporaryInPlaceNeeds', { needs: temporaryFix.needs })}` : ''}
                      </SecondaryText>
                      <CheckboxRow>
                        <CheckboxLabel $selected={formState.makesPermanent}>
                          <input
                            type="checkbox"
                            checked={formState.makesPermanent}
                            onChange={e => updateFormState({ makesPermanent: e.target.checked })}
                            disabled={isSubmitting}
                          />
                          {t('resolve.makesPermanent')}
                        </CheckboxLabel>
                      </CheckboxRow>
                    </>
                  )}
                </FormGroup>
              )}

              {correcting && (
                <FormGroup>
                  <InputLabel htmlFor="correctionReason">
                    {t('correct.reason')} <RequiredIndicator>*</RequiredIndicator>
                  </InputLabel>
                  <TextArea
                    id="correctionReason"
                    value={formState.reason}
                    onChange={e => updateFormState({ reason: e.target.value.slice(0, MAX_REASON_LENGTH) })}
                    placeholder={t('correct.reasonPlaceholder')}
                    maxLength={MAX_REASON_LENGTH}
                    rows={2}
                    required
                  />
                </FormGroup>
              )}

              {/* File inputs (hidden) */}
              <FileInput
                id="resolution-camera-input"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => handleFileSelect(e.target.files)}
                disabled={isSubmitting || isProcessingImages}
              />
              <FileInput
                id="resolution-file-input"
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => handleFileSelect(e.target.files)}
                disabled={isSubmitting || isProcessingImages}
              />

              {isProcessingImages && (
                <ProcessingStatus>{t('resolve.processingImages')}</ProcessingStatus>
              )}

              {selectedFiles.length > 0 && (
                <FileList>
                  {selectedFiles.map((file, index) => (
                    <FileItem key={`resolution-file-${file.name}-${file.lastModified || index}`}>
                      <FileInfo>
                        <FileName>{file.name}</FileName>
                        <FileSize>{formatFileSize(file.size)}</FileSize>
                      </FileInfo>
                      <FileActionButton
                        $variant="danger"
                        onClick={() => removeSelectedFile(index)}
                        title={t('resolve.removeFile')}
                        disabled={isProcessingImages}
                      >
                        <X size={16} />
                      </FileActionButton>
                    </FileItem>
                  ))}
                </FileList>
              )}

              {needs.photo && asks.photo && !correcting && <SecondaryText>{t('resolve.photoNeeded')}</SecondaryText>}

              {/* Action buttons - matching LineDetailsModal pattern */}
              <ButtonGroup>
                {!demoMode && !correcting && asks.photo && (
                  <ActionButton
                    type="button"
                    onClick={() => {
                      const isMobile = navigator.userAgent.match(/iPhone|iPad|iPod|Android/i);
                      document.getElementById(isMobile ? 'resolution-camera-input' : 'resolution-file-input').click();
                    }}
                    disabled={isSubmitting || isProcessingImages}
                  >
                    <Camera size={14} />
                    <CameraButtonLabel />
                  </ActionButton>
                )}
                <ActionButton $status="in_progress" onClick={onClose}>
                  {t('common:actions.cancel')}
                </ActionButton>
                <ActionButton
                  $status="resolved"
                  onClick={handleSubmit}
                  disabled={isSubmitting || isProcessingImages || optionsState.loading}
                >
                  {correcting
                    ? (isSubmitting ? t('correct.saving') : t('correct.submit'))
                    : (isSubmitting ? t('resolve.resolving') : isProcessingImages ? t('resolve.processing') : t('resolve.submit'))}
                </ActionButton>
              </ButtonGroup>
            </>
          )}
        </ModalFormContent>
      </ResolutionModalContent>
    </Modal.Background>
  );
};

// ==================== PROP TYPES ====================

ResolutionModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  isSubmitting: PropTypes.bool,
  // Why the save was refused ("This issue is already resolved..."), shown here where the person is looking
  submitError: PropTypes.string,
  // A resolved issue whose fix is being corrected: the form starts from its fix and asks why
  correcting: PropTypes.shape({ _id: PropTypes.string.isRequired, resolution: PropTypes.object }),
  // Which issue is being resolved, for "Seen before"
  lineId: PropTypes.string,
  issueId: PropTypes.string
};

export default ResolutionModal;
