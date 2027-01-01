// client/src/components/app/Help/HelpArticleForm.js
// Form for creating/editing help articles
// UPDATED: Added support for Line Guides context and Role-based access

import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { X, Plus, Trash2, Camera } from 'lucide-react';
import { api, ApiError } from '../../../utils/apiClient';
import Modal from '../common/Modal/Modal';
import { 
  Button, 
  Input, 
  Select,
  TextArea,
  // Form components
  ModalFormContent,
  FormGroup,
  RequiredIndicator,
  HelperText,
  InputLabel,
  TwoColumnGrid,
  SimpleCheckbox,
  ModalFormActions,
  // Shared FileUpload components
  FileInput,
  FileList,
  FileItem,
  FileInfo,
  FileName,
  FileSize,
  FileActionButton,
  ProcessingStatus,
  // Badge for tags
  Badge,
  // Error display
  ErrorMessage,
  IconActionButton
} from '../common';
// Use shared image processing utility
import { processSingleFile, formatFileSize } from '../../../utils/imageProcessing';
import { errorMessage } from '../../../i18n/errors';
import { pressable } from '../../../utils/pressable';

// Examples of a slug and a page address (not words)
const SLUG_EXAMPLE = 'profile-page-guide';
const ROUTE_EXAMPLE = '/profile';

// ==================== STYLED COMPONENTS (Form-specific) ====================

/**
 * Extended modal content for larger forms
 * On mobile: full-screen for better usability
 */
const LargeModalContent = styled(Modal.Content)`
  max-width: 800px;
  width: 95vw;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100vw;
    max-width: 100vw;
    max-height: 100vh;
    height: 100vh;
    border-radius: 0;
    margin: 0;
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

/**
 * FormRow - Two-column form layout (extends TwoColumnGrid)
 */
const FormRow = styled(TwoColumnGrid)`
  gap: ${({ theme }) => theme.spacing[3]};
`;

/**
 * FormLabel - Standard form label (extends InputLabel)
 */
const FormLabel = styled(InputLabel)``;

/**
 * StyledTextArea - Resizable textarea
 */
const StyledTextArea = styled(TextArea)`
  min-height: 120px;
  resize: vertical;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    min-height: 100px;
  }
`;

/**
 * SectionDivider - Divider between form sections
 */
const SectionDivider = styled.div`
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  margin: ${({ theme }) => theme.spacing[4]} 0;
  padding-top: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    margin: ${({ theme }) => theme.spacing[3]} 0;
    padding-top: ${({ theme }) => theme.spacing[3]};
  }
`;

const SectionTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0 0 ${({ theme }) => theme.spacing[3]} 0;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    margin-bottom: ${({ theme }) => theme.spacing[2]};
  }
`;

/**
 * SelectionOption - Highlighted option for "All" selections
 * Reusable for both lines and roles
 */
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

/**
 * CompactCheckboxGrid - Grid layout for checkboxes to use space efficiently
 */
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

/**
 * CompactCheckboxLabel - Smaller checkbox label for grid layout
 */
const CompactCheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ $selected, theme }) => $selected ? theme.colors.status.info + '20' : theme.colors.neutral.background.light};
  border: 1px solid ${({ $selected, theme }) => $selected ? theme.colors.status.info : theme.colors.neutral.border.light};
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

/**
 * TagInput - Container for tag badges and input
 */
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


/**
 * StepCard - Container for step form
 */
const StepCard = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[2]};
    margin-bottom: ${({ theme }) => theme.spacing[2]};
  }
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

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  }
`;

const ScreenshotSection = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[2]};
  border-top: 1px dashed ${({ theme }) => theme.colors.neutral.border.light};
`;

// ==================== COMPONENT ====================

function HelpArticleForm({
  article,
  onClose,
  onSuccess,
  categories,
  roles = []
}) {
  const { t } = useTranslation('help');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [tagInput, setTagInput] = useState('');
  // Track processing state per step
  const [processingSteps, setProcessingSteps] = useState({});
  
  const [formData, setFormData] = useState({
    title: '',
    slug: '',
    category: categories[0],
    pageRoute: '',
    overview: '',
    steps: [],
    additionalContent: '',
    tags: [],
    isPublished: false,
    context: 'app_help',
    // Role-based access
    allowedRoles: []
  });

  // Initialize form with article data
  useEffect(() => {
    if (article) {
      setFormData({
        title: article.title || '',
        slug: article.slug || '',
        category: article.category || categories[0],
        pageRoute: article.pageRoute || '',
        overview: article.overview || '',
        steps: article.steps || [],
        additionalContent: article.additionalContent || '',
        tags: article.tags || [],
        isPublished: article.isPublished || false,
        context: 'app_help',
        // Role-based access - extract IDs from populated objects
        allowedRoles: (article.allowedRoles || []).map(r => r._id || r)
      });
    }
  }, [article, categories]);

  // Cleanup preview URLs on unmount
  useEffect(() => {
    return () => {
      formData.steps.forEach(step => {
        if (step.screenshotPreview) {
          URL.revokeObjectURL(step.screenshotPreview);
        }
      });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle form changes
  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    
    // Auto-generate slug from title for new articles
    if (field === 'title' && !article) {
      const slug = value
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .trim();
      setFormData(prev => ({ ...prev, slug }));
    }
  };

  // Handle role selection
  const handleRoleToggle = (roleId) => {
    setFormData(prev => {
      const isSelected = prev.allowedRoles.includes(roleId);
      return {
        ...prev,
        allowedRoles: isSelected
          ? prev.allowedRoles.filter(id => id !== roleId)
          : [...prev.allowedRoles, roleId]
      };
    });
  };

  // Clear all role restrictions
  const handleAllRolesClear = () => {
    setFormData(prev => ({ ...prev, allowedRoles: [] }));
  };

  // Tags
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
    setFormData(prev => ({ ...prev, tags: prev.tags.filter(tag => tag !== tagToRemove) }));
  };

  // Steps
  const addStep = () => {
    setFormData(prev => ({
      ...prev,
      steps: [...prev.steps, { title: '', description: '', screenshot: null, order: prev.steps.length }]
    }));
  };

  const updateStep = (index, field, value) => {
    setFormData(prev => ({
      ...prev,
      steps: prev.steps.map((step, i) => i === index ? { ...step, [field]: value } : step)
    }));
  };

  const removeStep = (index) => {
    // Cleanup preview URL if exists
    const step = formData.steps[index];
    if (step?.screenshotPreview) {
      URL.revokeObjectURL(step.screenshotPreview);
    }
    setFormData(prev => ({ ...prev, steps: prev.steps.filter((_, i) => i !== index) }));
  };

  /**
   * Screenshot upload with compression using shared utility
   */
  const handleScreenshotUpload = async (stepIndex, e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Set processing state for this step
    setProcessingSteps(prev => ({ ...prev, [stepIndex]: true }));

    try {
      // Use shared image processing utility for compression
      const processedFile = await processSingleFile(file);

      if (!article?._id) {
        // New article - store file temporarily with preview
        // Revoke old preview URL if exists
        const oldPreview = formData.steps[stepIndex]?.screenshotPreview;
        if (oldPreview) {
          URL.revokeObjectURL(oldPreview);
        }

        const previewUrl = URL.createObjectURL(processedFile);
        updateStep(stepIndex, 'screenshotFile', processedFile);
        updateStep(stepIndex, 'screenshotPreview', previewUrl);
      } else {
        // Existing article - upload immediately to Cloudinary
        const formDataUpload = new FormData();
        formDataUpload.append('screenshot', processedFile);
        const response = await api.help.admin.uploadScreenshot(article._id, formDataUpload);
        updateStep(stepIndex, 'screenshot', response.data.screenshot);
      }
    } catch (err) {
      console.error('Failed to process/upload screenshot:', err);
      setError(errorMessage(err, 'help:helpArticleForm.failedToProcessScreenshotPlease'));
    } finally {
      setProcessingSteps(prev => ({ ...prev, [stepIndex]: false }));
      // Reset input so same file can be selected again
      e.target.value = '';
    }
  };

  /**
   * Remove screenshot from step
   */
  const removeScreenshot = (stepIndex) => {
    const step = formData.steps[stepIndex];
    
    // Revoke preview URL if exists
    if (step?.screenshotPreview) {
      URL.revokeObjectURL(step.screenshotPreview);
    }

    // Clear screenshot data
    updateStep(stepIndex, 'screenshot', null);
    updateStep(stepIndex, 'screenshotFile', null);
    updateStep(stepIndex, 'screenshotPreview', null);
  };

  // Save
  const handleSave = async () => {
    try {
      setSaving(true);
      setError(null);

      if (!formData.title.trim()) {
        setError(t('helpArticleForm.titleIsRequired'));
        return;
      }
      if (!formData.overview.trim()) {
        setError(t('helpArticleForm.overviewIsRequired'));
        return;
      }

      const dataToSave = {
        ...formData,
        steps: formData.steps
          .filter(step => step.title.trim())
          .map((step, index) => ({
            title: step.title,
            description: step.description,
            screenshot: step.screenshot,
            order: index
          }))
      };

      if (article) {
        await api.help.admin.update(article._id, dataToSave);
      } else {
        await api.help.admin.create(dataToSave);
      }

      onSuccess();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('helpArticleForm.failedToSaveArticle'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal.Background onClick={onClose}>
      <LargeModalContent onClick={e => e.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>{article ? t('helpArticleForm.editArticle') : t('helpArticleForm.newArticle')}</Modal.Title>
          <Modal.CloseButton onClick={onClose}>×</Modal.CloseButton>
        </Modal.Header>

        <ModalFormContent>
          {error && <ErrorMessage>{error}</ErrorMessage>}

          {/* Basic Info */}
          <FormRow>
            <FormGroup>
              <FormLabel>{t('helpArticleForm.title')} <RequiredIndicator>*</RequiredIndicator></FormLabel>
              <Input
                value={formData.title}
                onChange={(e) => handleChange('title', e.target.value)}
                placeholder={t('helpArticleForm.eGProfilePageGuide')}
              />
            </FormGroup>
            
            <FormGroup>
              <FormLabel>{t('helpArticleForm.slug')}</FormLabel>
              <Input
                value={formData.slug}
                onChange={(e) => handleChange('slug', e.target.value)}
                placeholder={SLUG_EXAMPLE}
              />
              <HelperText>{t('helpArticleForm.url', { slug: formData.slug || 'your-slug' })}</HelperText>
            </FormGroup>
          </FormRow>

          <FormRow>
            <FormGroup>
              <FormLabel>{t('helpArticleForm.category')} <RequiredIndicator>*</RequiredIndicator></FormLabel>
              <Select
                value={formData.category}
                onChange={(e) => handleChange('category', e.target.value)}
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>{t(`help:categories.${cat}`, { defaultValue: cat })}</option>
                ))}
              </Select>
            </FormGroup>
            
            <FormGroup>
              <FormLabel>{t('helpArticleForm.pageRoute')}</FormLabel>
              <Input
                value={formData.pageRoute}
                onChange={(e) => handleChange('pageRoute', e.target.value)}
                placeholder={ROUTE_EXAMPLE}
              />
              <HelperText>{t('helpArticleForm.linkThisArticleToA')}</HelperText>
            </FormGroup>
          </FormRow>

          {/* Overview */}
          <FormGroup>
            <FormLabel>{t('helpArticleForm.overview')} <RequiredIndicator>*</RequiredIndicator></FormLabel>
            <StyledTextArea
              value={formData.overview}
              onChange={(e) => handleChange('overview', e.target.value)}
              placeholder={t('helpArticleForm.describeWhatThisPageFeature')}
            />
            <HelperText>{t('helpArticleForm.briefDescriptionOfThePage')}</HelperText>
          </FormGroup>

          {/* Tags */}
          <FormGroup>
            <FormLabel>{t('helpArticleForm.tags')}</FormLabel>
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
                placeholder={t('helpArticleForm.typeAndPressEnter')}
              />
            </TagInputContainer>
            <HelperText>{t('helpArticleForm.pressEnterToAddTags')}</HelperText>
          </FormGroup>

          {/* Role Access Control */}
          <SectionDivider>
            <SectionTitle>{t('helpArticleForm.accessControl')}</SectionTitle>
            <HelperText style={{ marginBottom: '12px' }}>
              {t('helpArticleForm.restrictThisArticleToSpecific')}
            </HelperText>
            
            <SelectionOption
              $selected={formData.allowedRoles.length === 0}
              {...pressable(handleAllRolesClear)}
            >
              <input
                type="checkbox"
                checked={formData.allowedRoles.length === 0}
                onChange={handleAllRolesClear}
                readOnly
              />
              {t('helpArticleForm.visibleToAllRoles')}
            </SelectionOption>
            
            {roles.length > 0 && (
              <CompactCheckboxGrid>
                {roles.map(role => (
                  <CompactCheckboxLabel
                    key={role._id}
                    $selected={formData.allowedRoles.includes(role._id)}
                  >
                    <input
                      type="checkbox"
                      checked={formData.allowedRoles.includes(role._id)}
                      onChange={() => handleRoleToggle(role._id)}
                    />
                    {role.name}
                  </CompactCheckboxLabel>
                ))}
              </CompactCheckboxGrid>
            )}
          </SectionDivider>

          {/* Steps */}
          <SectionDivider>
            <SectionTitle>{t('helpArticleForm.howToSteps')}</SectionTitle>
            <HelperText style={{ marginBottom: '16px' }}>
              {t('helpArticleForm.stepByStepInstructionsWith')}
            </HelperText>
            
            {formData.steps.map((step, index) => {
              const isProcessing = processingSteps[index];
              const hasScreenshot = step.screenshot?.url || step.screenshotPreview;
              const screenshotFile = step.screenshotFile;

              return (
                <StepCard key={index}>
                  <StepHeader>
                    <StepNumber>
                      <StepBadge>{index + 1}</StepBadge>
                      <StepLabel>{t('helpArticleForm.step', { value: index + 1 })}</StepLabel>
                    </StepNumber>
                    <IconActionButton $variant="danger" $size="sm" onClick={() => removeStep(index)} type="button" aria-label={t('common:actions.removeStep', { value: index + 1 })}>
                      <Trash2 size={16} />
                    </IconActionButton>
                  </StepHeader>
                  
                  <FormGroup style={{ marginBottom: '8px' }}>
                    <Input
                      value={step.title}
                      onChange={(e) => updateStep(index, 'title', e.target.value)}
                      placeholder={t('helpArticleForm.stepTitle')}
                    />
                  </FormGroup>
                  
                  <FormGroup style={{ marginBottom: '8px' }}>
                    <StyledTextArea
                      value={step.description}
                      onChange={(e) => updateStep(index, 'description', e.target.value)}
                      placeholder={t('helpArticleForm.stepDescriptionHtmlSupported')}
                      style={{ minHeight: '80px' }}
                    />
                  </FormGroup>

                  {/* Screenshot Section - Uses shared components */}
                  <ScreenshotSection>
                    {/* Hidden file input using shared FileInput */}
                    <FileInput
                      type="file"
                      id={`screenshot-${index}`}
                      accept="image/*"
                      onChange={(e) => handleScreenshotUpload(index, e)}
                      disabled={isProcessing}
                    />
                    
                    {isProcessing && (
                      <ProcessingStatus>
                        {t('helpArticleForm.processingScreenshotPleaseWait')}
                      </ProcessingStatus>
                    )}
                    
                    {hasScreenshot ? (
                      /* Show uploaded file using shared FileList components */
                      <FileList>
                        <FileItem>
                          <FileInfo>
                            <FileName>
                              {screenshotFile?.name || t('helpArticleForm.stepScreenshot', { value: index + 1 })}
                            </FileName>
                            <FileSize>
                              {screenshotFile 
                                ? formatFileSize(screenshotFile.size) 
                                : t('helpArticleForm.uploaded')
                              }
                            </FileSize>
                          </FileInfo>
                          <FileActionButton
                            $variant="danger"
                            onClick={() => removeScreenshot(index)}
                            title={t('helpArticleForm.removeScreenshot')}
                            disabled={isProcessing}
                            type="button"
                          >
                            <X size={16} />
                          </FileActionButton>
                        </FileItem>
                      </FileList>
                    ) : (
                      /* Upload button using shared CompactCameraButton */
                      <Button
                        $variant="secondary"
                        type="button"
                        onClick={() => document.getElementById(`screenshot-${index}`).click()}
                        disabled={isProcessing}
                      >
                        <Camera size={16} />
                        {t('helpArticleForm.addScreenshot')}
                      </Button>
                    )}
                  </ScreenshotSection>
                </StepCard>
              );
            })}
            
            <Button $variant="dashed" $size="sm" onClick={addStep} type="button" style={{ marginTop: '8px' }}>
              <Plus size={14} />
              {t('helpArticleForm.addStep')}
            </Button>
          </SectionDivider>

          {/* Additional Content */}
          <SectionDivider>
            <FormGroup>
              <FormLabel>{t('helpArticleForm.additionalContent')}</FormLabel>
              <StyledTextArea
                value={formData.additionalContent}
                onChange={(e) => handleChange('additionalContent', e.target.value)}
                placeholder={t('helpArticleForm.anyAdditionalInformationTipsOr')}
                style={{ minHeight: '100px' }}
              />
              <HelperText>{t('helpArticleForm.optionalHtmlSupportedForFormatting')}</HelperText>
            </FormGroup>
          </SectionDivider>

          {/* Publish Status */}
          <SimpleCheckbox>
            <input
              type="checkbox"
              checked={formData.isPublished}
              onChange={(e) => handleChange('isPublished', e.target.checked)}
            />
            {t('helpArticleForm.publishThisArticleMakeIt')}
          </SimpleCheckbox>

          {/* Actions */}
          <ModalFormActions>
            <Button $variant="ghost" onClick={onClose} disabled={saving}>
              {t('helpArticleForm.cancel')}
            </Button>
            <Button $variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? t('helpArticleForm.saving') : (article ? t('helpArticleForm.updateArticle') : t('helpArticleForm.createArticle'))}
            </Button>
          </ModalFormActions>
        </ModalFormContent>
      </LargeModalContent>
    </Modal.Background>
  );
}

HelpArticleForm.propTypes = {
  // The article being changed; none for a new one
  article: PropTypes.shape({
    _id: PropTypes.string,
    title: PropTypes.string,
    slug: PropTypes.string,
    category: PropTypes.string,
    pageRoute: PropTypes.string,
    overview: PropTypes.string,
    steps: PropTypes.array,
    additionalContent: PropTypes.string,
    tags: PropTypes.arrayOf(PropTypes.string),
    isPublished: PropTypes.bool,
    // Ids, or the roles themselves
    allowedRoles: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.shape({ _id: PropTypes.string })]))
  }),
  onClose: PropTypes.func.isRequired,
  onSuccess: PropTypes.func.isRequired,
  categories: PropTypes.arrayOf(PropTypes.string).isRequired,
  roles: PropTypes.arrayOf(PropTypes.shape({ _id: PropTypes.string, name: PropTypes.string }))
};

export default HelpArticleForm;
