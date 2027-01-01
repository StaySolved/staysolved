// client/src/components/app/TrainingManagement/TrainingQuizModal.js
// Quiz-taking modal for training assessments

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../common/Modal/ConfirmProvider';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle,
  XCircle,
  Award,
  RefreshCw,
  ClipboardCheck,
  Play
} from 'lucide-react';
import { api } from '../../../utils/apiClient';
import {
  Button,
  ErrorMessage,
  LoadingContainer,
  TextArea,
  SimpleCheckbox,
  // Common Modal components
  ModalBackground,
  ModalContent as CommonModalContent,
  ModalHeader as CommonModalHeader,
  ModalTitle as CommonModalTitle,
  CloseButton as CommonCloseButton,
  Spin
} from '../common';
import { formatTime } from './trainingHelpers';
import { errorMessage } from '../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================
// Uses common Modal components with quiz-specific extensions

// ModalBackground used directly from common (renamed to ModalOverlay for component clarity)
const ModalOverlay = ModalBackground;

// Quiz modal needs larger width and flex layout for quiz content
const ModalContainer = styled(CommonModalContent)`
  max-width: 700px;
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
`;

// Quiz header with background color for visual distinction
const ModalHeader = styled(CommonModalHeader)`
  padding: ${({ theme }) => theme.spacing[4]};
  margin-bottom: 0;
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

// Quiz title with icon support
const ModalTitle = styled(CommonModalTitle)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

// Close button with hover background
const CloseButton = styled(CommonCloseButton)`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  padding: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.dark};
  }
`;

const TimerBadge = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background-color: ${({ theme, $warning }) =>
    $warning ? theme.colors.status.error + '15' : theme.colors.primary.light + '15'};
  color: ${({ theme, $warning }) =>
    $warning ? theme.colors.status.error : theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const ModalBody = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing[6]};
`;

const ProgressBar = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[1]};
  margin-bottom: ${({ theme }) => theme.spacing[6]};
`;

const ProgressStep = styled.div`
  flex: 1;
  height: 4px;
  border-radius: 2px;
  background-color: ${({ theme, $status }) => {
    if ($status === 'current') return theme.colors.primary.main;
    if ($status === 'completed') return theme.colors.status.success;
    return theme.colors.neutral.background.dark;
  }};
  transition: background-color ${({ theme }) => theme.transitions.base};
`;

const QuestionNumber = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const QuestionText = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
  line-height: 1.4;
`;

const QuestionHint = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.primary.text};
  background-color: ${({ theme }) => theme.colors.primary.light}15;
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const OptionsContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const OptionButton = styled.button`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[4]};
  border: 2px solid ${({ theme, $selected, $correct, $incorrect }) => {
    if ($correct) return theme.colors.status.success;
    if ($incorrect) return theme.colors.status.error;
    if ($selected) return theme.colors.primary.main;
    return theme.colors.neutral.border.main;
  }};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  background-color: ${({ theme, $selected, $correct, $incorrect }) => {
    if ($correct) return theme.colors.status.success + '10';
    if ($incorrect) return theme.colors.status.error + '10';
    if ($selected) return theme.colors.primary.main + '10';
    return theme.colors.neutral.background.light;
  }};
  cursor: ${({ $disabled }) => $disabled ? 'default' : 'pointer'};
  text-align: left;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover:not(:disabled) {
    border-color: ${({ theme, $selected }) =>
      $selected ? theme.colors.primary.main : theme.colors.primary.light};
    background-color: ${({ theme, $selected }) =>
      $selected ? theme.colors.primary.main + '10' : theme.colors.neutral.background.main};
  }

  &:disabled {
    cursor: default;
  }
`;

const OptionIndicator = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: ${({ theme, $isMultiSelect }) => $isMultiSelect ? theme.borderRadius.base : theme.borderRadius.full};
  border: 2px solid ${({ theme, $selected, $correct, $incorrect }) => {
    if ($correct) return theme.colors.status.success;
    if ($incorrect) return theme.colors.status.error;
    if ($selected) return theme.colors.primary.main;
    return theme.colors.neutral.border.main;
  }};
  background-color: ${({ $selected, $correct, $incorrect, theme }) => {
    if ($correct) return theme.colors.status.success;
    if ($incorrect) return theme.colors.status.error;
    if ($selected) return theme.colors.primary.main;
    return 'transparent';
  }};
  color: white;
  flex-shrink: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
`;

const OptionText = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  line-height: 1.5;
`;

const ModalFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
`;

const FooterInfo = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const FooterActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[3]};
`;

// Results Screen Styles
const ResultsContainer = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[4]};
`;

const ResultIcon = styled.div`
  width: 80px;
  height: 80px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background-color: ${({ theme, $passed }) =>
    $passed ? theme.colors.status.success + '15' : theme.colors.status.error + '15'};
  color: ${({ theme, $passed }) =>
    $passed ? theme.colors.status.success : theme.colors.status.error};
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto ${({ theme }) => theme.spacing[4]};
`;

const ResultTitle = styled.h2`
  font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
`;

const ResultScore = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes['4xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme, $passed }) =>
    $passed ? theme.colors.status.success : theme.colors.status.error};
  margin: ${({ theme }) => theme.spacing[4]} 0;
`;

const ResultDetails = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: ${({ theme }) => theme.spacing[4]};
  margin: ${({ theme }) => theme.spacing[6]} 0;
  padding: ${({ theme }) => theme.spacing[4]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
`;

const ResultStat = styled.div`
  text-align: center;
`;

const ResultStatValue = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const ResultStatLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

const ExplanationBox = styled.div`
  margin-top: ${({ theme }) => theme.spacing[4]};
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border-left: 3px solid ${({ theme }) => theme.colors.primary.main};
  text-align: left;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const TextResponseArea = styled(TextArea)`
  min-height: 120px;
  resize: vertical;
`;

const PracticalTaskContainer = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[4]};
  border: 2px solid ${({ theme, $checked }) =>
    $checked ? theme.colors.status.success : theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  background-color: ${({ theme, $checked }) =>
    $checked ? theme.colors.status.success + '10' : theme.colors.neutral.background.light};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    border-color: ${({ theme, $checked }) =>
      $checked ? theme.colors.status.success : theme.colors.primary.light};
  }
`;

const PracticalTaskLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  line-height: 1.5;
`;

const PendingReviewMessage = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: ${({ theme }) => theme.spacing[2]};
  font-style: italic;
`;

// ==================== MAIN COMPONENT ====================

function TrainingQuizModal({ isOpen, onClose, assignment, onComplete }) {
  const { t } = useTranslation('training');
  const confirm = useConfirm();
  const theme = useTheme();
  const [attempt, setAttempt] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [textResponses, setTextResponses] = useState({});
  const [taskCompletions, setTaskCompletions] = useState({});
  // Loading only while an attempt is being fetched (it began true and nothing cleared it,
  // so the "Ready to begin" screen never showed and no quiz could be started)
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [timeRemaining, setTimeRemaining] = useState(null);
  const [showSummary, setShowSummary] = useState(true);

  // Start or resume quiz
  const startQuiz = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await api.training.quiz.start(assignment._id);
      const data = response.data || response;

      setAttempt(data.attempt);
      setQuestions(data.questions || []);

      // If resuming, restore previously answered questions
      if (data.answeredQuestions && Object.keys(data.answeredQuestions).length > 0) {
        const restored = {};
        const restoredText = {};
        const restoredTasks = {};
        Object.entries(data.answeredQuestions).forEach(([qId, answer]) => {
          if (answer && typeof answer === 'object' && answer.textResponse !== undefined) {
            // Explanation type - restore text response
            restoredText[qId] = answer.textResponse;
            restored[qId] = ['__text_response__']; // Mark as answered
          } else if (answer && typeof answer === 'object' && answer.taskCompleted !== undefined) {
            // Practical type - restore task completion
            restoredTasks[qId] = answer.taskCompleted;
            restored[qId] = ['__task_completed__']; // Mark as answered
          } else {
            // MC/TF type - array of option IDs
            restored[qId] = answer;
          }
        });
        setSelectedAnswers(restored);
        setTextResponses(restoredText);
        setTaskCompletions(restoredTasks);
      }

      // Handle time remaining
      if (data.timeRemaining != null && data.timeRemaining > 0) {
        // Server already calculated remaining time in minutes
        setTimeRemaining(data.timeRemaining * 60); // Convert to seconds
      } else if (data.timeLimit && data.timeLimit > 0) {
        // New attempt - calculate from scratch
        const startTime = new Date(data.attempt.startedAt).getTime();
        const elapsed = (Date.now() - startTime) / 1000 / 60; // in minutes
        const remaining = Math.max(0, data.timeLimit - elapsed);
        setTimeRemaining(remaining * 60); // Convert to seconds
      }
    } catch (err) {
      console.error('Error starting quiz:', err);
      setError(errorMessage(err, 'training:trainingQuizModal.failedToStartQuiz'));
    } finally {
      setIsLoading(false);
    }
  }, [assignment._id]);

  useEffect(() => {
    if (isOpen && assignment) {
      setShowSummary(true);
      setResult(null);
      setError(null);
    }
  }, [isOpen, assignment]);

  const handleStartQuiz = () => {
    setShowSummary(false);
    startQuiz();
  };

  // Timer countdown
  useEffect(() => {
    if (timeRemaining === null || timeRemaining <= 0 || result) return;

    const timer = setInterval(() => {
      setTimeRemaining(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          handleSubmitQuiz(); // Auto-submit when time runs out
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeRemaining, result]);

  // Helper function to determine if a question allows multiple selections
  // Based on the number of correct answers marked for the question
  const isMultiSelectQuestion = (question) => {
    if (!question || !question.options) return false;
    // True/false questions are always single select
    if (question.questionType === 'true_false') return false;
    // Check if question has correctAnswerCount from server (preferred)
    if (question.correctAnswerCount !== undefined) {
      return question.correctAnswerCount > 1;
    }
    // Fallback: count options marked as correct (if available - usually hidden from quiz takers)
    const correctCount = question.options.filter(opt => opt.isCorrect).length;
    return correctCount > 1;
  };

  const handleSelectAnswer = async (questionId, optionId) => {
    if (result) return;

    // Toggle selection for the option
    const currentSelections = selectedAnswers[questionId] || [];
    const question = questions[currentQuestionIndex];

    // Determine if this question allows multiple selections
    const allowMultiSelect = isMultiSelectQuestion(question);

    let newSelections;
    if (allowMultiSelect) {
      // Multiple selection - toggle the clicked option
      if (currentSelections.includes(optionId)) {
        newSelections = currentSelections.filter(id => id !== optionId);
      } else {
        newSelections = [...currentSelections, optionId];
      }
    } else {
      // Single selection - replace with the clicked option
      newSelections = [optionId];
    }

    setSelectedAnswers(prev => ({
      ...prev,
      [questionId]: newSelections
    }));

    // Save answer to server
    try {
      await api.training.quiz.submitAnswer(assignment._id, {
        attemptId: attempt._id,
        questionId,
        selectedOptionIds: newSelections
      });
    } catch (err) {
      console.error('Error saving answer:', err);
      // Continue anyway - answer is saved locally
    }
  };

  const handleTextResponseBlur = async (questionId, text) => {
    if (!text.trim()) return;

    setTextResponses(prev => ({ ...prev, [questionId]: text }));
    setSelectedAnswers(prev => ({ ...prev, [questionId]: ['__text_response__'] }));

    try {
      await api.training.quiz.submitAnswer(assignment._id, {
        attemptId: attempt._id,
        questionId,
        textResponse: text
      });
    } catch (err) {
      console.error('Error saving text response:', err);
    }
  };

  const handleTaskToggle = async (questionId) => {
    const newValue = !taskCompletions[questionId];
    setTaskCompletions(prev => ({ ...prev, [questionId]: newValue }));

    if (newValue) {
      setSelectedAnswers(prev => ({ ...prev, [questionId]: ['__task_completed__'] }));
    } else {
      setSelectedAnswers(prev => {
        const updated = { ...prev };
        delete updated[questionId];
        return updated;
      });
    }

    try {
      await api.training.quiz.submitAnswer(assignment._id, {
        attemptId: attempt._id,
        questionId,
        taskCompleted: newValue
      });
    } catch (err) {
      console.error('Error saving task completion:', err);
    }
  };

  const handleNext = () => {
    if (currentQuestionIndex < questions.length - 1) {
      setCurrentQuestionIndex(prev => prev + 1);
    }
  };

  const handlePrevious = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex(prev => prev - 1);
    }
  };

  const handleSubmitQuiz = async () => {
    setIsSubmitting(true);
    setError(null);

    try {
      // Save any unsaved text responses before submitting
      const unsavedTextPromises = [];
      for (const q of questions) {
        if (q.questionType === 'explanation' && textResponses[q._id]?.trim() && !selectedAnswers[q._id]) {
          unsavedTextPromises.push(
            api.training.quiz.submitAnswer(assignment._id, {
              attemptId: attempt._id,
              questionId: q._id,
              textResponse: textResponses[q._id]
            })
          );
        }
      }
      if (unsavedTextPromises.length > 0) {
        await Promise.all(unsavedTextPromises);
      }

      const response = await api.training.quiz.complete(assignment._id, attempt._id);
      const data = response.data || response;
      setResult(data);
    } catch (err) {
      console.error('Error submitting quiz:', err);
      setError(errorMessage(err, 'training:trainingQuizModal.failedToSubmitQuiz'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = async () => {
    if (result) {
      onComplete(result);
    } else if (attempt && !result) {
      if (await confirm({ message: t('trainingQuizModal.yourProgressHasBeenSaved'), variant: 'warning' })) {
        onClose();
      }
    } else {
      onClose();
    }
  };

  if (!isOpen) return null;

  const currentQuestion = questions[currentQuestionIndex];
  const currentAnswers = selectedAnswers[currentQuestion?._id] || [];
  // Count answered questions: selectedAnswers tracks MC/TF plus sentinel values for explanation/practical
  // Also count text responses that haven't been blurred yet (still in textResponses but not yet in selectedAnswers)
  const answeredIds = new Set(Object.keys(selectedAnswers));
  Object.keys(textResponses).forEach(qId => { if (textResponses[qId]?.trim()) answeredIds.add(qId); });
  const answeredCount = answeredIds.size;
  const isLastQuestion = currentQuestionIndex === questions.length - 1;
  const timeWarning = timeRemaining !== null && timeRemaining < 60;

  return (
    <ModalOverlay onClick={(e) => e.target === e.currentTarget && !result && handleClose()}>
      <ModalContainer>
        <ModalHeader>
          <ModalTitle>
            <Award size={20} />
            {result ? t('trainingQuizModal.quizResults') : assignment.training?.title}
          </ModalTitle>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            {timeRemaining !== null && !result && (
              <TimerBadge $warning={timeWarning}>
                <Clock size={16} />
                {formatTime(timeRemaining)}
              </TimerBadge>
            )}
            <CloseButton onClick={handleClose}>
              <X size={20} />
            </CloseButton>
          </div>
        </ModalHeader>

        <ModalBody>
          {isLoading ? (
            <LoadingContainer>{t('trainingQuizModal.loadingQuiz')}</LoadingContainer>
          ) : error ? (
            <ErrorMessage>{error}</ErrorMessage>
          ) : showSummary ? (
            <ResultsContainer>
              <ResultIcon $passed={true}>
                <Award size={40} />
              </ResultIcon>
              <ResultTitle>{t('trainingQuizModal.readyToBegin')}</ResultTitle>
              <ResultDetails>
                <ResultStat>
                  <ResultStatValue>{assignment.training?.questions?.length || '?'}</ResultStatValue>
                  <ResultStatLabel>{t('trainingQuizModal.questions')}</ResultStatLabel>
                </ResultStat>
                <ResultStat>
                  <ResultStatValue>{assignment.training?.quiz?.passingScore || 80}%</ResultStatValue>
                  <ResultStatLabel>{t('trainingQuizModal.passingScore')}</ResultStatLabel>
                </ResultStat>
                <ResultStat>
                  <ResultStatValue>{assignment.training?.quiz?.timeLimit ? `${assignment.training.quiz.timeLimit}m` : t('trainingQuizModal.none')}</ResultStatValue>
                  <ResultStatLabel>{t('trainingQuizModal.timeLimit')}</ResultStatLabel>
                </ResultStat>
              </ResultDetails>
              {assignment.attemptCount > 0 && (
                <p style={{ fontSize: '14px', color: '#666', marginBottom: '16px' }}>
                  {t('trainingQuizModal.attemptsUsed', { count: assignment.attemptCount })}
                  {assignment.attemptsRemaining !== null && ` — ${t('trainingQuizModal.attemptsRemaining', { count: assignment.attemptsRemaining })}`}
                </p>
              )}
              <Button onClick={handleStartQuiz} $variant="primary" style={{ marginTop: '16px' }}>
                <Play size={16} /> {t('trainingQuizModal.startQuiz')}
              </Button>
            </ResultsContainer>
          ) : result ? (
            // Results Screen
            <ResultsContainer>
              {result.result?.pendingReview ? (
                <>
                  <ResultIcon $passed={true}>
                    <ClipboardCheck size={40} />
                  </ResultIcon>
                  <ResultTitle>{t('trainingQuizModal.submittedForReview')}</ResultTitle>
                  <p style={{ color: theme.colors.neutral.text.secondary, marginBottom: '16px' }}>
                    {t('trainingQuizModal.yourQuizHasBeenSubmitted')}
                  </p>
                </>
              ) : (
                <>
                  <ResultIcon $passed={result.result?.passed}>
                    {result.result?.passed ? <CheckCircle size={40} /> : <XCircle size={40} />}
                  </ResultIcon>
                  <ResultTitle>
                    {result.result?.passed ? t('trainingQuizModal.congratulations') : t('trainingQuizModal.notQuiteThere')}
                  </ResultTitle>
                  <p style={{ color: theme.colors.neutral.text.secondary, marginBottom: '16px' }}>
                    {result.result?.passed
                      ? t('trainingQuizModal.youPassedTheQuiz')
                      : t('trainingQuizModal.youDidnTPassThis')}
                  </p>
                </>
              )}
              {/* Show encouragement message for failed attempts */}
              {!result.result?.passed && !result.result?.maxAttemptsExhausted && (
                <p style={{ color: theme.colors.neutral.text.secondary, fontSize: '13px', fontStyle: 'italic' }}>
                  {t('trainingQuizModal.tipYourAnswersWonT')}
                </p>
              )}
              <ResultScore $passed={result.result?.passed}>
                {result.result?.percentage}%
              </ResultScore>
              <ResultDetails>
                <ResultStat>
                  <ResultStatValue>{result.result?.score?.correct || 0}</ResultStatValue>
                  <ResultStatLabel>{t('trainingQuizModal.correct')}</ResultStatLabel>
                </ResultStat>
                <ResultStat>
                  <ResultStatValue>{result.result?.score?.incorrect || 0}</ResultStatValue>
                  <ResultStatLabel>{t('trainingQuizModal.incorrect')}</ResultStatLabel>
                </ResultStat>
                <ResultStat>
                  <ResultStatValue>
                    {formatTime(result.result?.timeSpent || 0)}
                  </ResultStatValue>
                  <ResultStatLabel>{t('trainingQuizModal.time')}</ResultStatLabel>
                </ResultStat>
              </ResultDetails>

              {/* Review answers if available */}
              {result.review && result.review.length > 0 && (
                <div style={{ textAlign: 'left', marginTop: '24px' }}>
                  <h4 style={{ marginBottom: '16px' }}>
                    {result.showCorrectAnswers ? t('trainingQuizModal.reviewYourAnswers') : t('trainingQuizModal.questionsYouGotWrong')}
                  </h4>
                  {/* If showCorrectAnswers is false, only show incorrect answers */}
                  {(result.showCorrectAnswers ? result.review : result.review.filter(item => !item.isCorrect)).map((item, index) => (
                    <div key={index} style={{
                      marginBottom: '16px',
                      padding: '16px',
                      background: item.isCorrect ? `${theme.colors.status.success}20` : `${theme.colors.status.error}20`,
                      borderRadius: '8px'
                    }}>
                      <div style={{ fontWeight: '500', marginBottom: '8px' }}>
                        {result.showCorrectAnswers ? `${index + 1}. ` : ''}{item.questionText}
                      </div>
                      <div style={{ fontSize: '14px' }}>
                        <span style={{ color: item.isCorrect ? theme.colors.status.success : theme.colors.status.error }}>
                          {t('trainingQuizModal.yourAnswer', { answer: item.selectedOptions?.join(', ') || t('trainingQuizModal.notAnswered') })}
                        </span>
                        {/* Only show correct answer if showCorrectAnswers is enabled */}
                        {!item.isCorrect && item.correctOptions && item.correctOptions.length > 0 && (
                          <div style={{ color: theme.colors.status.success, marginTop: '4px' }}>
                            {t('trainingQuizModal.correctAnswer', { answer: item.correctOptions.join(', ') })}
                          </div>
                        )}
                      </div>
                      {/* Only show explanation if available (when showCorrectAnswers is enabled) */}
                      {item.explanation && (
                        <ExplanationBox>{item.explanation}</ExplanationBox>
                      )}
                    </div>
                  ))}
                  {/* Show a message if there are no incorrect answers and showCorrectAnswers is false */}
                  {!result.showCorrectAnswers && result.review.filter(item => !item.isCorrect).length === 0 && (
                    <p style={{ color: theme.colors.neutral.text.secondary, fontStyle: 'italic' }}>
                      {t('trainingQuizModal.greatJobYouAnsweredAll')}
                    </p>
                  )}
                  {/* Show a note when correct answers are hidden */}
                  {!result.showCorrectAnswers && result.review.filter(item => !item.isCorrect).length > 0 && (
                    <p style={{ color: theme.colors.neutral.text.secondary, fontStyle: 'italic', marginTop: '16px', fontSize: '13px' }}>
                      {t('trainingQuizModal.noteCorrectAnswersAreNot')}
                    </p>
                  )}
                </div>
              )}
            </ResultsContainer>
          ) : currentQuestion ? (
            // Question Screen
            <>
              <ProgressBar>
                {questions.map((_, index) => (
                  <ProgressStep
                    key={index}
                    $status={
                      index === currentQuestionIndex ? 'current' :
                      selectedAnswers[questions[index]?._id]?.length > 0 ? 'completed' : 'pending'
                    }
                  />
                ))}
              </ProgressBar>

              <QuestionNumber>
                {t('trainingQuizModal.questionOf', { value: currentQuestionIndex + 1, count: questions.length })}
              </QuestionNumber>
              <QuestionText>{currentQuestion.questionText}</QuestionText>

              {currentQuestion.questionType === 'explanation' ? (
                <>
                  <PendingReviewMessage>
                    {t('trainingQuizModal.writeYourResponseBelowThis')}
                  </PendingReviewMessage>
                  <TextResponseArea
                    value={textResponses[currentQuestion._id] || ''}
                    onChange={(e) => setTextResponses(prev => ({ ...prev, [currentQuestion._id]: e.target.value }))}
                    onBlur={(e) => handleTextResponseBlur(currentQuestion._id, e.target.value)}
                    placeholder={t('trainingQuizModal.typeYourResponseHere')}
                    rows={5}
                    maxLength={5000}
                  />
                </>
              ) : currentQuestion.questionType === 'practical' ? (
                <>
                  <PendingReviewMessage>
                    {t('trainingQuizModal.completeTheTaskDescribedAbove')}
                  </PendingReviewMessage>
                  <PracticalTaskContainer
                    $checked={taskCompletions[currentQuestion._id] || false}
                    onClick={() => handleTaskToggle(currentQuestion._id)}
                  >
                    <SimpleCheckbox>
                      <input
                        type="checkbox"
                        checked={taskCompletions[currentQuestion._id] || false}
                        onChange={() => handleTaskToggle(currentQuestion._id)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </SimpleCheckbox>
                    <PracticalTaskLabel>
                      {t('trainingQuizModal.iHaveCompletedThisTask')}
                    </PracticalTaskLabel>
                  </PracticalTaskContainer>
                </>
              ) : (
                <>
                  {isMultiSelectQuestion(currentQuestion) && (
                    <QuestionHint>
                      <CheckCircle size={14} />
                      {t('trainingQuizModal.selectAllThatApply')}
                    </QuestionHint>
                  )}

                  <OptionsContainer>
                    {currentQuestion.options?.map((option, index) => {
                      const isSelected = currentAnswers.includes(option._id);
                      const letter = String.fromCharCode(65 + index); // A, B, C, D...
                      const isMultiSelect = isMultiSelectQuestion(currentQuestion);

                      return (
                        <OptionButton
                          key={option._id}
                          $selected={isSelected}
                          onClick={() => handleSelectAnswer(currentQuestion._id, option._id)}
                        >
                          <OptionIndicator $selected={isSelected} $isMultiSelect={isMultiSelect}>
                            {isSelected ? <CheckCircle size={14} /> : letter}
                          </OptionIndicator>
                          <OptionText>{option.text}</OptionText>
                        </OptionButton>
                      );
                    })}
                  </OptionsContainer>
                </>
              )}
            </>
          ) : (
            <ErrorMessage>{t('trainingQuizModal.noQuestionsAvailable')}</ErrorMessage>
          )}
        </ModalBody>

        {!isLoading && !error && !result && !showSummary && (
          <ModalFooter>
            <FooterInfo>
              {t('trainingQuizModal.ofAnswered', { answeredCount, count: questions.length })}
            </FooterInfo>
            <FooterActions>
              <Button
                onClick={handlePrevious}
                disabled={currentQuestionIndex === 0}
                $variant="secondary"
              >
                <ChevronLeft size={16} />
                {t('trainingQuizModal.previous')}
              </Button>

              {isLastQuestion ? (
                <Button
                  onClick={handleSubmitQuiz}
                  disabled={isSubmitting || answeredCount < questions.length}
                  $variant="primary"
                >
                  {isSubmitting ? (
                    <>
                      <Spin><RefreshCw size={16} /></Spin>
                      {t('trainingQuizModal.submitting')}
                    </>
                  ) : (
                    <>
                      {t('trainingQuizModal.submitQuiz')}
                      <CheckCircle size={16} />
                    </>
                  )}
                </Button>
              ) : (
                <Button onClick={handleNext} $variant="primary">
                  {t('trainingQuizModal.next')}
                  <ChevronRight size={16} />
                </Button>
              )}
            </FooterActions>
          </ModalFooter>
        )}

        {result && (
          <ModalFooter>
            <div />
            <Button onClick={handleClose} $variant="primary">
              {result.result?.pendingReview ? t('trainingQuizModal.close') : result.result?.passed ? t('trainingQuizModal.continue') : t('trainingQuizModal.close')}
            </Button>
          </ModalFooter>
        )}
      </ModalContainer>
    </ModalOverlay>
  );
}

TrainingQuizModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  assignment: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    training: PropTypes.shape({
      title: PropTypes.string,
      questions: PropTypes.array,
      quiz: PropTypes.shape({
        enabled: PropTypes.bool,
        passingScore: PropTypes.number,
        timeLimit: PropTypes.number
      })
    }),
    attemptCount: PropTypes.number,
    // null when the attempts are not limited
    attemptsRemaining: PropTypes.number
  }),
  onComplete: PropTypes.func.isRequired
};

export default TrainingQuizModal;
