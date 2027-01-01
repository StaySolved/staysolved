// client/src/components/app/DiagnosticTrees/components/TreeForm.js
// Modal for creating/editing a diagnostic tree's metadata

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { useNotifications } from '../../../../hooks/useNotifications';
import { unwrapResponse } from '../../../../utils/unwrapResponse';
import { generateKey } from '../../../../utils/generateKey';
import { usePlantTerms } from '../../../../hooks';
import {
  ModalBackground,
  ModalContent,
  ModalHeader,
  ModalTitle,
  CloseButton,
  Button,
  Input,
  TextArea,
  FormGroup,
  InputLabel,
  HelperText,
  ModalFormActions,
  FormSection,
  FormSectionHeader,
  FormRow,
  LoadingSpinner,
  IconActionButton
} from '../../common';
import { errorMessage } from '../../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================
const WideModalContent = styled(ModalContent)`
  max-width: 640px;
  width: 95%;
`;

const FormBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  overflow-y: auto;
  max-height: 70vh;
`;

const TagInputContainer = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => theme.spacing[2]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  min-height: 38px;
  cursor: text;
  background: ${({ theme }) => theme.colors.neutral.background.light};

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const TagItem = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: ${({ theme }) => theme.colors.primary.main + '15'};
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
`;

const TagInput = styled.input`
  flex: 1;
  min-width: 100px;
  border: none;
  outline: none;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  background: transparent;
  color: ${({ theme }) => theme.colors.neutral.text.primary};

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.tertiary};
  }
`;

const LineCheckboxList = styled.div`
  max-height: 200px;
  overflow-y: auto;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[2]};
`;

const LineCheckboxItem = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[2]};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  border-radius: ${({ theme }) => theme.borderRadius.base};

  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.hover};
  }

  input {
    cursor: pointer;
  }
`;

// ==================== COMPONENT ====================
function TreeForm({ tree, onSuccess, onClose }) {
  const { t } = useTranslation('docs');
  const terms = usePlantTerms();
  const theme = useTheme();
  const { showNotification } = useNotifications();
  const isEditing = !!tree;

  // Form state
  const [name, setName] = useState(tree?.name || '');
  const [key, setKey] = useState(tree?.key || '');
  const [description, setDescription] = useState(tree?.description || '');
  const [keywords, setKeywords] = useState(tree?.triggerKeywords || []);
  const [keywordInput, setKeywordInput] = useState('');
  const [linkedLineIds, setLinkedLineIds] = useState(
    tree?.linkedLines?.map(m => m._id || m) || []
  );
  const [autoKey] = useState(!isEditing);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});

  // Line list for selection
  const [lines, setLines] = useState([]);

  useEffect(() => {
    const fetchLines = async () => {
      try {
        const response = await api.lines.getAll({ fields: 'basic' });
        const data = unwrapResponse(response);
        setLines(data.lines || data || []);
      } catch (error) {
        console.error('Failed to fetch machines:', error);
      }
    };
    fetchLines();
  }, []);

  // Auto-generate key from name
  useEffect(() => {
    if (autoKey && !isEditing) {
      setKey(generateKey(name));
    }
  }, [name, autoKey, isEditing]);

  // ==================== KEYWORD HANDLERS ====================
  const addKeyword = useCallback((value) => {
    const trimmed = value.trim().toLowerCase();
    if (trimmed && !keywords.includes(trimmed)) {
      setKeywords(prev => [...prev, trimmed]);
    }
  }, [keywords]);

  const handleKeywordKeyDown = useCallback((e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addKeyword(keywordInput);
      setKeywordInput('');
    } else if (e.key === 'Backspace' && !keywordInput && keywords.length > 0) {
      setKeywords(prev => prev.slice(0, -1));
    }
  }, [keywordInput, keywords, addKeyword]);

  const handleKeywordBlur = useCallback(() => {
    if (keywordInput.trim()) {
      addKeyword(keywordInput);
      setKeywordInput('');
    }
  }, [keywordInput, addKeyword]);

  const removeKeyword = useCallback((index) => {
    setKeywords(prev => prev.filter((_, i) => i !== index));
  }, []);

  // ==================== LINE SELECTION ====================
  const handleLineToggle = useCallback((lineId) => {
    setLinkedLineIds(prev => {
      if (prev.includes(lineId)) {
        return prev.filter(id => id !== lineId);
      }
      return [...prev, lineId];
    });
  }, []);

  // ==================== SUBMIT ====================
  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validate
    const newErrors = {};
    if (!name.trim()) newErrors.name = t('treeForm.nameIsRequired');
    if (!key.trim()) newErrors.key = t('treeForm.keyIsRequired');
    else if (!/^[a-z0-9_]+$/.test(key)) newErrors.key = t('treeForm.keyCanOnlyContainLowercase');

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    try {
      setSaving(true);
      setErrors({});

      const payload = {
        name: name.trim(),
        key: key.trim(),
        description: description.trim(),
        triggerKeywords: keywords,
        linkedLines: linkedLineIds
      };

      if (isEditing) {
        await api.diagnosticTrees.update(tree._id, payload);
        showNotification({ type: 'success', message: t('treeForm.treeUpdated') });
      } else {
        await api.diagnosticTrees.create(payload);
        showNotification({ type: 'success', message: t('treeForm.treeCreated') });
      }

      onSuccess();
    } catch (error) {
      console.error('Save failed:', error);
      const message = errorMessage(error, 'docs:treeForm.failedToSaveTree');
      showNotification({ type: 'error', message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackground onClick={onClose}>
      <WideModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>{isEditing ? t('treeForm.editTree') : t('treeForm.createDiagnosticTree')}</ModalTitle>
          <CloseButton onClick={onClose}><X size={18} /></CloseButton>
        </ModalHeader>

        <form onSubmit={handleSubmit}>
          <FormBody>
            <FormSection>
              <FormSectionHeader>{t('treeForm.basicInformation')}</FormSectionHeader>
              <FormRow columns={2}>
                <FormGroup>
                  <InputLabel>{t('treeForm.name')}</InputLabel>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('treeForm.eGFilmBreakTroubleshooting')}
                  />
                  {errors.name && <HelperText $variant="error">{errors.name}</HelperText>}
                </FormGroup>
              </FormRow>
              <FormGroup>
                <InputLabel>{t('treeForm.description')}</InputLabel>
                <TextArea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('treeForm.whatDoesThisTreeHelp')}
                  rows={2}
                />
              </FormGroup>
            </FormSection>

            <FormSection>
              <FormSectionHeader>{t('treeForm.triggerKeywords')}</FormSectionHeader>
              <HelperText>
               {t('treeForm.whenUsersAskMerlinAbout')}
              </HelperText>
              <FormGroup>
                <TagInputContainer onClick={() => document.getElementById('keyword-input')?.focus()}>
                  {keywords.map((kw, i) => (
                    <TagItem key={i}>
                      {kw}
                      <IconActionButton $variant="danger" $size="sm" type="button" onClick={() => removeKeyword(i)} aria-label={t('common:actions.removeNamed', { name: kw })}>
                        <X size={10} />
                      </IconActionButton>
                    </TagItem>
                  ))}
                  <TagInput
                    id="keyword-input"
                    value={keywordInput}
                    onChange={(e) => setKeywordInput(e.target.value)}
                    onKeyDown={handleKeywordKeyDown}
                    onBlur={handleKeywordBlur}
                    placeholder={keywords.length === 0 ? t('treeForm.typeAndPressEnter') : ''}
                  />
                </TagInputContainer>
              </FormGroup>
            </FormSection>

            <FormSection>
              <FormSectionHeader>{t('treeForm.linked', { lines: terms.lines })}</FormSectionHeader>
              <HelperText>
               {t('treeForm.selectThisTreeAppliesTo', { lines: terms.lower.lines })}
              </HelperText>
              <FormGroup>
                <LineCheckboxList>
                  {lines.length === 0 ? (
                    <div style={{ padding: '8px', color: theme.colors.neutral.text.hint, fontSize: '13px' }}>{t('treeForm.loading', { lines: terms.lower.lines })}</div>
                  ) : (
                    lines.map(line => (
                      <LineCheckboxItem key={line._id}>
                        <input
                          type="checkbox"
                          checked={linkedLineIds.includes(line._id)}
                          onChange={() => handleLineToggle(line._id)}
                        />
                        {line.name || line.lineNumber}
                      </LineCheckboxItem>
                    ))
                  )}
                </LineCheckboxList>
              </FormGroup>
            </FormSection>
          </FormBody>

          <ModalFormActions>
            <Button type="button" $variant="secondary" onClick={onClose}>{t('treeForm.cancel')}</Button>
            <Button type="submit" $variant="primary" disabled={saving}>
              {saving ? <LoadingSpinner /> : (isEditing ? t('treeForm.update') : t('treeForm.create'))}
            </Button>
          </ModalFormActions>
        </form>
      </WideModalContent>
    </ModalBackground>
  );
}

TreeForm.propTypes = {
  tree: PropTypes.object,
  onSuccess: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default TreeForm;
