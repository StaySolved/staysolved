// client/src/components/app/TrainingManagement/TrainingBuilder.js
// Create and edit training content with quiz builder

import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  Trash2,
  ChevronUp,
  ChevronDown
} from 'lucide-react';
import { api } from '../../../utils/apiClient';
import {
  PageContainer,
  Content,
  PageTitle,
  ErrorMessage,
  SuccessMessage,
  DashboardContainer,
  Button,
  Input,
  Select,
  TextArea,
  LoadingContainer,
  PageHeaderActions,
  Badge,
  Card,
  CardHeader,
  CardContent,
  CardTitle,
  IconButton,
  IconActionButton,
  FormGroup,
  FormRow,
  RequiredIndicator,
  HelperText,
  InputLabel,
  InfoBox,
  SelectionGrid,
  SelectionCard,
  SimpleCheckbox,
  MetaText,
  Switch
} from '../common';
// Import shared Training helpers
import {
  TRAINING_TYPES,
  CATEGORIES,
  getTypeLabel
} from './trainingHelpers';
import { errorMessage } from '../../../i18n/errors';

// The start of a web address, as a hint (not words)
const URL_HINT = 'https://...';

// ==================== STYLED COMPONENTS ====================
// Only truly unique TrainingBuilder-specific layouts

// The name of a document already chosen for a section, with its remove button
const ChosenFile = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
`;

const FormLayout = styled.div`
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: ${({ theme }) => theme.spacing[6]};

  @media (max-width: ${({ theme }) => theme.breakpoints.lg}) {
    grid-template-columns: 1fr;
  }
`;

const MainColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
`;

const Sidebar = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
`;

// Form container for consistent spacing between form groups
const FormContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
`;

// Toggle switch - unique UI element not in common
const ToggleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]} 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  &:last-child {
    border-bottom: none;
  }
`;

const ToggleInfo = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const ToggleName = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const ToggleDescription = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// Question builder - unique complex UI
const QuestionCard = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  overflow: hidden;

  &:last-child {
    margin-bottom: 0;
  }
`;

const QuestionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const QuestionBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
  padding: ${({ theme }) => theme.spacing[4]};
`;

const OptionRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};

  &:last-child {
    margin-bottom: 0;
  }
`;

const OptionInput = styled(Input)`
  flex: 1;
`;


// Section card - unique numbered section UI
const SectionCard = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  overflow: hidden;
  background: ${({ theme }) => theme.colors.neutral.background.light};
`;

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const SectionBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
  padding: ${({ theme }) => theme.spacing[4]};
`;

// Summary list for sidebar
const SummaryList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const SummaryItem = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const SummaryLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  flex-shrink: 0;
`;

const SummaryValue = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  text-align: right;
`;

const SummarySubtext = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

// ==================== CONSTANTS ====================

const DEFAULT_QUESTION = {
  questionText: '',
  questionType: 'multiple_choice',
  options: [
    { text: '', isCorrect: false },
    { text: '', isCorrect: false },
    { text: '', isCorrect: false },
    { text: '', isCorrect: false }
  ],
  explanation: '',
  points: 1
};

const DEFAULT_SECTION = {
  title: '',
  type: 'video',
  content: {
    videoUrl: '',
    externalLink: '',
    richContent: ''
  },
  order: 0
};

// ==================== MAIN COMPONENT ====================

function TrainingBuilder({ trainingId, user }) {
  const { t } = useTranslation('training');
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'operations',
    estimatedDuration: 15,
    sections: [],
    type: 'video',
    content: {
      videoUrl: '',
      externalLink: '',
      richContent: ''
    },
    quiz: {
      enabled: false,
      passingScore: 80,
      maxAttempts: 3,
      timeLimit: 0,
      shuffleQuestions: false,
      showCorrectAnswers: true
    },
    questions: []
  });

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (trainingId) {
      setIsEditing(true);
      fetchTraining();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainingId]);

  const fetchTraining = async () => {
    setIsLoading(true);
    try {
      const response = await api.training.getById(trainingId, true);
      const training = response.data?.training || response.training;

      let sections = training.sections || [];

      if (sections.length === 0 && training.type && training.content) {
        const hasLegacyContent = training.content.videoUrl ||
                                  training.content.document?.url ||
                                  training.content.externalLink ||
                                  training.content.richContent;
        if (hasLegacyContent) {
          sections = [{
            title: '',
            type: training.type,
            content: training.content,
            order: 0
          }];
        }
      }

      setFormData({
        title: training.title || '',
        description: training.description || '',
        category: training.category || 'operations',
        estimatedDuration: training.estimatedDuration || 15,
        sections: sections,
        type: training.type || 'video',
        content: training.content || {},
        quiz: training.quiz || {
          enabled: false,
          passingScore: 80,
          maxAttempts: 3,
          timeLimit: 0,
          shuffleQuestions: false,
          showCorrectAnswers: true
        },
        questions: training.questions || [],
        isPublished: training.isPublished
      });
    } catch (err) {
      console.error('Error fetching training:', err);
      setError(errorMessage(err, 'training:trainingBuilder.failedToLoadTraining'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleInputChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    setError(null);
    setSuccess(null);
  };

  const addSection = () => {
    setFormData(prev => ({
      ...prev,
      sections: [...prev.sections, { ...DEFAULT_SECTION, order: prev.sections.length }]
    }));
  };

  const removeSection = (index) => {
    setFormData(prev => ({
      ...prev,
      sections: prev.sections.filter((_, i) => i !== index).map((s, i) => ({ ...s, order: i }))
    }));
  };

  const updateSection = (index, field, value) => {
    setFormData(prev => ({
      ...prev,
      sections: prev.sections.map((s, i) => i === index ? { ...s, [field]: value } : s)
    }));
  };

  const updateSectionContent = (index, field, value) => {
    setFormData(prev => ({
      ...prev,
      sections: prev.sections.map((s, i) =>
        i === index ? { ...s, content: { ...s.content, [field]: value } } : s
      )
    }));
  };

  const moveSectionUp = (index) => {
    if (index === 0) return;
    setFormData(prev => {
      const newSections = [...prev.sections];
      [newSections[index - 1], newSections[index]] = [newSections[index], newSections[index - 1]];
      return { ...prev, sections: newSections.map((s, i) => ({ ...s, order: i })) };
    });
  };

  const moveSectionDown = (index) => {
    if (index === formData.sections.length - 1) return;
    setFormData(prev => {
      const newSections = [...prev.sections];
      [newSections[index], newSections[index + 1]] = [newSections[index + 1], newSections[index]];
      return { ...prev, sections: newSections.map((s, i) => ({ ...s, order: i })) };
    });
  };

  const handleQuizChange = (field, value) => {
    setFormData(prev => ({ ...prev, quiz: { ...prev.quiz, [field]: value } }));
  };

  const addQuestion = () => {
    setFormData(prev => ({ ...prev, questions: [...prev.questions, { ...DEFAULT_QUESTION }] }));
  };

  const removeQuestion = (index) => {
    setFormData(prev => ({ ...prev, questions: prev.questions.filter((_, i) => i !== index) }));
  };

  const updateQuestion = (index, field, value) => {
    setFormData(prev => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== index) return q;
        // When switching to true_false, set fixed options
        if (field === 'questionType' && value === 'true_false') {
          return {
            ...q,
            questionType: value,
            options: [
              { text: t('trainingBuilder.true'), isCorrect: false },
              { text: t('trainingBuilder.false'), isCorrect: false }
            ]
          };
        }
        // When switching to explanation or practical, clear options (not needed)
        if (field === 'questionType' && (value === 'explanation' || value === 'practical')) {
          return {
            ...q,
            questionType: value,
            options: []
          };
        }
        // When switching back to multiple_choice from any non-MC type, reset to default options
        if (field === 'questionType' && value === 'multiple_choice' && q.questionType !== 'multiple_choice') {
          return {
            ...q,
            questionType: value,
            options: [
              { text: '', isCorrect: false },
              { text: '', isCorrect: false }
            ]
          };
        }
        return { ...q, [field]: value };
      })
    }));
  };

  const updateOption = (questionIndex, optionIndex, field, value) => {
    setFormData(prev => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== questionIndex) return q;
        return {
          ...q,
          options: q.options.map((opt, j) => j === optionIndex ? { ...opt, [field]: value } : opt)
        };
      })
    }));
  };

  const addOption = (questionIndex) => {
    setFormData(prev => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== questionIndex) return q;
        return { ...q, options: [...q.options, { text: '', isCorrect: false }] };
      })
    }));
  };

  const removeOption = (questionIndex, optionIndex) => {
    setFormData(prev => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== questionIndex) return q;
        return { ...q, options: q.options.filter((_, j) => j !== optionIndex) };
      })
    }));
  };

  const validateForm = () => {
    if (!formData.title.trim()) {
      setError(t('trainingBuilder.trainingTitleIsRequired'));
      return false;
    }
    if (!formData.description.trim()) {
      setError(t('trainingBuilder.trainingDescriptionIsRequired'));
      return false;
    }

    if (formData.sections.length === 0) {
      setError(t('trainingBuilder.atLeastOneContentSection'));
      return false;
    }

    for (let i = 0; i < formData.sections.length; i++) {
      const section = formData.sections[i];
      const sectionNum = i + 1;

      if (section.type === 'video' && !section.content?.videoUrl?.trim()) {
        setError(t('trainingBuilder.sectionVideoUrlIsRequired', { sectionNum }));
        return false;
      }
      if (section.type === 'link' && !section.content?.externalLink?.trim()) {
        setError(t('trainingBuilder.sectionExternalLinkIsRequired', { sectionNum }));
        return false;
      }
      if (section.type === 'in-app' && !section.content?.richContent?.trim()) {
        setError(t('trainingBuilder.sectionContentIsRequiredFor', { sectionNum }));
        return false;
      }
    }

    if (formData.quiz.enabled && formData.questions.length === 0) {
      setError(t('trainingBuilder.atLeastOneQuestionIs'));
      return false;
    }
    if (formData.quiz.enabled) {
      for (let i = 0; i < formData.questions.length; i++) {
        const q = formData.questions[i];
        if (!q.questionText.trim()) {
          setError(t('trainingBuilder.questionTextIsRequired', { value: i + 1 }));
          return false;
        }
        // Skip option validation for explanation and practical types (they have no options)
        if (q.questionType !== 'explanation' && q.questionType !== 'practical') {
          const hasCorrectAnswer = q.options.some(opt => opt.isCorrect);
          if (!hasCorrectAnswer) {
            setError(t('trainingBuilder.questionMustHaveAtLeast', { value: i + 1 }));
            return false;
          }
          const hasEmptyOptions = q.options.some(opt => !opt.text.trim());
          if (hasEmptyOptions) {
            setError(t('trainingBuilder.questionHasEmptyOptions', { value: i + 1 }));
            return false;
          }
        }
      }
    }
    return true;
  };

  const handleSave = async () => {
    if (!validateForm()) return;

    setIsSaving(true);
    setError(null);

    try {
      const trainingData = new FormData();

      // Append document files for upload
      formData.sections.forEach((section) => {
        if (section.content?.pendingFile) {
          trainingData.append('document', section.content.pendingFile);
        }
      });

      // Append thumbnail if it's a new file
      if (formData.thumbnail && formData.thumbnail instanceof File) {
        trainingData.append('thumbnail', formData.thumbnail);
      }

      // Strip pendingFile references before serializing (not needed by server)
      const cleanFormData = {
        ...formData,
        // What the lists and reports call this training: the kind of its first section
        type: formData.sections[0]?.type || formData.type,
        sections: formData.sections.map(s => ({
          ...s,
          content: s.content ? { ...s.content, pendingFile: undefined } : s.content
        })),
        thumbnail: typeof formData.thumbnail === 'string' ? formData.thumbnail : undefined
      };
      trainingData.append('trainingData', JSON.stringify(cleanFormData));

      if (isEditing) {
        await api.training.update(trainingId, trainingData);
        setSuccess(t('trainingBuilder.trainingUpdatedSuccessfully'));
      } else {
        const response = await api.training.create(trainingData);
        const newTraining = response.data?.training || response.training;
        setSuccess(t('trainingBuilder.trainingCreatedSuccessfully'));
        setTimeout(() => {
          navigate(`/training/manage/${newTraining._id}/edit`);
        }, 1500);
      }
    } catch (err) {
      console.error('Error saving training:', err);
      setError(errorMessage(err, 'training:trainingBuilder.failedToSaveTraining'));
    } finally {
      setIsSaving(false);
    }
  };

  const handlePublishToggle = async () => {
    if (!isEditing) return;

    try {
      await api.training.publish(trainingId, !formData.isPublished);
      setFormData(prev => ({ ...prev, isPublished: !prev.isPublished }));
      setSuccess(formData.isPublished ? t('trainingBuilder.trainingUnpublished') : t('trainingBuilder.trainingPublished'));
    } catch (err) {
      console.error('Error toggling publish:', err);
      setError(errorMessage(err, 'training:trainingBuilder.failedToUpdatePublishStatus'));
    }
  };

  if (isLoading) {
    return (
      <PageContainer>
        <Content>
          <LoadingContainer>{t('trainingBuilder.loadingTraining')}</LoadingContainer>
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <DashboardContainer>
          <PageTitle>
            {isEditing ? t('trainingBuilder.editTraining') : t('trainingBuilder.createTraining')}
            {isEditing && (
              <Badge $variant={formData.isPublished ? 'success' : 'warning'} style={{ marginLeft: '12px', verticalAlign: 'middle' }}>
                {formData.isPublished ? t('trainingBuilder.published') : t('trainingBuilder.draft')}
              </Badge>
            )}
          </PageTitle>

          {error && <ErrorMessage>{error}</ErrorMessage>}
          {success && <SuccessMessage>{success}</SuccessMessage>}

          <FormLayout>
            <MainColumn>
              {/* Basic Information */}
              <Card>
                <CardHeader>
                  <CardTitle>{t('trainingBuilder.basicInformation')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <FormContainer>
                    <FormGroup>
                      <InputLabel>{t('trainingBuilder.title')}<RequiredIndicator>*</RequiredIndicator></InputLabel>
                      <Input
                        value={formData.title}
                        onChange={(e) => handleInputChange('title', e.target.value)}
                        placeholder={t('trainingBuilder.enterTrainingTitle')}
                        maxLength={200}
                      />
                    </FormGroup>

                    <FormGroup>
                      <InputLabel>{t('trainingBuilder.description')}<RequiredIndicator>*</RequiredIndicator></InputLabel>
                      <TextArea
                        value={formData.description}
                        onChange={(e) => handleInputChange('description', e.target.value)}
                        placeholder={t('trainingBuilder.describeWhatThisTrainingCovers')}
                        rows={4}
                        maxLength={2000}
                      />
                    </FormGroup>

                    <FormRow>
                      <FormGroup>
                        <InputLabel>{t('trainingBuilder.category')}<RequiredIndicator>*</RequiredIndicator></InputLabel>
                        <Select
                          value={formData.category}
                          onChange={(e) => handleInputChange('category', e.target.value)}
                        >
                          {CATEGORIES.map(cat => (
                            <option key={cat.value} value={cat.value}>{cat.label}</option>
                          ))}
                        </Select>
                      </FormGroup>

                      <FormGroup>
                        <InputLabel>{t('trainingBuilder.estimatedDurationMinutes')}</InputLabel>
                        <Input
                          type="number"
                          value={formData.estimatedDuration}
                          onChange={(e) => handleInputChange('estimatedDuration', parseInt(e.target.value) || 0)}
                          min={1}
                          max={480}
                        />
                      </FormGroup>
                    </FormRow>
                  </FormContainer>
                </CardContent>
              </Card>

              {/* Training Content Sections */}
              <Card>
                <CardHeader>
                  <CardTitle>{t('trainingBuilder.trainingContent')}</CardTitle>
                </CardHeader>
                <CardContent>
                  {formData.sections.length === 0 ? (
                    <Button onClick={addSection}>
                      {t('trainingBuilder.addSection')}
                    </Button>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      {formData.sections.map((section, sIndex) => {
                        return (
                          <SectionCard key={sIndex}>
                            <SectionHeader>
                              <MetaText>
                                {getTypeLabel(section.type)}
                              </MetaText>
                              <div style={{ marginLeft: 'auto', display: 'flex', gap: '4px' }}>
                                <IconButton
                                  onClick={() => moveSectionUp(sIndex)}
                                  disabled={sIndex === 0}
                                  title={t('trainingBuilder.moveUp')}
                                >
                                  <ChevronUp size={16} />
                                </IconButton>
                                <IconButton
                                  onClick={() => moveSectionDown(sIndex)}
                                  disabled={sIndex === formData.sections.length - 1}
                                  title={t('trainingBuilder.moveDown')}
                                >
                                  <ChevronDown size={16} />
                                </IconButton>
                                <IconActionButton $variant="danger"
                                  onClick={() => removeSection(sIndex)}
                                  title={t('trainingBuilder.removeSection')}
                                >
                                  <Trash2 size={16} />
                                </IconActionButton>
                              </div>
                            </SectionHeader>
                            <SectionBody>
                              <FormGroup>
                                <InputLabel>{t('trainingBuilder.sectionTitleOptional')}</InputLabel>
                                <Input
                                  value={section.title || ''}
                                  onChange={(e) => updateSection(sIndex, 'title', e.target.value)}
                                  placeholder={t('trainingBuilder.eGIntroductionSafetyOverview')}
                                />
                              </FormGroup>

                              <FormGroup>
                                <InputLabel>{t('trainingBuilder.contentType')}</InputLabel>
                                <SelectionGrid $minWidth="100px" style={{ marginBottom: '16px' }}>
                                  {TRAINING_TYPES.map(type => (
                                    <SelectionCard
                                      key={type.value}
                                      as="button"
                                      type="button"
                                      $selected={section.type === type.value}
                                      onClick={() => updateSection(sIndex, 'type', type.value)}
                                      style={{ cursor: 'pointer' }}
                                    >
                                      <span style={{ fontSize: '12px' }}>{type.label}</span>
                                    </SelectionCard>
                                  ))}
                                </SelectionGrid>
                              </FormGroup>

                              {section.type === 'video' && (
                                <FormGroup>
                                  <InputLabel>{t('trainingBuilder.videoUrl')}<RequiredIndicator>*</RequiredIndicator></InputLabel>
                                  <Input
                                    value={section.content?.videoUrl || ''}
                                    onChange={(e) => updateSectionContent(sIndex, 'videoUrl', e.target.value)}
                                    placeholder={t('trainingBuilder.videoUrlPlaceholder')}
                                  />
                                  <HelperText>{t('trainingBuilder.supportsYoutubeAndVimeoUrls')}</HelperText>
                                </FormGroup>
                              )}

                              {section.type === 'link' && (
                                <FormGroup>
                                  <InputLabel>{t('trainingBuilder.externalLink')}<RequiredIndicator>*</RequiredIndicator></InputLabel>
                                  <Input
                                    value={section.content?.externalLink || ''}
                                    onChange={(e) => updateSectionContent(sIndex, 'externalLink', e.target.value)}
                                    placeholder={URL_HINT}
                                  />
                                  <HelperText>{t('trainingBuilder.linkToExternalTrainingResource')}</HelperText>
                                </FormGroup>
                              )}

                              {section.type === 'in-app' && (
                                <FormGroup>
                                  <InputLabel>{t('trainingBuilder.content')}</InputLabel>
                                  <TextArea
                                    value={section.content?.richContent || ''}
                                    onChange={(e) => updateSectionContent(sIndex, 'richContent', e.target.value)}
                                    placeholder={t('trainingBuilder.enterTrainingContentSupportsHtml')}
                                    rows={8}
                                  />
                                  <HelperText>{t('trainingBuilder.htmlFormattingIsSupported')}</HelperText>
                                </FormGroup>
                              )}

                              {section.type === 'document' && (
                                <FormGroup>
                                  <InputLabel>{t('trainingBuilder.documentUpload')}{!section.content?.document?.url && <RequiredIndicator>*</RequiredIndicator>}</InputLabel>
                                  {section.content?.document?.originalName ? (
                                    <ChosenFile>
                                      <span style={{ flex: 1, fontSize: '14px' }}>{section.content.document.originalName}</span>
                                      <IconActionButton $variant="danger" onClick={() => {
                                        updateSectionContent(sIndex, 'document', null);
                                        updateSectionContent(sIndex, 'pendingFile', null);
                                      }} title={t('trainingBuilder.removeDocument')}>
                                        <Trash2 size={14} />
                                      </IconActionButton>
                                    </ChosenFile>
                                  ) : (
                                    <>
                                      <Input
                                        type="file"
                                        accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx"
                                        onChange={(e) => {
                                          const file = e.target.files[0];
                                          if (file) {
                                            updateSectionContent(sIndex, 'pendingFile', file);
                                            updateSectionContent(sIndex, 'document', { originalName: file.name, size: file.size });
                                          }
                                        }}
                                      />
                                      <HelperText>{t('trainingBuilder.supportsPdfWordPowerpointAnd')}</HelperText>
                                    </>
                                  )}
                                </FormGroup>
                              )}
                            </SectionBody>
                          </SectionCard>
                        );
                      })}

                      <Button $variant="dashed" onClick={addSection} style={{ width: '100%', marginTop: '12px' }}>
                        {t('trainingBuilder.addAnotherSection')}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Quiz Section */}
              {formData.quiz.enabled && (
                <Card>
                  <CardHeader>
                    <CardTitle>{t('trainingBuilder.quizQuestions')}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {formData.questions.length === 0 ? (
                      <Button onClick={addQuestion}>
                        {t('trainingBuilder.addQuestion')}
                      </Button>
                    ) : (
                      <>
                        {formData.questions.map((question, qIndex) => (
                          <QuestionCard key={qIndex}>
                            <QuestionHeader>
                              <strong>{t('trainingBuilder.question', { value: qIndex + 1 })}</strong>
                              {question.options.filter(opt => opt.isCorrect).length > 1 && (
                                <Badge $variant="info">{t('trainingBuilder.multiAnswer')}</Badge>
                              )}
                              <Select
                                value={question.questionType}
                                onChange={(e) => updateQuestion(qIndex, 'questionType', e.target.value)}
                                aria-label={t('trainingBuilder.questionType', { number: qIndex + 1 })}
                                style={{ width: 'auto', marginLeft: 'auto', marginRight: '8px' }}
                              >
                                <option value="multiple_choice">{t('trainingBuilder.multipleChoice')}</option>
                                <option value="true_false">{t('trainingBuilder.trueFalse')}</option>
                                <option value="explanation">{t('trainingBuilder.writtenResponse')}</option>
                                <option value="practical">{t('trainingBuilder.practicalTask')}</option>
                              </Select>
                              <IconActionButton $variant="danger" onClick={() => removeQuestion(qIndex)} title={t('trainingBuilder.removeQuestion', { number: qIndex + 1 })} aria-label={t('trainingBuilder.removeQuestion', { number: qIndex + 1 })}>
                                <Trash2 size={16} aria-hidden="true" />
                              </IconActionButton>
                            </QuestionHeader>
                            <QuestionBody>
                              <FormGroup>
                                <InputLabel>{t('trainingBuilder.question2')}<RequiredIndicator>*</RequiredIndicator></InputLabel>
                                <TextArea
                                  value={question.questionText}
                                  onChange={(e) => updateQuestion(qIndex, 'questionText', e.target.value)}
                                  placeholder={t('trainingBuilder.enterYourQuestion')}
                                  rows={2}
                                />
                              </FormGroup>

                              {question.questionType === 'explanation' ? (
                                <InfoBox $variant="info">
                                  {t('trainingBuilder.traineesWillWriteAText')}
                                </InfoBox>
                              ) : question.questionType === 'practical' ? (
                                <InfoBox $variant="info">
                                  {t('trainingBuilder.traineesWillConfirmTheyCompleted')}
                                </InfoBox>
                              ) : question.questionType === 'true_false' ? (
                                <FormGroup>
                                  <InputLabel>{t('trainingBuilder.correctAnswer')}</InputLabel>
                                  <HelperText style={{ marginBottom: '12px' }}>
                                    {t('trainingBuilder.selectWhichAnswerIsCorrect')}
                                  </HelperText>
                                  {question.options.map((option, oIndex) => (
                                    <OptionRow key={oIndex}>
                                      <SimpleCheckbox title={t('trainingBuilder.markAsCorrectAnswer')}>
                                        <input
                                          type="radio"
                                          name={`tf-${qIndex}`}
                                          checked={option.isCorrect}
                                          onChange={() => {
                                            setFormData(prev => ({
                                              ...prev,
                                              questions: prev.questions.map((q, i) => {
                                                if (i !== qIndex) return q;
                                                return {
                                                  ...q,
                                                  options: q.options.map((opt, j) => ({
                                                    ...opt,
                                                    isCorrect: j === oIndex
                                                  }))
                                                };
                                              })
                                            }));
                                          }}
                                        />
                                      </SimpleCheckbox>
                                      <span style={{ fontWeight: option.isCorrect ? '600' : '400' }}>{option.text}</span>
                                    </OptionRow>
                                  ))}
                                </FormGroup>
                              ) : (
                                <FormGroup>
                                  <InputLabel>{t('trainingBuilder.answerOptions')}</InputLabel>
                                  <HelperText style={{ marginBottom: '12px' }}>
                                    {t('trainingBuilder.checkTheBoxNextTo')}
                                  </HelperText>
                                  {question.options.map((option, oIndex) => (
                                    <OptionRow key={oIndex}>
                                      <SimpleCheckbox title={t('trainingBuilder.markAsCorrectAnswer')}>
                                        <input
                                          type="checkbox"
                                          checked={option.isCorrect}
                                          aria-label={t('trainingBuilder.optionIsCorrect', { value: oIndex + 1 })}
                                          onChange={(e) => updateOption(qIndex, oIndex, 'isCorrect', e.target.checked)}
                                        />
                                      </SimpleCheckbox>
                                      <OptionInput
                                        value={option.text}
                                        onChange={(e) => updateOption(qIndex, oIndex, 'text', e.target.value)}
                                        aria-label={t('trainingBuilder.option', { value: oIndex + 1 })}
                                        placeholder={t('trainingBuilder.option', { value: oIndex + 1 })}
                                      />
                                      {question.options.length > 2 && (
                                        <IconActionButton $variant="danger" onClick={() => removeOption(qIndex, oIndex)} title={t('trainingBuilder.removeOption', { value: oIndex + 1 })} aria-label={t('trainingBuilder.removeOption', { value: oIndex + 1 })}>
                                          <Trash2 size={14} aria-hidden="true" />
                                        </IconActionButton>
                                      )}
                                    </OptionRow>
                                  ))}
                                  {question.options.length < 6 && (
                                    <Button $variant="dashed" $size="sm" onClick={() => addOption(qIndex)} style={{ width: '100%', marginTop: '12px' }}>
                                      {t('trainingBuilder.addOption')}
                                    </Button>
                                  )}
                                </FormGroup>
                              )}

                              <FormRow>
                                <FormGroup style={{ maxWidth: '150px' }}>
                                  <InputLabel>{t('trainingBuilder.points')}</InputLabel>
                                  <Input
                                    type="number"
                                    value={question.points || 1}
                                    onChange={(e) => updateQuestion(qIndex, 'points', Math.max(1, parseInt(e.target.value) || 1))}
                                    min={1}
                                    max={100}
                                  />
                                </FormGroup>
                              </FormRow>

                              <FormGroup>
                                <InputLabel>{t('trainingBuilder.explanationShownAfterAnswering')}</InputLabel>
                                <TextArea
                                  value={question.explanation || ''}
                                  onChange={(e) => updateQuestion(qIndex, 'explanation', e.target.value)}
                                  placeholder={t('trainingBuilder.explainWhyTheCorrectAnswer')}
                                  rows={2}
                                />
                              </FormGroup>
                            </QuestionBody>
                          </QuestionCard>
                        ))}
                        <Button onClick={addQuestion} style={{ width: '100%', marginTop: '8px' }}>
                          {t('trainingBuilder.addQuestion')}
                        </Button>
                      </>
                    )}
                  </CardContent>
                </Card>
              )}

            </MainColumn>

            <Sidebar>
              {/* Quiz Settings */}
              <Card>
                <CardHeader>
                  <CardTitle>{t('trainingBuilder.quizSettings')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ToggleRow>
                    <ToggleInfo>
                      <ToggleName>{t('trainingBuilder.enableQuiz')}</ToggleName>
                      <ToggleDescription>{t('trainingBuilder.requireAQuizToComplete')}</ToggleDescription>
                    </ToggleInfo>
                    <Switch checked={formData.quiz.enabled} onChange={on => handleQuizChange('enabled', on)} label={t('trainingBuilder.enableQuiz')} />
                  </ToggleRow>

                  {formData.quiz.enabled && (
                    <FormContainer style={{ marginTop: '16px' }}>
                      <FormGroup>
                        <InputLabel>{t('trainingBuilder.passingScore')}</InputLabel>
                        <Input
                          type="number"
                          value={formData.quiz.passingScore}
                          onChange={(e) => handleQuizChange('passingScore', parseInt(e.target.value) || 0)}
                          min={0}
                          max={100}
                        />
                      </FormGroup>

                      <FormGroup>
                        <InputLabel>{t('trainingBuilder.maxAttempts')}</InputLabel>
                        <Input
                          type="number"
                          value={formData.quiz.maxAttempts}
                          onChange={(e) => handleQuizChange('maxAttempts', parseInt(e.target.value) || 0)}
                          min={0}
                          max={10}
                        />
                        <HelperText>{t('trainingBuilder.n0UnlimitedAttempts')}</HelperText>
                      </FormGroup>

                      <FormGroup>
                        <InputLabel>{t('trainingBuilder.timeLimitMinutes')}</InputLabel>
                        <Input
                          type="number"
                          value={formData.quiz.timeLimit}
                          onChange={(e) => handleQuizChange('timeLimit', parseInt(e.target.value) || 0)}
                          min={0}
                          max={180}
                        />
                        <HelperText>{t('trainingBuilder.n0NoTimeLimit')}</HelperText>
                      </FormGroup>

                      <ToggleRow>
                        <ToggleInfo>
                          <ToggleName>{t('trainingBuilder.shuffleQuestions')}</ToggleName>
                        </ToggleInfo>
                        <Switch checked={formData.quiz.shuffleQuestions} onChange={on => handleQuizChange('shuffleQuestions', on)} label={t('trainingBuilder.shuffleQuestions')} />
                      </ToggleRow>

                      <ToggleRow>
                        <ToggleInfo>
                          <ToggleName>{t('trainingBuilder.showCorrectAnswers')}</ToggleName>
                          <ToggleDescription>{t('trainingBuilder.afterQuizCompletion')}</ToggleDescription>
                        </ToggleInfo>
                        <Switch checked={formData.quiz.showCorrectAnswers} onChange={on => handleQuizChange('showCorrectAnswers', on)} label={t('trainingBuilder.showCorrectAnswers')} />
                      </ToggleRow>
                    </FormContainer>
                  )}
                </CardContent>
              </Card>

              {/* Thumbnail */}
              <Card>
                <CardHeader>
                  <CardTitle>{t('trainingBuilder.thumbnail')}</CardTitle>
                </CardHeader>
                <CardContent>
                  {formData.thumbnail ? (
                    <div style={{ position: 'relative' }}>
                      <img
                        src={typeof formData.thumbnail === 'string' ? formData.thumbnail : URL.createObjectURL(formData.thumbnail)}
                        alt={t('trainingBuilder.thumbnail')}
                        style={{ width: '100%', borderRadius: '8px', maxHeight: '200px', objectFit: 'cover' }}
                      />
                      <IconActionButton $variant="danger"
                        onClick={() => handleInputChange('thumbnail', null)}
                        style={{ position: 'absolute', top: '8px', right: '8px' }}
                        title={t('trainingBuilder.removeThumbnail')}
                      >
                        <Trash2 size={14} />
                      </IconActionButton>
                    </div>
                  ) : (
                    <FormGroup>
                      <Input
                        type="file"
                        aria-label={t('trainingBuilder.coverImageForTheTraining')}
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files[0];
                          if (file) handleInputChange('thumbnail', file);
                        }}
                      />
                      <HelperText>{t('trainingBuilder.coverImageForTheTraining')}</HelperText>
                    </FormGroup>
                  )}
                </CardContent>
              </Card>

              {/* Summary Card */}
              <Card>
                <CardHeader>
                  <CardTitle>{t('trainingBuilder.summary')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <SummaryList>
                    <SummaryItem>
                      <SummaryLabel>{t('trainingBuilder.sections')}</SummaryLabel>
                      <SummaryValue>
                        {t('trainingBuilder.sectionCount', { count: formData.sections.length })}
                        {formData.sections.length > 0 && (
                          <SummarySubtext>
                            {formData.sections.map(s => getTypeLabel(s.type)).join(', ')}
                          </SummarySubtext>
                        )}
                      </SummaryValue>
                    </SummaryItem>
                    <SummaryItem>
                      <SummaryLabel>{t('trainingBuilder.category')}</SummaryLabel>
                      <SummaryValue>{CATEGORIES.find(c => c.value === formData.category)?.label}</SummaryValue>
                    </SummaryItem>
                    <SummaryItem>
                      <SummaryLabel>{t('trainingBuilder.duration')}</SummaryLabel>
                      <SummaryValue>{t('trainingBuilder.minutes', { estimatedDuration: formData.estimatedDuration })}</SummaryValue>
                    </SummaryItem>
                    <SummaryItem>
                      <SummaryLabel>{t('trainingBuilder.quiz')}</SummaryLabel>
                      <SummaryValue>{formData.quiz.enabled ? t('trainingBuilder.enabledQuestions', { count: formData.questions.length }) : t('trainingBuilder.disabled')}</SummaryValue>
                    </SummaryItem>
                    {formData.quiz.enabled && (
                      <SummaryItem>
                        <SummaryLabel>{t('trainingBuilder.passingScore2')}</SummaryLabel>
                        <SummaryValue>{formData.quiz.passingScore}%</SummaryValue>
                      </SummaryItem>
                    )}
                  </SummaryList>
                </CardContent>
              </Card>

            </Sidebar>
          </FormLayout>

          <PageHeaderActions style={{ marginTop: '24px', justifyContent: 'flex-start' }}>
            {isEditing && (
              <Button onClick={handlePublishToggle} $variant="secondary">
                {formData.isPublished ? t('trainingBuilder.unpublish') : t('trainingBuilder.publish')}
              </Button>
            )}
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving ? t('trainingBuilder.saving') : t('trainingBuilder.saveTraining')}
            </Button>
          </PageHeaderActions>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

TrainingBuilder.propTypes = {
  trainingId: PropTypes.string,
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.array
  })
};

export default TrainingBuilder;
