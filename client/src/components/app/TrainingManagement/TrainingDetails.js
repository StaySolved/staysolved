// client/src/components/app/TrainingManagement/TrainingDetails.js
// View training content and take quiz

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import DOMPurify from 'dompurify';
import {
  ArrowLeft,
  Clock,
  CheckCircle,
  AlertTriangle,
  Play,
  Award,
  FileText,
  ExternalLink,
  RefreshCw,
  Repeat,
  History,
  Calendar
} from 'lucide-react';
import { api } from '../../../utils/apiClient';
import {
  PageContainer,
  Content,
  ErrorMessage,
  DashboardContainer,
  Badge,
  LoadingContainer,
  Button,
  PageHeader,
  Card,
  CardHeader,
  CardContent,
  CardTitle,
  ProgressBarContainer,
  ProgressBarFill,
  IconButton,
  MessageBanner,
  InfoBox,
  Spin
} from '../common';
import TrainingQuizModal from './TrainingQuizModal';

// Import shared Training helpers
import {
  getCategoryVariant,
  getYouTubeEmbedUrl,
  getVimeoEmbedUrl,
  formatDate,
  formatDueDate
} from './trainingHelpers';
import { errorMessage } from '../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================
// Only TrainingDetails-specific styles

const ContentLayout = styled.div`
  display: grid;
  grid-template-columns: 1fr 320px;
  gap: ${({ theme }) => theme.spacing[6]};
  margin-top: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.lg}) {
    grid-template-columns: 1fr;
  }
`;

const MainContent = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
`;

const Sidebar = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.lg}) {
    order: -1;
  }
`;

const TrainingHeader = styled.div`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[4]};
`;

const TrainingInfo = styled.div`
  flex: 1;
`;

const TrainingTitle = styled.h1`
  font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
`;

const TrainingMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};
  align-items: center;
`;

const MetaItem = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const Description = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  line-height: 1.6;
  margin: ${({ theme }) => theme.spacing[4]} 0 0 0;
`;

const ContentWrapper = styled.div`
  min-height: 400px;
  display: flex;
  flex-direction: column;
`;

const VideoContainer = styled.div`
  position: relative;
  width: 100%;
  padding-bottom: 56.25%; /* 16:9 aspect ratio */
  background-color: ${({ theme }) => theme.colors.neutral.background.dark};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  overflow: hidden;

  iframe {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    border: none;
  }
`;

const DocumentPreview = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[8]};
  background-color: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  text-align: center;
`;

const DocumentIcon = styled.div`
  width: 80px;
  height: 80px;
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  background-color: ${({ theme }) => theme.colors.primary.light}20;
  color: ${({ theme }) => theme.colors.primary.text};
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const RichContent = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  line-height: 1.7;
  color: ${({ theme }) => theme.colors.neutral.text.primary};

  h1, h2, h3, h4, h5, h6 {
    margin-top: ${({ theme }) => theme.spacing[4]};
    margin-bottom: ${({ theme }) => theme.spacing[2]};
  }

  p {
    margin-bottom: ${({ theme }) => theme.spacing[3]};
  }

  ul, ol {
    margin-bottom: ${({ theme }) => theme.spacing[3]};
    padding-left: ${({ theme }) => theme.spacing[6]};
  }

  li {
    margin-bottom: ${({ theme }) => theme.spacing[1]};
  }
`;

const ExternalLinkButton = styled.a`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
  background-color: ${({ theme }) => theme.colors.primary.main};
  color: white;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  text-decoration: none;
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  transition: all ${({ theme }) => theme.transitions.base};
  margin-top: ${({ theme }) => theme.spacing[4]};

  &:hover {
    background-color: ${({ theme }) => theme.colors.primary.dark};
  }
`;

const ProgressSection = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  &:last-child {
    margin-bottom: 0;
  }
`;

const ProgressLabel = styled.div`
  display: flex;
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

// Styled progress bar with variant-based coloring
const StyledProgressFill = styled(ProgressBarFill)`
  background-color: ${({ theme, $variant }) => {
    if ($variant === 'success') return theme.colors.status.success;
    if ($variant === 'warning') return theme.colors.status.warning;
    return theme.colors.primary.main;
  }};
`;

const ActionCard = styled(Card)`
  border: 2px solid ${({ theme, $highlight }) => 
    $highlight ? theme.colors.primary.main : 'transparent'};
`;

const AttemptInfo = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

// Status-colored icon wrapper (replaces hardcoded hex color= props on icons)
const StatusIcon = styled.span`
  display: inline-flex;
  color: ${({ theme, $status }) => {
    if ($status === 'success') return theme.colors.status.success;
    if ($status === 'warning') return theme.colors.status.warning;
    if ($status === 'error') return theme.colors.status.error;
    return theme.colors.neutral.text.secondary;
  }};
`;

const SecondaryText = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const SmallSecondaryText = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ==================== RECURRENCE STYLED COMPONENTS ====================

const RecurrenceCard = styled(Card)`
  border: 1px solid ${({ theme }) => theme.colors.primary.light}30;
  background: ${({ theme }) => theme.colors.primary.light}05;
`;

const RecurrenceInfo = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const RecurrenceRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const RecurrenceLabel = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const RecurrenceValue = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const CompletionHistoryList = styled.div`
  margin-top: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const CompletionHistoryItem = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[2]} 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  &:last-child {
    border-bottom: none;
  }
`;

const CycleNumber = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background-color: ${({ theme, $passed }) => 
    $passed ? theme.colors.status.success + '20' : theme.colors.status.error + '20'};
  color: ${({ theme, $passed }) => 
    $passed ? theme.colors.status.success : theme.colors.status.error};
  font-size: 10px;
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  margin-right: ${({ theme }) => theme.spacing[2]};
`;

// ==================== MAIN COMPONENT ====================

function TrainingDetails({ assignmentId, user }) {
  const { t } = useTranslation('training');
  const navigate = useNavigate();
  const [assignment, setAssignment] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showQuizModal, setShowQuizModal] = useState(false);
  const [isMarkingViewed, setIsMarkingViewed] = useState(false);

  const fetchAssignment = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await api.training.assignments.getById(assignmentId);
      setAssignment(response.data?.assignment || response.assignment);
    } catch (err) {
      console.error('Error fetching assignment:', err);
      setError(errorMessage(err, 'training:trainingDetails.failedToLoadTraining'));
    } finally {
      setIsLoading(false);
    }
  }, [assignmentId]);

  useEffect(() => {
    if (assignmentId) {
      fetchAssignment();
    }
  }, [assignmentId, fetchAssignment]);

  const handleMarkContentViewed = async () => {
    if (assignment?.progress?.contentViewed) return;
    
    setIsMarkingViewed(true);
    try {
      await api.training.assignments.updateProgress(assignmentId, { 
        contentViewed: true 
      });
      fetchAssignment();
    } catch (err) {
      console.error('Error marking content as viewed:', err);
    } finally {
      setIsMarkingViewed(false);
    }
  };

  const handleQuizComplete = (result) => {
    setShowQuizModal(false);
    fetchAssignment();
  };

  const goBack = () => {
    navigate('/training');
  };

  if (isLoading) {
    return (
      <PageContainer>
        <Content>
          <LoadingContainer>{t('trainingDetails.loadingTraining')}</LoadingContainer>
        </Content>
      </PageContainer>
    );
  }

  if (error || !assignment) {
    return (
      <PageContainer>
        <Content>
          <DashboardContainer>
            <ErrorMessage>{error || t('trainingDetails.trainingNotFound')}</ErrorMessage>
            <Button onClick={goBack}>
              <ArrowLeft size={16} />
              {t('trainingDetails.backToTrainingDashboard')}
            </Button>
          </DashboardContainer>
        </Content>
      </PageContainer>
    );
  }

  const training = assignment.training;
  const progress = assignment.progress || {};
  const isCompleted = assignment.status === 'completed';
  const hasQuiz = training?.quiz?.enabled;
  const canTakeQuiz = progress.contentViewed && hasQuiz && !isCompleted;
  
  // Calculate progress percentage
  let progressPercent = 0;
  if (isCompleted) {
    progressPercent = 100;
  } else if (progress.quizStarted) {
    progressPercent = 75;
  } else if (progress.contentViewed) {
    progressPercent = hasQuiz ? 50 : 100;
  }

  // Normalize content into sections array (supports both new sections and legacy format)
  const sections = (() => {
    if (training?.sections?.length > 0) {
      return [...training.sections].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
    if (training?.type && training?.content) {
      return [{ type: training.type, content: training.content, order: 0 }];
    }
    return [];
  })();

  // Helper to get video embed URL for a section
  const getSectionVideoEmbedUrl = (section) => {
    if (section.type !== 'video' || !section.content?.videoUrl) return null;
    const platform = section.content.videoPlatform;
    if (platform === 'youtube') return getYouTubeEmbedUrl(section.content.videoUrl);
    if (platform === 'vimeo') return getVimeoEmbedUrl(section.content.videoUrl);
    return section.content.videoUrl;
  };

  // The server's security policy lets only these two players into the page (frameSrc in
  // server/app.js); a video anywhere else is a link
  const playsHere = (url) => /^https:\/\/(www\.youtube\.com\/embed|player\.vimeo\.com\/video)\//.test(url);

  return (
    <PageContainer>
      <Content>
        <DashboardContainer>
          <PageHeader>
            <IconButton $variant="outline" onClick={goBack}>
              <ArrowLeft size={16} />
              {t('trainingDetails.backToTraining')}
            </IconButton>
          </PageHeader>

          <ContentLayout>
            <MainContent>
              {/* Training Info Card */}
              <Card>
                <CardContent>
                  <TrainingHeader>
                    <TrainingInfo>
                      <TrainingTitle>{training?.title}</TrainingTitle>
                      <TrainingMeta>
                        <Badge $variant={getCategoryVariant(training?.category)}>
                          {training?.category}
                        </Badge>
                        <MetaItem>
                          <Clock size={14} />
                          {t('trainingDetails.min', { estimatedDuration: training?.estimatedDuration })}
                        </MetaItem>
                        {hasQuiz && (
                          <MetaItem>
                            <Award size={14} />
                            {t('trainingDetails.quizRequiredToPass', { passingScore: training?.quiz?.passingScore })}
                          </MetaItem>
                        )}
                      </TrainingMeta>
                      <Description>{training?.description}</Description>
                    </TrainingInfo>
                  </TrainingHeader>
                </CardContent>
              </Card>

              {/* Content Card */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    {t('trainingDetails.trainingContent')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ContentWrapper>
                    {sections.map((section, index) => {
                      const embedUrl = getSectionVideoEmbedUrl(section);
                      return (
                        <React.Fragment key={section._id || index}>
                          {section.title && sections.length > 1 && (
                            <h3 style={{ margin: index > 0 ? '24px 0 12px' : '0 0 12px' }}>{section.title}</h3>
                          )}

                          {section.type === 'video' && embedUrl && playsHere(embedUrl) && (
                            <VideoContainer>
                              {/* (YouTube refuses to play for a page that doesn't say where it is) */}
                              <iframe
                                src={embedUrl}
                                title={section.title || training.title}
                                referrerPolicy="strict-origin-when-cross-origin"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                              />
                            </VideoContainer>
                          )}

                          {section.type === 'video' && embedUrl && !playsHere(embedUrl) && (
                            <ExternalLinkButton href={embedUrl} target="_blank" rel="noopener noreferrer">
                              <ExternalLink size={16} />
                              {t('trainingDetails.openExternalTraining')}
                            </ExternalLinkButton>
                          )}

                          {section.type === 'document' && section.content?.document && (
                            <DocumentPreview>
                              <DocumentIcon>
                                <FileText size={40} />
                              </DocumentIcon>
                              <h3>{section.content.document.originalName}</h3>
                              <p>{t('trainingDetails.clickBelowToViewOr')}</p>
                              <ExternalLinkButton
                                href={section.content.document.url}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <ExternalLink size={16} />
                                {t('trainingDetails.openDocument')}
                              </ExternalLinkButton>
                            </DocumentPreview>
                          )}

                          {section.type === 'link' && section.content?.externalLink && (
                            <DocumentPreview>
                              <DocumentIcon>
                                <ExternalLink size={40} />
                              </DocumentIcon>
                              <h3>{section.title || t('trainingDetails.externalTrainingResource')}</h3>
                              <p>{t('trainingDetails.thisTrainingIsHostedOn')}</p>
                              <ExternalLinkButton
                                href={section.content.externalLink}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <ExternalLink size={16} />
                                {t('trainingDetails.openExternalTraining')}
                              </ExternalLinkButton>
                            </DocumentPreview>
                          )}

                          {section.type === 'in-app' && section.content?.richContent && (
                            <RichContent
                              dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(section.content.richContent) }}
                            />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </ContentWrapper>

                  {/* Mark as Viewed Button — sticky so it's always visible on long content */}
                  {!progress.contentViewed && (
                    <div style={{ position: 'sticky', bottom: '16px', zIndex: 10, marginTop: '24px' }}>
                      <Button
                        onClick={handleMarkContentViewed}
                        disabled={isMarkingViewed}
                        style={{ width: '100%', justifyContent: 'center', boxShadow: '0 -2px 8px rgba(0,0,0,0.1)' }}
                      >
                        {isMarkingViewed ? (
                          <>
                            <Spin><RefreshCw size={16} /></Spin>
                            {t('trainingDetails.markingAsViewed')}
                          </>
                        ) : (
                          <>
                            <CheckCircle size={16} />
                            {t('trainingDetails.markContentAsViewed')}
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </MainContent>

            <Sidebar>
              {/* Status Alert */}
              {isCompleted && (
                <MessageBanner $variant="success">
                  <CheckCircle size={20} />
                  <div>
                    <strong>{t('trainingDetails.trainingCompleted')}</strong>
                    {assignment.latestAttempt && (
                      <div>{t('trainingDetails.score', { percentage: assignment.latestAttempt.percentage })}</div>
                    )}
                  </div>
                </MessageBanner>
              )}

              {assignment.isOverdue && !isCompleted && (
                <MessageBanner $variant="error">
                  <AlertTriangle size={20} />
                  <div>
                    <strong>{t('trainingDetails.overdue')}</strong>
                    <div>{t('trainingDetails.thisTrainingIs', { date: formatDueDate(assignment.dueDate, assignment.daysUntilDue) })}</div>
                  </div>
                </MessageBanner>
              )}

              {/* Progress Card */}
              <Card>
                <CardHeader>
                  <CardTitle>{t('trainingDetails.yourProgress')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ProgressSection>
                    <ProgressLabel>
                      <span>{t('trainingDetails.overallProgress')}</span>
                      <span>{progressPercent}%</span>
                    </ProgressLabel>
                    <ProgressBarContainer style={{ height: '8px' }}>
                      <StyledProgressFill 
                        $percentage={progressPercent} 
                        $variant={isCompleted ? 'success' : 'primary'}
                      />
                    </ProgressBarContainer>
                  </ProgressSection>

                  <ProgressSection>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <StatusIcon $status={progress.contentViewed ? 'success' : 'warning'}>
                        {progress.contentViewed ? <CheckCircle size={16} /> : <Clock size={16} />}
                      </StatusIcon>
                      <span>{t(progress.contentViewed ? 'trainingDetails.contentViewed' : 'trainingDetails.contentNotViewed')}</span>
                    </div>
                  </ProgressSection>

                  {hasQuiz && (
                    <ProgressSection>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <StatusIcon $status={isCompleted ? 'success' : progress.quizStarted ? 'warning' : 'neutral'}>
                          {isCompleted ? <CheckCircle size={16} /> : <Clock size={16} />}
                        </StatusIcon>
                        <span>
                          {t(isCompleted ? 'trainingDetails.quizPassed' : progress.quizStarted ? 'trainingDetails.quizInProgress' : 'trainingDetails.quizNotStarted')}
                        </span>
                      </div>
                    </ProgressSection>
                  )}
                </CardContent>
              </Card>

              {/* Quiz Action Card */}
              {hasQuiz && (
                <ActionCard $highlight={canTakeQuiz}>
                  <CardHeader>
                    <CardTitle>
                      <Award size={20} />
                      {t('trainingDetails.quiz')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {!progress.contentViewed ? (
                      <SecondaryText as="p" style={{ marginBottom: '16px' }}>
                        {t('trainingDetails.completeViewingTheTrainingContent')}
                      </SecondaryText>
                    ) : isCompleted ? (
                      <>
                        <MessageBanner $variant="success" style={{ marginBottom: '0' }}>
                          <CheckCircle size={20} />
                          <div>
                            <strong>{t('trainingDetails.quizPassed')}</strong>
                            <div>{t('trainingDetails.score', { percentage: assignment.latestAttempt?.percentage })}</div>
                          </div>
                        </MessageBanner>
                      </>
                    ) : (
                      <>
                        <SecondaryText as="p" style={{ marginBottom: '16px' }}>
                          {t('trainingDetails.quizSummary', { count: training.questions?.length || 0, pct: training.quiz.passingScore })}
                          {training.quiz.timeLimit > 0 && ` • ${t('trainingDetails.timeLimit', { minutes: training.quiz.timeLimit })}`}
                        </SecondaryText>
                        <Button onClick={() => setShowQuizModal(true)} style={{ width: '100%', justifyContent: 'center' }}>
                          <Play size={16} />
                          {progress.quizStarted ? t('trainingDetails.continueQuiz') : t('trainingDetails.startQuiz')}
                        </Button>
                      </>
                    )}

                    {assignment.attemptCount > 0 && (
                      <AttemptInfo>
                        {t('trainingDetails.attempts', { attemptCount: assignment.attemptCount })}
                        {assignment.attemptsRemaining !== null && (
                          <> {t('trainingDetails.remaining', { value: assignment.attemptCount + assignment.attemptsRemaining })}</>
                        )}
                      </AttemptInfo>
                    )}
                  </CardContent>
                </ActionCard>
              )}

              {/* Due Date Card */}
              {assignment.dueDate && !isCompleted && (
                <Card>
                  <CardContent>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <StatusIcon $status={assignment.isOverdue ? 'error' : 'warning'}>
                        <AlertTriangle size={16} />
                      </StatusIcon>
                      <span>
                        {formatDueDate(assignment.dueDate, assignment.daysUntilDue)}
                      </span>
                    </div>
                    <SmallSecondaryText style={{ marginTop: '8px', fontSize: '14px' }}>
                      {formatDate(assignment.dueDate)}
                    </SmallSecondaryText>
                  </CardContent>
                </Card>
              )}

              {/* Recurrence Info Card */}
              {assignment.recurrence?.isRecurring && (
                <RecurrenceCard>
                  <CardHeader>
                    <CardTitle>
                      <Repeat size={20} />
                      {t('trainingDetails.recurringTraining')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <RecurrenceInfo>
                      <RecurrenceRow>
                        <RecurrenceLabel>
                          <RefreshCw size={14} />
                          {t('trainingDetails.frequency')}
                        </RecurrenceLabel>
                        <Badge $variant="info">
                          {assignment.recurrence.frequencyLabel || assignment.recurrence.frequency}
                        </Badge>
                      </RecurrenceRow>

                      <RecurrenceRow>
                        <RecurrenceLabel>
                          <History size={14} />
                          {t('trainingDetails.currentCycle')}
                        </RecurrenceLabel>
                        <RecurrenceValue>
                          {t('trainingDetails.cycle', { currentCycle: assignment.recurrence.currentCycle })}
                        </RecurrenceValue>
                      </RecurrenceRow>

                      {assignment.recurrence.totalCompletions > 0 && (
                        <RecurrenceRow>
                          <RecurrenceLabel>
                            <CheckCircle size={14} />
                            {t('trainingDetails.pastCompletions')}
                          </RecurrenceLabel>
                          <RecurrenceValue>
                            {assignment.recurrence.totalCompletions}
                          </RecurrenceValue>
                        </RecurrenceRow>
                      )}

                      {assignment.recurrence.endDate && (
                        <RecurrenceRow>
                          <RecurrenceLabel>
                            <Calendar size={14} />
                            {t('trainingDetails.endsOn')}
                          </RecurrenceLabel>
                          <RecurrenceValue>
                            {formatDate(assignment.recurrence.endDate)}
                          </RecurrenceValue>
                        </RecurrenceRow>
                      )}
                    </RecurrenceInfo>

                    {/* Completion History */}
                    {assignment.completionHistory && assignment.completionHistory.length > 0 && (
                      <CompletionHistoryList>
                        <SmallSecondaryText style={{ fontWeight: '600', marginBottom: '8px' }}>
                          {t('trainingDetails.completionHistory')}
                        </SmallSecondaryText>
                        {assignment.completionHistory.slice(-5).reverse().map((completion, index) => (
                          <CompletionHistoryItem key={completion._id || index}>
                            <div style={{ display: 'flex', alignItems: 'center' }}>
                              <CycleNumber $passed={completion.passed}>
                                {completion.cycleNumber}
                              </CycleNumber>
                              <SecondaryText>
                                {formatDate(completion.completedAt)}
                              </SecondaryText>
                            </div>
                            <div>
                              <Badge $variant={completion.passed ? 'success' : 'error'} style={{ fontSize: '10px' }}>
                                {completion.percentage}% {completion.passed ? t('trainingDetails.passed') : t('trainingDetails.failed')}
                              </Badge>
                            </div>
                          </CompletionHistoryItem>
                        ))}
                        {assignment.completionHistory.length > 5 && (
                          <SmallSecondaryText style={{ marginTop: '8px', textAlign: 'center', fontSize: '11px' }}>
                            {t('trainingDetails.moreCompletions', { value: assignment.completionHistory.length - 5 })}
                          </SmallSecondaryText>
                        )}
                      </CompletionHistoryList>
                    )}

                    {/* Info about recurrence */}
                    <InfoBox $variant="info" style={{ marginTop: '12px', fontSize: '11px' }}>
                      {isCompleted
                        ? t('trainingDetails.thisCycleIsCompleteYou')
                        : t('trainingDetails.thisTrainingRecursAutomaticallyAfter')}
                    </InfoBox>
                  </CardContent>
                </RecurrenceCard>
              )}
            </Sidebar>
          </ContentLayout>

          {/* Quiz Modal */}
          {showQuizModal && (
            <TrainingQuizModal
              isOpen={showQuizModal}
              onClose={() => setShowQuizModal(false)}
              assignment={assignment}
              onComplete={handleQuizComplete}
            />
          )}
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

TrainingDetails.propTypes = {
  assignmentId: PropTypes.string.isRequired,
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.array
  })
};

export default TrainingDetails;
