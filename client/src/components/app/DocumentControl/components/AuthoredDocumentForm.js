// client/src/components/app/DocumentControl/components/AuthoredDocumentForm.js
// Modal form for creating/editing authored (rich-text) documents in Document Control.

import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { X, Plus, Trash2 } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { unwrapResponse } from '../../../../utils/unwrapResponse';
import { useNotifications } from '../../../../hooks/useNotifications';
import { usePlantTerms } from '../../../../hooks';
import {
  ModalBackground,
  ModalContent,
  ModalHeader,
  ModalTitle,
  CloseButton,
  Button,
  Input,
  Select,
  TextArea,
  FormGroup,
  ModalFormActions,
  RequiredIndicator,
  HelperText,
  SimpleCheckbox,
  Badge,
  ErrorMessage,
  IconActionButton
} from '../../common';
import { DOCUMENT_CATEGORIES } from '../../../../utils/assetConstants';
import { errorMessage } from '../../../../i18n/errors';
import { pressable } from '../../../../utils/pressable';

// ==================== STYLED COMPONENTS ====================

const StyledModalContent = styled(ModalContent)`
  max-width: 700px;
  width: 95vw;
`;

const FormBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
  max-height: 65vh;
  overflow-y: auto;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const Label = styled.label`
  display: block;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const StyledTextArea = styled(TextArea)`
  min-height: 120px;
  resize: vertical;
`;

const SectionDivider = styled.div`
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  margin: ${({ theme }) => theme.spacing[2]} 0 0 0;
  padding-top: ${({ theme }) => theme.spacing[4]};
`;

const SectionTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;
`;

// -- Steps editor --

const StepCard = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
`;

const StepHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const StepNumber = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const StepBadge = styled.span`
  width: 24px;
  height: 24px;
  background: ${({ theme }) => theme.colors.primary.main};
  color: white;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  flex-shrink: 0;
`;

const StepLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const ScreenshotUrlInput = styled(Input)`
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

// -- Tags --

const TagInputContainer = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => theme.spacing[2]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  min-height: 42px;

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const TagInputField = styled.input`
  border: none;
  outline: none;
  flex: 1;
  min-width: 100px;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

// -- Line selection --

const SelectionOption = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  background: ${({ $selected, theme }) =>
    $selected ? theme.colors.primary.main + '15' : theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  cursor: pointer;
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};

  &:hover {
    background: ${({ theme }) => theme.colors.primary.main}15;
  }
`;

const CompactCheckboxGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  max-height: 200px;
  overflow-y: auto;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: 1fr;
  }
`;

const CompactCheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ $selected, theme }) =>
    $selected ? theme.colors.status.info + '20' : theme.colors.neutral.background.light};
  border: 1px solid ${({ $selected, theme }) =>
    $selected ? theme.colors.status.info : theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  transition: all 0.15s ease;

  &:hover {
    border-color: ${({ theme }) => theme.colors.status.info};
  }

  input {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }
`;

const StepFields = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

// ==================== COMPONENT ====================

function AuthoredDocumentForm({ isOpen, onClose, document: existingDoc, onSuccess }) {
  const { t } = useTranslation('docs');
  const terms = usePlantTerms();
  const { showNotification } = useNotifications();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [tagInput, setTagInput] = useState('');
  const [lines, setLines] = useState([]);

  const [formData, setFormData] = useState({
    title: '',
    category: DOCUMENT_CATEGORIES[0]?.value || 'manual',
    overview: '',
    steps: [],
    tags: [],
    lineIds: [],
    reviewDate: '',
    isPublished: false
  });

  // Initialize form with existing document data when editing
  useEffect(() => {
    if (existingDoc) {
      setFormData({
        title: existingDoc.title || '',
        category: existingDoc.category || DOCUMENT_CATEGORIES[0]?.value || 'manual',
        overview: existingDoc.overview || '',
        steps: (existingDoc.steps || []).map((s, i) => ({
          title: s.title || '',
          description: s.description || '',
          screenshotUrl: s.screenshot?.url || s.screenshotUrl || '',
          order: s.order ?? i
        })),
        tags: existingDoc.tags || [],
        lineIds: (existingDoc.lineIds || []).map(m => m._id || m),
        reviewDate: existingDoc.reviewDate
          ? existingDoc.reviewDate.slice(0, 10)
          : '',
        isPublished: existingDoc.isPublished || false
      });
    }
  }, [existingDoc]);

  // Fetch lines on mount
  useEffect(() => {
    const fetchLines = async () => {
      try {
        const response = await api.lines.getAll({ fields: 'basic' });
        const data = unwrapResponse(response);
        setLines(Array.isArray(data) ? data : data.lines || []);
      } catch (err) {
        console.error('Failed to fetch machines:', err);
      }
    };
    fetchLines();
  }, []);

  // ---- Handlers ----

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  // -- Tags --

  const handleTagKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const tag = tagInput.trim().toLowerCase();
      if (tag && !formData.tags.includes(tag)) {
        setFormData(prev => ({ ...prev, tags: [...prev.tags, tag] }));
      }
      setTagInput('');
    }
  };

  const removeTag = (tagToRemove) => {
    setFormData(prev => ({
      ...prev,
      tags: prev.tags.filter(t => t !== tagToRemove)
    }));
  };

  // -- Steps --

  const addStep = () => {
    setFormData(prev => ({
      ...prev,
      steps: [
        ...prev.steps,
        { title: '', description: '', screenshotUrl: '', order: prev.steps.length }
      ]
    }));
  };

  const updateStep = (index, field, value) => {
    setFormData(prev => ({
      ...prev,
      steps: prev.steps.map((step, i) =>
        i === index ? { ...step, [field]: value } : step
      )
    }));
  };

  const removeStep = (index) => {
    setFormData(prev => ({
      ...prev,
      steps: prev.steps.filter((_, i) => i !== index)
    }));
  };

  // -- Lines --

  const handleLineToggle = (lineId) => {
    setFormData(prev => {
      const isSelected = prev.lineIds.includes(lineId);
      return {
        ...prev,
        lineIds: isSelected
          ? prev.lineIds.filter(id => id !== lineId)
          : [...prev.lineIds, lineId]
      };
    });
  };

  const handleAllLinesToggle = () => {
    setFormData(prev => ({
      ...prev,
      lineIds: prev.lineIds.length === 0 ? lines.map(m => m._id) : []
    }));
  };

  const isAllLinesSelected = formData.lineIds.length === 0;

  // -- Save --

  const handleSave = async () => {
    try {
      setSaving(true);
      setError(null);

      if (!formData.title.trim()) {
        setError(t('authoredDocumentForm.titleIsRequired'));
        setSaving(false);
        return;
      }

      const dataToSave = {
        title: formData.title.trim(),
        category: formData.category,
        overview: formData.overview,
        steps: formData.steps
          .filter(step => step.title.trim())
          .map((step, index) => ({
            title: step.title,
            description: step.description,
            screenshotUrl: step.screenshotUrl || undefined,
            order: index
          })),
        tags: formData.tags,
        lineIds: formData.lineIds,
        reviewDate: formData.reviewDate || undefined,
        isPublished: formData.isPublished
      };

      if (existingDoc) {
        const response = await api.documents.updateAuthored(existingDoc._id, dataToSave);
        unwrapResponse(response);
        showNotification({ type: 'success', message: t('authoredDocumentForm.documentUpdatedSuccessfully') });
      } else {
        const response = await api.documents.createAuthored(dataToSave);
        unwrapResponse(response);
        showNotification({ type: 'success', message: t('authoredDocumentForm.documentCreatedSuccessfully') });
      }

      onSuccess?.();
      onClose();
    } catch (err) {
      const msg = errorMessage(err, 'docs:authoredDocumentForm.failedToSaveDocument');
      setError(msg);
      showNotification({ type: 'error', message: msg });
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalBackground onClick={onClose}>
      <StyledModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>
            {existingDoc ? t('authoredDocumentForm.editDocument') : t('authoredDocumentForm.newAuthoredDocument')}
          </ModalTitle>
          <CloseButton onClick={onClose}><X size={18} /></CloseButton>
        </ModalHeader>

        <FormBody>
          {error && <ErrorMessage>{error}</ErrorMessage>}

          {/* Title */}
          <FormGroup>
            <Label>{t('authoredDocumentForm.title')} <RequiredIndicator>*</RequiredIndicator></Label>
            <Input
              value={formData.title}
              onChange={(e) => handleChange('title', e.target.value)}
              placeholder={t('authoredDocumentForm.documentTitle')}
              maxLength={200}
            />
          </FormGroup>

          {/* Category */}
          <FormGroup>
            <Label>{t('authoredDocumentForm.category')}</Label>
            <Select
              value={formData.category}
              onChange={(e) => handleChange('category', e.target.value)}
            >
              {DOCUMENT_CATEGORIES.map(c => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </Select>
          </FormGroup>

          {/* Overview */}
          <FormGroup>
            <Label>{t('authoredDocumentForm.overview')}</Label>
            <StyledTextArea
              value={formData.overview}
              onChange={(e) => handleChange('overview', e.target.value)}
              placeholder={t('authoredDocumentForm.documentOverviewOrSummaryHtml')}
            />
            <HelperText>{t('authoredDocumentForm.briefDescriptionOfTheDocument')}</HelperText>
          </FormGroup>

          {/* Steps Editor */}
          <SectionDivider>
            <SectionTitle>{t('authoredDocumentForm.steps')}</SectionTitle>
            <HelperText style={{ marginBottom: '12px' }}>
             {t('authoredDocumentForm.stepByStepInstructionsEach')}
            </HelperText>

            {formData.steps.map((step, index) => (
              <StepCard key={index}>
                <StepHeader>
                  <StepNumber>
                    <StepBadge>{index + 1}</StepBadge>
                    <StepLabel>{t('authoredDocumentForm.step', { value: index + 1 })}</StepLabel>
                  </StepNumber>
                  <IconActionButton $variant="danger" $size="sm" onClick={() => removeStep(index)} type="button" aria-label={t('common:actions.removeStep', { value: index + 1 })}>
                    <Trash2 size={16} />
                  </IconActionButton>
                </StepHeader>

                <StepFields>
                  <Input
                    value={step.title}
                    onChange={(e) => updateStep(index, 'title', e.target.value)}
                    placeholder={t('authoredDocumentForm.stepTitle')}
                  />
                  <TextArea
                    value={step.description}
                    onChange={(e) => updateStep(index, 'description', e.target.value)}
                    placeholder={t('authoredDocumentForm.stepDescriptionHtmlSupported')}
                    rows={3}
                  />
                  <ScreenshotUrlInput
                    value={step.screenshotUrl}
                    onChange={(e) => updateStep(index, 'screenshotUrl', e.target.value)}
                    placeholder={t('authoredDocumentForm.screenshotUrlOptional')}
                  />
                </StepFields>
              </StepCard>
            ))}

            <Button $variant="dashed" $size="sm" onClick={addStep} type="button" style={{ marginTop: '8px' }}>
              <Plus size={14} />
             {t('authoredDocumentForm.addStep')}
            </Button>
          </SectionDivider>

          {/* Tags */}
          <SectionDivider>
            <SectionTitle>{t('authoredDocumentForm.tags')}</SectionTitle>
            <TagInputContainer>
              {formData.tags.map((tag, index) => (
                <Badge key={index} $variant="info">
                  {tag}
                  <IconActionButton $variant="danger" $size="sm" onClick={() => removeTag(tag)} type="button" aria-label={t('common:actions.removeNamed', { name: tag })}>
                    <X size={12} />
                  </IconActionButton>
                </Badge>
              ))}
              <TagInputField
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleTagKeyDown}
                placeholder={t('authoredDocumentForm.typeAndPressEnterTo')}
              />
            </TagInputContainer>
            <HelperText>{t('authoredDocumentForm.pressEnterToAddTags')}</HelperText>
          </SectionDivider>

          {/* Line Selection */}
          <SectionDivider>
            <SectionTitle>{t('authoredDocumentForm.applicable', { lines: terms.lines })}</SectionTitle>
            <HelperText style={{ marginBottom: '8px' }}>
             {t('authoredDocumentForm.leaveSetToAllTo', { lines: terms.lines, lines2: terms.lower.lines })}
            </HelperText>

            <SelectionOption
              $selected={isAllLinesSelected}
              {...pressable(handleAllLinesToggle)}
            >
              <input
                type="checkbox"
                checked={isAllLinesSelected}
                onChange={handleAllLinesToggle}
              />
             {t('authoredDocumentForm.applyToAll', { lines: terms.lines })}
            </SelectionOption>

            {!isAllLinesSelected && lines.length > 0 && (
              <CompactCheckboxGrid>
                {lines.map(line => (
                  <CompactCheckboxLabel
                    key={line._id}
                    $selected={formData.lineIds.includes(line._id)}
                  >
                    <input
                      type="checkbox"
                      checked={formData.lineIds.includes(line._id)}
                      onChange={() => handleLineToggle(line._id)}
                    />
                    {line.name}
                  </CompactCheckboxLabel>
                ))}
              </CompactCheckboxGrid>
            )}
          </SectionDivider>

          {/* Review Date */}
          <SectionDivider>
            <FormGroup>
              <Label>{t('authoredDocumentForm.reviewDateOptional')}</Label>
              <Input
                type="date"
                value={formData.reviewDate}
                onChange={(e) => handleChange('reviewDate', e.target.value)}
              />
              <HelperText>{t('authoredDocumentForm.setAFutureDateFor')}</HelperText>
            </FormGroup>
          </SectionDivider>

          {/* Published Toggle */}
          <SimpleCheckbox>
            <input
              type="checkbox"
              checked={formData.isPublished}
              onChange={(e) => handleChange('isPublished', e.target.checked)}
            />
           {t('authoredDocumentForm.publishThisDocumentMakeIt')}
          </SimpleCheckbox>
        </FormBody>

        <ModalFormActions>
          <Button type="button" $variant="outline" onClick={onClose} disabled={saving}>
           {t('authoredDocumentForm.cancel')}
          </Button>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving
              ? t('authoredDocumentForm.saving')
              : existingDoc ? t('authoredDocumentForm.updateDocument') : t('authoredDocumentForm.createDocument')}
          </Button>
        </ModalFormActions>
      </StyledModalContent>
    </ModalBackground>
  );
}

AuthoredDocumentForm.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  document: PropTypes.shape({
    _id: PropTypes.string,
    title: PropTypes.string,
    category: PropTypes.string,
    overview: PropTypes.string,
    steps: PropTypes.array,
    tags: PropTypes.arrayOf(PropTypes.string),
    lineIds: PropTypes.array,
    reviewDate: PropTypes.string,
    isPublished: PropTypes.bool
  }),
  onSuccess: PropTypes.func
};

export default AuthoredDocumentForm;
