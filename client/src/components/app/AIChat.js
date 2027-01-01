import React, { useState, useEffect, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import ReactMarkdown from 'react-markdown';
import { api, ApiError } from '../../utils/apiClient';
import { useSSEChat } from '../../hooks/useSSEChat';
import {
  Button,
  ErrorMessage,
  Input,
  DashboardContainer,
  DashboardSection,
  MainContent,
  ListContainer,
  ListItemCard,
  SectionHeader,
  DashboardSectionTitle,
  SecondaryText,
  LoadingContainer,
  InlineSpinner,
  MessageBanner,
  FormActions,
  PageTitle,
  StatValue,
  PageContainer,
  Content
} from './common/index';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import validationRules from '../../utils/validationRules';
import {
  MessageCircle,
  Lightbulb,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Clock,
  BarChart3,
  Settings,
  DollarSign,
  Menu,
  ChevronUp,
  ChevronDown
} from 'lucide-react';
import { hasPermission } from '../../utils/permissions';
import MerlinSettingsPanel from './MerlinSettingsPanel';
import {
  BOT_CONFIG,
  UI_TEXT,
  ERROR_MESSAGES,
  INSIGHT_TYPES,
  ALERT_SEVERITY,
  SEVERITY_COLORS,
  THRESHOLDS,
  REFRESH_INSIGHTS_INTENTS,
  DEFAULT_INSIGHTS,
  getFormattedWelcomeMessage
} from '../../utils/aiChatConstants';
import ConversationSidebar from './AIChat/ConversationSidebar';
import MessageBubble from './AIChat/MessageBubble';
import ToolResultCard from './AIChat/ToolResultCard';
import ProposalCard from './AIChat/ProposalCard';
import CostDashboard from './AIChat/CostDashboard';
import RecordedMerlin from './AIChat/RecordedMerlin';
import { usePlantSettings } from '../../hooks';
import { errorMessage } from '../../i18n/errors';

// ============================================================================
// Chat-specific styled components
// ============================================================================

const ChatContent = styled.div`
  max-width: 1400px;
  width: 100%;
  height: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: 0;
  border-left: none;
  border-right: none;
  box-shadow: ${({ theme }) => theme.shadows.sm};
  overflow: hidden;
  flex: 1;
  min-height: 0;

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    flex-direction: row;
    border-radius: ${({ theme }) => theme.borderRadius.base};
    border-left: 1px solid ${({ theme }) => theme.colors.neutral.border};
    border-right: 1px solid ${({ theme }) => theme.colors.neutral.border};
  }
`;

const MainChatArea = styled.div`
  flex: 2;
  display: flex;
  flex-direction: column;
  min-height: 0;
`;

const InsightsPanel = styled.div`
  flex: 1;
  background-color: ${({ theme }) => theme.colors.neutral.background};
  overflow-y: auto;

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    max-width: 400px;
    border-left: 1px solid ${({ theme }) => theme.colors.neutral.border};
  }
`;

const InsightsPanelHeader = styled(SectionHeader)`
  padding: 12px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  margin: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

const IconButton = styled.button`
  display: flex;
  align-items: center;
  border: none;
  background: none;
  cursor: pointer;
  color: ${({ theme, $active }) =>
    $active ? theme.colors.primary.text : theme.colors.neutral.text.secondary};
  padding: 4px;
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  transition: all ${({ theme }) => theme.transitions.fast};

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
    background: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

const IconButtonGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
`;

const ScrollableMessages = styled(MainContent)`
  background-color: ${({ theme }) => theme.colors.neutral.background};
  padding: ${({ theme }) => theme.spacing[2]};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    padding: ${({ theme }) => theme.spacing[4]};
  }

  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.neutral.border};
    border-radius: 3px;
  }
`;

const WelcomeMessage = styled.li`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  border-left: 3px solid ${({ theme }) => theme.colors.secondary.main};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    padding: ${({ theme }) => theme.spacing[4]};
  }
`;

const WelcomeAuthor = styled.strong`
  color: ${({ theme }) => theme.colors.secondary.main};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const ChatInputArea = styled(DashboardSection)`
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: 0;
  box-shadow: none;
  margin: 0;
`;

const ChatFormActions = styled(FormActions)`
  flex-direction: row !important;
  align-items: stretch;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const MobileToolbar = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  background: ${({ theme }) => theme.colors.neutral.background.light};

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    display: none;
  }
`;

const MobileToolbarButton = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ $active, theme }) =>
    $active ? theme.colors.primary.main + '10' : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.primary.text : theme.colors.neutral.text.secondary};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  transition: all ${({ theme }) => theme.transitions.fast};

  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

const InsightsPanelMobileWrapper = styled.div`
  max-height: ${({ $expanded }) => ($expanded ? '400px' : '0')};
  overflow-y: ${({ $expanded }) => ($expanded ? 'auto' : 'hidden')};
  transition: max-height 0.3s ease;
  border-top: ${({ $expanded, theme }) =>
    $expanded ? `1px solid ${theme.colors.neutral.border}` : 'none'};

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    display: none;
  }
`;

const DesktopOnlyPanel = styled.div`
  display: none;

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    display: contents;
  }
`;

const StreamingMarkdown = styled.div`
  line-height: 1.6;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};

  p { margin: 0 0 ${({ theme }) => theme.spacing[2]} 0; &:last-child { margin-bottom: 0; } }
  h1, h2, h3 { margin: ${({ theme }) => theme.spacing[2]} 0 ${({ theme }) => theme.spacing[1]} 0; font-weight: ${({ theme }) => theme.typography.fontWeights.semibold}; &:first-child { margin-top: 0; } }
  ul, ol { margin: ${({ theme }) => theme.spacing[1]} 0; padding-left: ${({ theme }) => theme.spacing[5]}; }
  li { margin-bottom: ${({ theme }) => theme.spacing[1]}; }
  strong { font-weight: ${({ theme }) => theme.typography.fontWeights.semibold}; }
  code { background: ${({ theme }) => theme.colors.neutral.background.main}; padding: 1px 4px; border-radius: 3px; font-size: 0.9em; }
`;

const BlinkingCursor = styled.span`
  display: inline-block;
  width: 2px;
  height: 1em;
  background-color: ${({ theme }) => theme.colors.primary.main};
  margin-left: 2px;
  vertical-align: text-bottom;
  animation: blink 1s step-end infinite;

  @keyframes blink {
    50% { opacity: 0; }
  }
`;

const StreamStatus = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ============================================================================
// Variant mapping
// ============================================================================

const INSIGHT_TO_STAT_VARIANT = {
  [INSIGHT_TYPES.URGENT]: 'error',
  [INSIGHT_TYPES.WARNING]: 'warning',
  [INSIGHT_TYPES.SUCCESS]: 'success',
  [INSIGHT_TYPES.PERFORMANCE]: 'info',
  [INSIGHT_TYPES.INFO]: 'info'
};

// ============================================================================
// Component
// ============================================================================

function SimplifiedAIChat({ user }) {
  const { t } = useTranslation('merlin');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [insights, setInsights] = useState(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCostDashboard, setShowCostDashboard] = useState(false);
  const [currentConversationId, setCurrentConversationId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [insightsExpanded, setInsightsExpanded] = useState(false);
  const messagesEndRef = useRef(null);

  // Streaming state
  const [streamingText, setStreamingText] = useState('');
  const [streamPhase, setStreamPhase] = useState(null); // 'status' | 'tokens' | null
  const [streamStatus, setStreamStatus] = useState('');
  const [streamingToolResults, setStreamingToolResults] = useState([]);
  const [streamingProposals, setStreamingProposals] = useState([]);
  const streamingTextRef = useRef('');

  const { parseSSEStream } = useSSEChat();

  // Superadmin permissions
  const canManageKnowledge = hasPermission(user, 'MANAGE_AI_CHAT');

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingText, streamStatus]);

  useEffect(() => {
    fetchInsights();
  }, []);

  const fetchInsights = async () => {
    setInsightsLoading(true);
    try {
      const response = await api.ai.getInsightsSummary();
      setInsights(response.data);
    } catch (err) {
      console.error('Failed to fetch insights:', err);
      setInsights(DEFAULT_INSIGHTS);
    } finally {
      setInsightsLoading(false);
    }
  };

  const handleInputChange = (e) => {
    setInput(e.target.value);
    setError('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const sendMessage = async () => {
    const validationError = validationRules.chatMessage(input);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!input.trim() || isLoading) return;

    const trimmedInput = input.trim();
    const userMessage = {
      id: Date.now(),
      text: trimmedInput,
      isUser: true
    };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput('');
    setError('');
    setIsLoading(true);

    // Reset streaming state
    setStreamingText('');
    streamingTextRef.current = '';
    setStreamPhase('status');
    setStreamStatus(t('aIChat.analyzing'));
    setStreamingToolResults([]);
    setStreamingProposals([]);

    try {
      // Create conversation on first message if none exists
      let convId = currentConversationId;
      if (!convId) {
        try {
          const convResponse = await api.ai.conversations.create();
          convId = convResponse.data._id;
          setCurrentConversationId(convId);
        } catch (convErr) {
          console.warn('Conversation creation failed, using stateless mode:', convErr);
        }
      }

      const response = await api.ai.chatStream(trimmedInput, {
        conversationId: convId
      });

      if (!response.ok) {
        throw new Error(`Stream request failed with status ${response.status}`);
      }

      const toolResultsRef = { current: [] };
      const proposalsRef = { current: [] };
      let agentMetadata = null;

      await parseSSEStream(response, {
        status: (data) => {
          setStreamStatus(data.message);
          setStreamPhase('status');
        },
        token: (data) => {
          streamingTextRef.current += data.text;
          setStreamingText(streamingTextRef.current);
          setStreamPhase('tokens');
        },
        tool_result: (data) => {
          toolResultsRef.current.push(data);
          setStreamingToolResults([...toolResultsRef.current]);
        },
        proposal: (data) => {
          proposalsRef.current.push(data);
          setStreamingProposals([...proposalsRef.current]);
        },
        agent_metadata: (data) => {
          agentMetadata = data;
        },
        done: (data) => {
          // Finalize: add complete message to messages array
          setMessages(prev => [...prev, {
            id: Date.now(),
            text: data.fullText || streamingTextRef.current || ERROR_MESSAGES.NO_RESPONSE,
            isUser: false,
            toolResults: data.context?.toolResults || toolResultsRef.current,
            proposals: data.context?.proposals || proposalsRef.current,
            agentMetadata: data.context?.agentMetadata || agentMetadata
          }]);

          // Clear streaming state
          setStreamingText('');
          streamingTextRef.current = '';
          setStreamPhase(null);
          setStreamStatus('');
          setStreamingToolResults([]);
          setStreamingProposals([]);

          // Refresh insights if relevant
          if (REFRESH_INSIGHTS_INTENTS.includes(data.context?.intent)) {
            fetchInsights();
          }
        },
        error: (data) => {
          setMessages(prev => [...prev, {
            id: Date.now(),
            text: errorMessage(data, 'merlin:constants.iMHavingTroubleResponding'),
            isUser: false,
            isError: true
          }]);
          setStreamPhase(null);
          setStreamStatus('');
          setStreamingText('');
          streamingTextRef.current = '';
          setStreamingToolResults([]);
          setStreamingProposals([]);
        }
      });
    } catch (err) {
      console.error('Chat stream error:', err);

      setMessages(prev => [...prev, {
        id: Date.now(),
        text: err instanceof ApiError
          ? err.message
          : ERROR_MESSAGES.GENERIC_ERROR,
        isUser: false,
        isError: true
      }]);
    } finally {
      setIsLoading(false);
      setStreamPhase(null);
      setStreamStatus('');
    }
  };

  // Conversation sidebar handlers
  const handleSelectConversation = useCallback(async (conversationId) => {
    if (conversationId === currentConversationId) return;

    setCurrentConversationId(conversationId);
    setMessages([]);
    setIsLoading(true);

    try {
      const response = await api.ai.conversations.getMessages(conversationId, { limit: 50 });
      const loadedMessages = (response.data.messages || []).map((msg, idx) => ({
        id: msg._id || `loaded-${idx}`,
        text: msg.content,
        isUser: msg.role === 'user',
        toolResults: msg.toolResults || [],
        proposals: msg.proposals || [],
        agentMetadata: msg.agentMetadata || null
      }));
      setMessages(loadedMessages);
    } catch (err) {
      console.error('Failed to load conversation:', err);
      setMessages([{
        id: Date.now(),
        text: t('aIChat.failedToLoadConversationHistory'),
        isUser: false,
        isError: true
      }]);
    } finally {
      setIsLoading(false);
    }
  }, [currentConversationId, t]);

  const handleNewConversation = useCallback(() => {
    setCurrentConversationId(null);
    setMessages([]);
    setError('');
  }, []);

  const getInsightIcon = (type) => {
    switch (type) {
      case INSIGHT_TYPES.URGENT: return AlertTriangle;
      case INSIGHT_TYPES.WARNING: return Clock;
      case INSIGHT_TYPES.SUCCESS: return CheckCircle;
      case INSIGHT_TYPES.PERFORMANCE: return TrendingUp;
      default: return BarChart3;
    }
  };

  // Determine right panel
  const renderRightPanel = () => {
    if (showSettings && canManageKnowledge) {
      return <MerlinSettingsPanel onClose={() => setShowSettings(false)} />;
    }

    if (showCostDashboard && canManageKnowledge) {
      return <CostDashboard onClose={() => setShowCostDashboard(false)} />;
    }

    return (
      <InsightsPanel>
        <InsightsPanelHeader>
          <DashboardSectionTitle>
            <Lightbulb size={20} />
            {UI_TEXT.INSIGHTS_TITLE}
          </DashboardSectionTitle>
          {canManageKnowledge && (
            <IconButtonGroup>
              <IconButton
                onClick={() => setShowCostDashboard(true)}
                title={t('aIChat.aiCostDashboard')}
                $active={false}
              >
                <DollarSign size={16} />
              </IconButton>
              <IconButton
                onClick={() => setShowSettings(true)}
                title={t('aIChat.merlinKnowledgeSettings')}
                $active={false}
              >
                <Settings size={16} />
              </IconButton>
            </IconButtonGroup>
          )}
        </InsightsPanelHeader>

        <div style={{ padding: '12px' }}>
          {insightsLoading ? (
            <LoadingContainer>
              <InlineSpinner />
              {UI_TEXT.LOADING_INSIGHTS}
            </LoadingContainer>
          ) : insights ? (
            <>
              {/* Active Issues Summary */}
              <ListItemCard style={{ marginBottom: '12px' }}>
                <SectionHeader style={{ marginBottom: '8px' }}>
                  <AlertTriangle size={16} />
                  <SecondaryText $bold>{UI_TEXT.ACTIVE_ISSUES}</SecondaryText>
                </SectionHeader>
                <StatValue $variant={insights.summary?.activeIssues?.open > 0 ? 'error' : 'info'}>
                  {insights.summary?.activeIssues?.totalActive || 0}
                </StatValue>
                <SecondaryText>
                  {t('aIChat.openInProgress', { open: insights.summary?.activeIssues?.open || 0, inProgress: insights.summary?.activeIssues?.inProgress || 0 })}
                  {(insights.summary?.activeIssues?.longTermAction || 0) > 0 && (
                    <>{t('aIChat.longTerm', { longTermAction: insights.summary.activeIssues.longTermAction })}</>
                  )}
                </SecondaryText>
              </ListItemCard>

              {/* Top Resolution Pattern */}
              {insights.summary?.topResolutionPatterns?.[0] && (
                <ListItemCard style={{ marginBottom: '12px' }}>
                  <SectionHeader style={{ marginBottom: '8px' }}>
                    <TrendingUp size={16} />
                    <SecondaryText $bold>{UI_TEXT.TOP_PATTERN}</SecondaryText>
                  </SectionHeader>
                  <StatValue $variant="info">
                    {insights.summary.topResolutionPatterns[0].rootCause?.replace(/_/g, ' ')}
                  </StatValue>
                  <SecondaryText>
                    {t('aIChat.occurrencesAvgHResolution', { frequency: insights.summary.topResolutionPatterns[0].frequency, avgResolutionHours: insights.summary.topResolutionPatterns[0].avgResolutionHours })}
                  </SecondaryText>
                </ListItemCard>
              )}

              {/* Recommendations */}
              {insights.recommendations?.map((rec, index) => {
                const IconComponent = getInsightIcon(rec.type);
                return (
                  <MessageBanner key={index} $variant={INSIGHT_TO_STAT_VARIANT[rec.type] || 'info'} style={{ marginBottom: '12px' }}>
                    <SectionHeader style={{ marginBottom: '8px' }}>
                      <IconComponent size={16} />
                      <SecondaryText $bold>{rec.title}</SecondaryText>
                    </SectionHeader>
                    <SecondaryText>
                      {rec.description}
                      <br />
                      <strong>{t('aIChat.action')}</strong> {rec.action}
                    </SecondaryText>
                  </MessageBanner>
                );
              })}

              {/* Line Performance */}
              {insights.summary?.linePerformance?.slice(0, 3).map((line, index) => (
                <ListItemCard key={index} style={{ marginBottom: '12px' }}>
                  <SectionHeader style={{ marginBottom: '8px' }}>
                    <BarChart3 size={16} />
                    <SecondaryText $bold>{line.lineName}</SecondaryText>
                  </SectionHeader>
                  <StatValue $variant={line.resolutionRate < THRESHOLDS.LOW_PERFORMANCE_RATE ? 'warning' : 'success'}>
                    {t('aIChat.resolved', { resolutionRate: line.resolutionRate })}
                  </StatValue>
                  <SecondaryText>
                    {t('aIChat.issuesOpenAvgHResolution', { totalIssues: line.totalIssues, openIssues: line.openIssues, avgResolutionHours: line.avgResolutionHours })}
                  </SecondaryText>
                </ListItemCard>
              ))}

              {/* Alerts */}
              {insights.alerts?.map((alert, index) => (
                <MessageBanner
                  key={`alert-${index}`}
                  $variant={alert.severity === ALERT_SEVERITY.HIGH ? 'error' : 'warning'}
                  style={{ marginBottom: '12px' }}
                >
                  <SectionHeader style={{ marginBottom: '8px' }}>
                    <AlertTriangle size={16} style={{ color: SEVERITY_COLORS[alert.severity] || SEVERITY_COLORS[ALERT_SEVERITY.MEDIUM] }} />
                    <SecondaryText $bold>{UI_TEXT.ALERT}</SecondaryText>
                  </SectionHeader>
                  <SecondaryText>
                    {alert.message}
                    {alert.action && (
                      <>
                        <br />
                        <strong>{t('aIChat.action')}</strong> {alert.action}
                      </>
                    )}
                  </SecondaryText>
                </MessageBanner>
              ))}
            </>
          ) : (
            <SecondaryText>
              {UI_TEXT.NO_INSIGHTS}
            </SecondaryText>
          )}
        </div>
      </InsightsPanel>
    );
  };

  return (
    <PageContainer>
      <Content>
        <PageTitle>{UI_TEXT.PAGE_TITLE}</PageTitle>
        <DashboardContainer>
          <ChatContent>
            {/* Left: Conversation Sidebar (drawer on mobile) */}
            <ConversationSidebar
              currentConversationId={currentConversationId}
              onSelectConversation={handleSelectConversation}
              onNewConversation={handleNewConversation}
              open={sidebarOpen}
              onClose={() => setSidebarOpen(false)}
            />

            {/* Center: Main Chat */}
            <MainChatArea>
              {/* Mobile-only toolbar */}
              <MobileToolbar>
                <MobileToolbarButton onClick={() => setSidebarOpen(true)}>
                  <Menu size={16} />
                  {t('aIChat.chats')}
                </MobileToolbarButton>
                <MobileToolbarButton
                  $active={insightsExpanded}
                  onClick={() => setInsightsExpanded(prev => !prev)}
                >
                  <Lightbulb size={14} />
                  {t('aIChat.insights')}
                  {insightsExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </MobileToolbarButton>
              </MobileToolbar>

              {/* Collapsible insights for mobile (rendered inside MainChatArea) */}
              <InsightsPanelMobileWrapper $expanded={insightsExpanded}>
                {renderRightPanel()}
              </InsightsPanelMobileWrapper>
              <ScrollableMessages>
                <ListContainer as="ul" style={{ listStyleType: 'none' }}>
                  {messages.length === 0 && (
                    <WelcomeMessage>
                      <SectionHeader>
                        <WelcomeAuthor>
                          <MessageCircle size={16} />
                          {BOT_CONFIG.NAME}
                        </WelcomeAuthor>
                      </SectionHeader>
                      <div style={{ lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                        {getFormattedWelcomeMessage()}
                      </div>
                    </WelcomeMessage>
                  )}

                  {messages.map((message) => (
                    <MessageBubble
                      key={message.id}
                      message={message}
                      showAgentDetails={canManageKnowledge}
                    />
                  ))}

                  {isLoading && (
                    <WelcomeMessage>
                      <SectionHeader>
                        <WelcomeAuthor>
                          <MessageCircle size={16} />
                          {BOT_CONFIG.NAME}
                        </WelcomeAuthor>
                      </SectionHeader>

                      {streamPhase === 'status' && (
                        <StreamStatus>
                          <InlineSpinner />
                          {streamStatus || UI_TEXT.LOADING_ANALYSIS}
                        </StreamStatus>
                      )}

                      {streamPhase === 'tokens' && (
                        <StreamingMarkdown>
                          <ReactMarkdown>{streamingText}</ReactMarkdown>
                          <BlinkingCursor />
                        </StreamingMarkdown>
                      )}

                      {!streamPhase && (
                        <LoadingContainer>
                          <InlineSpinner />
                          {UI_TEXT.LOADING_ANALYSIS}
                        </LoadingContainer>
                      )}

                      {streamingToolResults.length > 0 && (
                        <ToolResultCard toolResults={streamingToolResults} />
                      )}

                      {streamingProposals.map((proposal, idx) => (
                        <ProposalCard key={`stream-proposal-${idx}`} proposal={proposal} />
                      ))}
                    </WelcomeMessage>
                  )}

                  <div ref={messagesEndRef} />
                </ListContainer>
              </ScrollableMessages>

              <ChatInputArea>
                {error && <ErrorMessage>{error}</ErrorMessage>}
                <ChatFormActions>
                  <Input
                    value={input}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                    placeholder={UI_TEXT.INPUT_PLACEHOLDER}
                    disabled={isLoading}
                    data-testid="chat-input"
                    style={{ flex: 1 }}
                  />
                  <Button
                    onClick={sendMessage}
                    disabled={isLoading || !input.trim()}
                    data-testid="send-message-button"
                  >
                    {isLoading ? UI_TEXT.ANALYZING_BUTTON : UI_TEXT.SEND_BUTTON}
                  </Button>
                </ChatFormActions>
              </ChatInputArea>
            </MainChatArea>

            {/* Right: Insights / Settings / Cost Dashboard (desktop only, mobile is in MobileWrapper above) */}
            <DesktopOnlyPanel>
              {renderRightPanel()}
            </DesktopOnlyPanel>
          </ChatContent>
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

SimplifiedAIChat.propTypes = {
  user: PropTypes.object
};

/** The Merlin page: the live chat, or recorded answers on the demo site (no AI there). */
function MerlinPage(props) {
  const { demoMode } = usePlantSettings();
  return demoMode ? <RecordedMerlin /> : <SimplifiedAIChat {...props} />;
}

export default MerlinPage;
