// client/src/components/app/TrainingManagement/QuizAttemptDetailsModal.js
// Modal component to display detailed quiz attempt responses for managers
// Shows which questions were answered incorrectly and what the correct answers were

import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { 
  X, 
  CheckCircle, 
  XCircle, 
  Clock, 
  Award, 
  AlertCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Info
} from 'lucide-react';
import { api } from '../../../utils/apiClient';
import {
  ModalBackground,
  ModalContent,
  ModalHeader,
  ModalTitle,
  CloseButton,
  Badge,
  Button,
  DangerButton,
  TextArea,
  LoadingContainer,
  SectionHeader as CommonSectionHeader,
  DashboardSectionTitle
} from '../common';
import { formatTimeSpent } from './trainingHelpers';
import { errorMessage } from '../../../i18n/errors';
import { formatDate } from '../../../i18n/format';
import { pressable } from '../../../utils/pressable';

// ==================== STYLED COMPONENTS ====================

const WideModalContent = styled(ModalContent)`
  max-width: 800px;
  max-height: 85vh;
`;

const ModalBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
`;

const AttemptHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};
  padding-bottom: ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const AttemptInfo = styled.div`
  flex: 1;
  min-width: 200px;
`;

const TrainingTitle = styled.h4`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[1]} 0;
`;

const AttemptMeta = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ScoreSummary = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const ScoreCircle = styled.div`
  width: 80px;
  height: 80px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background-color: ${({ theme, $passed }) => 
    $passed ? `${theme.colors.status.success}15` : `${theme.colors.status.error}15`
  };
  border: 3px solid ${({ theme, $passed }) => 
    $passed ? theme.colors.status.success : theme.colors.status.error
  };
`;

const ScoreValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme, $passed }) => 
    $passed ? theme.colors.status.success : theme.colors.status.error
  };
`;

const ScoreLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-transform: uppercase;
`;

// Summary stats grid
const SummaryGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: ${({ theme }) => theme.spacing[3]};
`;

const SummaryCard = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  text-align: center;
`;

const SummaryCardValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme, $variant }) => {
    switch ($variant) {
      case 'success': return theme.colors.status.success;
      case 'error': return theme.colors.status.error;
      case 'warning': return theme.colors.status.warning;
      default: return theme.colors.neutral.text.primary;
    }
  }};
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const SummaryCardLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-transform: uppercase;
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

// Questions section
const QuestionsSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

// Use common SectionHeader with space-between for filter tabs
const SectionHeaderWithFilters = styled(CommonSectionHeader)`
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const FilterTabs = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const FilterTab = styled.button`
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  border: 1px solid ${({ theme, $active }) => 
    $active ? theme.colors.primary.main : theme.colors.neutral.border.main
  };
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme, $active }) => 
    $active ? theme.colors.primary.main : 'transparent'
  };
  color: ${({ theme, $active }) => 
    $active ? theme.colors.neutral.white : theme.colors.neutral.text.secondary
  };
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover:not(:disabled) {
    background-color: ${({ theme, $active }) => 
      $active ? theme.colors.primary.dark : theme.colors.neutral.background.main
    };
  }
`;

// Question card
const QuestionCard = styled.div`
  border: 1px solid ${({ theme, $isCorrect }) => {
    if ($isCorrect === null || $isCorrect === undefined) return `${theme.colors.status.warning}40`;
    return $isCorrect ? `${theme.colors.status.success}40` : `${theme.colors.status.error}40`;
  }};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background-color: ${({ theme, $isCorrect }) => {
    if ($isCorrect === null || $isCorrect === undefined) return `${theme.colors.status.warning}05`;
    return $isCorrect ? `${theme.colors.status.success}05` : `${theme.colors.status.error}05`;
  }};
  overflow: hidden;
`;

const QuestionHeader = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]};
  cursor: pointer;
  gap: ${({ theme }) => theme.spacing[2]};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main}50;
  }
`;

const QuestionNumber = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background-color: ${({ theme, $isCorrect }) => {
    if ($isCorrect === null || $isCorrect === undefined) return theme.colors.status.warning;
    return $isCorrect ? theme.colors.status.success : theme.colors.status.error;
  }};
  color: ${({ theme }) => theme.colors.neutral.white};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  flex-shrink: 0;
`;

const QuestionText = styled.div`
  flex: 1;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  line-height: 1.5;
`;

const QuestionStatus = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-shrink: 0;
`;

const ExpandToggle = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  transition: transform ${({ theme }) => theme.transitions.base};
`;

const QuestionDetails = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
`;

const AnswerSection = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[3]};

  &:last-child {
    margin-bottom: 0;
  }
`;

const AnswerLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-transform: uppercase;
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const AnswerList = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
`;

const AnswerItem = styled.li`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme, $type }) => {
    switch ($type) {
      case 'correct': return `${theme.colors.status.success}15`;
      case 'incorrect': return `${theme.colors.status.error}15`;
      default: return theme.colors.neutral.background.main;
    }
  }};
  color: ${({ theme, $type }) => {
    switch ($type) {
      case 'correct': return theme.colors.status.success;
      case 'incorrect': return theme.colors.status.error;
      default: return theme.colors.neutral.text.primary;
    }
  }};

  &:last-child {
    margin-bottom: 0;
  }
`;

const ExplanationBox = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.primary.main}10;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border-left: 3px solid ${({ theme }) => theme.colors.primary.main};
`;

const ExplanationLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
  text-transform: uppercase;
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const ExplanationText = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  line-height: 1.5;
`;

const NoQuestionsMessage = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[6]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ErrorBanner = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.status.error}15;
  border: 1px solid ${({ theme }) => theme.colors.status.error}40;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  color: ${({ theme }) => theme.colors.status.error};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const TextResponseBox = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border-left: 3px solid ${({ theme }) => theme.colors.primary.main};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  line-height: 1.6;
  white-space: pre-wrap;
`;

const TaskCompletionBadge = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  background-color: ${({ theme, $completed }) =>
    $completed ? `${theme.colors.status.success}15` : `${theme.colors.status.error}15`};
  color: ${({ theme, $completed }) =>
    $completed ? theme.colors.status.success : theme.colors.status.error};
`;

const ReviewActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[3]};
  align-items: flex-start;
  flex-wrap: wrap;
`;

const RejectForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[2]};
  width: 100%;
`;

const ReviewResultBox = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  margin-top: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme, $approved }) =>
    $approved ? `${theme.colors.status.success}10` : `${theme.colors.status.error}10`};
  border-left: 3px solid ${({ theme, $approved }) =>
    $approved ? theme.colors.status.success : theme.colors.status.error};
`;

// ==================== MAIN COMPONENT ====================

function QuizAttemptDetailsModal({ isOpen, onClose, userId, attemptId, assignmentId, onReviewComplete }) {
  const { t } = useTranslation('training');
  const theme = useTheme();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [attemptData, setAttemptData] = useState(null);
  const [expandedQuestions, setExpandedQuestions] = useState({});
  const [filter, setFilter] = useState('all'); // 'all', 'correct', 'incorrect'
  const [reviewingQuestion, setReviewingQuestion] = useState(null); // questionId being rejected (for reject form)
  const [rejectNote, setRejectNote] = useState('');
  const [isReviewing, setIsReviewing] = useState(false);

  useEffect(() => {
    if (isOpen && userId && attemptId) {
      fetchAttemptDetails();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, userId, attemptId]);

  const fetchAttemptDetails = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await api.training.reports.getAttemptDetails(userId, attemptId);
      const data = response.data || response;
      setAttemptData(data);
      // Auto-expand incorrect and pending review questions by default
      const expandIds = {};
      (data.questionDetails || []).forEach((q, index) => {
        if (!q.isCorrect || q.reviewStatus === 'pending') {
          expandIds[index] = true;
        }
      });
      setExpandedQuestions(expandIds);
    } catch (err) {
      console.error('Error fetching attempt details:', err);
      setError(errorMessage(err, 'training:quizAttemptDetailsModal.failedToLoadQuizAttempt'));
    } finally {
      setIsLoading(false);
    }
  };

  const toggleQuestion = (index) => {
    setExpandedQuestions(prev => ({
      ...prev,
      [index]: !prev[index]
    }));
  };

  const handleReview = async (questionId, approved) => {
    if (!assignmentId) return;
    setIsReviewing(true);
    try {
      const data = {
        attemptId,
        questionId,
        approved,
        reviewNote: approved ? undefined : rejectNote
      };
      await api.training.quiz.review(assignmentId, data);

      // Refresh attempt details
      await fetchAttemptDetails();
      setReviewingQuestion(null);
      setRejectNote('');

      // Notify parent if all reviews are done
      if (onReviewComplete) {
        onReviewComplete();
      }
    } catch (err) {
      console.error('Error reviewing response:', err);
    } finally {
      setIsReviewing(false);
    }
  };

  const hasPendingReviews = attemptData?.questionDetails?.some(q => q.reviewStatus === 'pending');
  const pendingCount = attemptData?.questionDetails?.filter(q => q.reviewStatus === 'pending').length || 0;

  const filteredQuestions = attemptData?.questionDetails?.filter(q => {
    if (filter === 'correct') return q.isCorrect;
    if (filter === 'incorrect') return !q.isCorrect;
    if (filter === 'pending') return q.reviewStatus === 'pending';
    return true;
  }) || [];

  if (!isOpen) return null;

  return (
    <ModalBackground onClick={onClose}>
      <WideModalContent onClick={e => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>{t('quizAttemptDetailsModal.quizAttemptDetails')}</ModalTitle>
          <CloseButton onClick={onClose}>
            <X size={20} />
          </CloseButton>
        </ModalHeader>

        {isLoading ? (
          <LoadingContainer>{t('quizAttemptDetailsModal.loadingAttemptDetails')}</LoadingContainer>
        ) : error ? (
          <ErrorBanner>
            <AlertCircle size={16} />
            {error}
          </ErrorBanner>
        ) : attemptData ? (
          <ModalBody>
            {/* Attempt Header */}
            <AttemptHeader>
              <AttemptInfo>
                <TrainingTitle>{attemptData.training?.title || t('quizAttemptDetailsModal.unknownTraining')}</TrainingTitle>
                <AttemptMeta>
                  <strong>{attemptData.user?.name}</strong> {t('quizAttemptDetailsModal.attempt', { attemptNumber: attemptData.attempt?.attemptNumber })}
                </AttemptMeta>
                <AttemptMeta>
                  {t('quizAttemptDetailsModal.completed', { inEST: formatDate(attemptData.attempt?.completedAt, 'dateTime') })}
                </AttemptMeta>
              </AttemptInfo>
              <ScoreSummary>
                <ScoreCircle $passed={attemptData.attempt?.passed}>
                  <ScoreValue $passed={attemptData.attempt?.passed}>
                    {attemptData.attempt?.percentage || 0}%
                  </ScoreValue>
                  <ScoreLabel>{attemptData.attempt?.passed ? t('quizAttemptDetailsModal.passed') : t('quizAttemptDetailsModal.failed')}</ScoreLabel>
                </ScoreCircle>
              </ScoreSummary>
            </AttemptHeader>

            {/* Summary Stats */}
            <SummaryGrid>
              <SummaryCard>
                <SummaryCardValue>
                  {attemptData.summary?.totalQuestions || 0}
                </SummaryCardValue>
                <SummaryCardLabel>{t('quizAttemptDetailsModal.questions')}</SummaryCardLabel>
              </SummaryCard>
              <SummaryCard>
                <SummaryCardValue $variant="success">
                  <CheckCircle size={18} />
                  {attemptData.summary?.correctCount || 0}
                </SummaryCardValue>
                <SummaryCardLabel>{t('quizAttemptDetailsModal.correct')}</SummaryCardLabel>
              </SummaryCard>
              <SummaryCard>
                <SummaryCardValue $variant="error">
                  <XCircle size={18} />
                  {attemptData.summary?.incorrectCount || 0}
                </SummaryCardValue>
                <SummaryCardLabel>{t('quizAttemptDetailsModal.incorrect')}</SummaryCardLabel>
              </SummaryCard>
              <SummaryCard>
                <SummaryCardValue>
                  <Clock size={18} />
                  {formatTimeSpent(attemptData.attempt?.timeSpent)}
                </SummaryCardValue>
                <SummaryCardLabel>{t('quizAttemptDetailsModal.timeSpent')}</SummaryCardLabel>
              </SummaryCard>
              <SummaryCard>
                <SummaryCardValue>
                  <Award size={18} />
                  {attemptData.summary?.pointsEarned || 0}/{attemptData.summary?.totalPoints || 0}
                </SummaryCardValue>
                <SummaryCardLabel>{t('quizAttemptDetailsModal.points')}</SummaryCardLabel>
              </SummaryCard>
            </SummaryGrid>

            {/* Questions Section */}
            <QuestionsSection>
              <SectionHeaderWithFilters>
                <DashboardSectionTitle>
                  <HelpCircle size={18} />
                  {t('quizAttemptDetailsModal.questionDetails')}
                </DashboardSectionTitle>
                <FilterTabs>
                  <FilterTab
                    $active={filter === 'all'}
                    onClick={() => setFilter('all')}
                  >
                    {t('quizAttemptDetailsModal.all', { count: attemptData.questionDetails?.length || 0 })}
                  </FilterTab>
                  <FilterTab
                    $active={filter === 'correct'}
                    onClick={() => setFilter('correct')}
                  >
                    {t('quizAttemptDetailsModal.correct2', { correctCount: attemptData.summary?.correctCount || 0 })}
                  </FilterTab>
                  <FilterTab
                    $active={filter === 'incorrect'}
                    onClick={() => setFilter('incorrect')}
                  >
                    {t('quizAttemptDetailsModal.incorrect2', { incorrectCount: attemptData.summary?.incorrectCount || 0 })}
                  </FilterTab>
                  {hasPendingReviews && (
                    <FilterTab
                      $active={filter === 'pending'}
                      onClick={() => setFilter('pending')}
                    >
                      {t('quizAttemptDetailsModal.pendingReview', { pendingCount })}
                    </FilterTab>
                  )}
                </FilterTabs>
              </SectionHeaderWithFilters>

              {filteredQuestions.length === 0 ? (
                <NoQuestionsMessage>
                  <Info size={32} style={{ opacity: 0.3, marginBottom: '8px' }} />
                  <p>{t('quizAttemptDetailsModal.noQuestionsMatchTheCurrent')}</p>
                </NoQuestionsMessage>
              ) : (
                filteredQuestions.map((question, index) => {
                  const originalIndex = attemptData.questionDetails.indexOf(question);
                  const isExpanded = expandedQuestions[originalIndex];
                  
                  return (
                    <QuestionCard key={question.questionId || index} $isCorrect={question.reviewStatus === 'pending' ? null : question.isCorrect}>
                      <QuestionHeader {...pressable(() => toggleQuestion(originalIndex))}>
                        <QuestionNumber $isCorrect={question.reviewStatus === 'pending' ? null : question.isCorrect}>
                          {originalIndex + 1}
                        </QuestionNumber>
                        <QuestionText>{question.questionText}</QuestionText>
                        <QuestionStatus>
                          <Badge $variant={
                            question.reviewStatus === 'pending' ? 'warning' :
                            question.isCorrect ? 'success' : 'error'
                          }>
                            {question.reviewStatus === 'pending' ? t('quizAttemptDetailsModal.pendingReview2') :
                              question.isCorrect ? t('quizAttemptDetailsModal.correct') : t('quizAttemptDetailsModal.incorrect')}
                          </Badge>
                          <ExpandToggle>
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </ExpandToggle>
                        </QuestionStatus>
                      </QuestionHeader>

                      {isExpanded && (
                        <QuestionDetails>
                          {/* Explanation question - show text response */}
                          {question.questionType === 'explanation' && (
                            <AnswerSection>
                              <AnswerLabel>
                                <Info size={14} />
                                {t('quizAttemptDetailsModal.writtenResponse')}
                              </AnswerLabel>
                              <TextResponseBox>
                                {question.textResponse || t('quizAttemptDetailsModal.noResponseProvided')}
                              </TextResponseBox>
                            </AnswerSection>
                          )}

                          {/* Practical question - show task completion */}
                          {question.questionType === 'practical' && (
                            <AnswerSection>
                              <AnswerLabel>
                                <Info size={14} />
                                {t('quizAttemptDetailsModal.taskCompletion')}
                              </AnswerLabel>
                              <TaskCompletionBadge $completed={question.taskCompleted}>
                                {question.taskCompleted ? (
                                  <><CheckCircle size={14} /> {t('quizAttemptDetailsModal.taskMarkedAsCompleted')}</>
                                ) : (
                                  <><XCircle size={14} /> {t('quizAttemptDetailsModal.taskNotCompleted')}</>
                                )}
                              </TaskCompletionBadge>
                            </AnswerSection>
                          )}

                          {/* MC/TF - Employee's Answer */}
                          {question.questionType !== 'explanation' && question.questionType !== 'practical' && (
                            <AnswerSection>
                              <AnswerLabel>
                                {question.isCorrect ? (
                                  <CheckCircle size={14} style={{ color: theme.colors.status.success }} />
                                ) : (
                                  <XCircle size={14} style={{ color: theme.colors.status.error }} />
                                )}
                                {t('quizAttemptDetailsModal.employeeSAnswer')}
                              </AnswerLabel>
                              <AnswerList>
                                {question.selectedOptions?.length > 0 ? (
                                  question.selectedOptions.map((opt, i) => (
                                    <AnswerItem
                                      key={i}
                                      $type={question.isCorrect ? 'correct' : 'incorrect'}
                                    >
                                      {question.isCorrect ? (
                                        <CheckCircle size={14} />
                                      ) : (
                                        <XCircle size={14} />
                                      )}
                                      {opt}
                                    </AnswerItem>
                                  ))
                                ) : (
                                  <AnswerItem $type="incorrect">
                                    <AlertCircle size={14} />
                                    {t('quizAttemptDetailsModal.noAnswerProvided')}
                                  </AnswerItem>
                                )}
                              </AnswerList>
                            </AnswerSection>
                          )}

                          {/* Correct Answer (only for MC/TF and only if wrong) */}
                          {question.questionType !== 'explanation' && question.questionType !== 'practical' &&
                            !question.isCorrect && question.correctOptions?.length > 0 && (
                            <AnswerSection>
                              <AnswerLabel>
                                <CheckCircle size={14} style={{ color: theme.colors.status.success }} />
                                {t('quizAttemptDetailsModal.correctAnswer')}
                              </AnswerLabel>
                              <AnswerList>
                                {question.correctOptions.map((opt, i) => (
                                  <AnswerItem key={i} $type="correct">
                                    <CheckCircle size={14} />
                                    {opt}
                                  </AnswerItem>
                                ))}
                              </AnswerList>
                            </AnswerSection>
                          )}

                          {/* Review status for explanation/practical */}
                          {question.reviewStatus === 'pending' && assignmentId && (
                            <AnswerSection>
                              <AnswerLabel>
                                <AlertCircle size={14} />
                                {t('quizAttemptDetailsModal.managerReviewRequired')}
                              </AnswerLabel>
                              {reviewingQuestion === question.questionId ? (
                                <RejectForm>
                                  <TextArea
                                    value={rejectNote}
                                    onChange={(e) => setRejectNote(e.target.value)}
                                    placeholder={t('quizAttemptDetailsModal.reasonForRejectionMin3')}
                                    rows={2}
                                    maxLength={1000}
                                  />
                                  <ReviewActions>
                                    <DangerButton
                                      onClick={() => handleReview(question.questionId, false)}
                                      disabled={isReviewing || rejectNote.trim().length < 3}
                                    >
                                      {isReviewing ? t('quizAttemptDetailsModal.rejecting') : t('quizAttemptDetailsModal.confirmReject')}
                                    </DangerButton>
                                    <Button
                                      $variant="secondary"
                                      onClick={() => { setReviewingQuestion(null); setRejectNote(''); }}
                                    >
                                      {t('quizAttemptDetailsModal.cancel')}
                                    </Button>
                                  </ReviewActions>
                                </RejectForm>
                              ) : (
                                <ReviewActions>
                                  <Button
                                    onClick={() => handleReview(question.questionId, true)}
                                    disabled={isReviewing}
                                  >
                                    {isReviewing ? t('quizAttemptDetailsModal.approving') : t('quizAttemptDetailsModal.approve')}
                                  </Button>
                                  <DangerButton
                                    onClick={() => setReviewingQuestion(question.questionId)}
                                    disabled={isReviewing}
                                  >
                                    {t('quizAttemptDetailsModal.reject')}
                                  </DangerButton>
                                </ReviewActions>
                              )}
                            </AnswerSection>
                          )}

                          {/* Show review result for already-reviewed responses */}
                          {(question.reviewStatus === 'approved' || question.reviewStatus === 'rejected') && (
                            <ReviewResultBox $approved={question.reviewStatus === 'approved'}>
                              <strong>{question.reviewStatus === 'approved' ? t('quizAttemptDetailsModal.approved') : t('quizAttemptDetailsModal.rejected')}</strong>
                              {question.reviewedAt && (
                                <span> {t('quizAttemptDetailsModal.on', { inEST: formatDate(question.reviewedAt, 'dateTime') })}</span>
                              )}
                              {question.reviewNote && (
                                <div style={{ marginTop: '4px' }}>{question.reviewNote}</div>
                              )}
                            </ReviewResultBox>
                          )}

                          {/* Explanation */}
                          {question.explanation && (
                            <ExplanationBox>
                              <ExplanationLabel>{t('quizAttemptDetailsModal.explanation')}</ExplanationLabel>
                              <ExplanationText>{question.explanation}</ExplanationText>
                            </ExplanationBox>
                          )}
                        </QuestionDetails>
                      )}
                    </QuestionCard>
                  );
                })
              )}
            </QuestionsSection>
          </ModalBody>
        ) : (
          <NoQuestionsMessage>{t('quizAttemptDetailsModal.noDataAvailable')}</NoQuestionsMessage>
        )}
      </WideModalContent>
    </ModalBackground>
  );
}

QuizAttemptDetailsModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  userId: PropTypes.string,
  attemptId: PropTypes.string,
  assignmentId: PropTypes.string,
  onReviewComplete: PropTypes.func
};

export default QuizAttemptDetailsModal;
