// client/src/utils/aiChatConstants.js
import i18n from '../i18n';

/**
 * AI Chat Constants - Client UI
 * Single source of truth for all AI chat UI constants.
 * Server-only constants (model config, intents, health) live in server/config/aiChatConstants.js
 */

// Bot identity
export const BOT_CONFIG = {
  get NAME() { return i18n.t('merlin:constants.merlin'); }
};

// Welcome message configuration
export const WELCOME_MESSAGE = {
  get greeting() { return i18n.t('merlin:constants.heyHowCanIHelp'); }
};

// UI labels and text
export const UI_TEXT = {
  get PAGE_TITLE() { return i18n.t('merlin:constants.merlin'); },
  get INSIGHTS_TITLE() { return i18n.t('merlin:constants.liveInsights'); },
  get SEND_BUTTON() { return i18n.t('merlin:constants.send'); },
  get ANALYZING_BUTTON() { return i18n.t('merlin:constants.analyzing'); },
  get INPUT_PLACEHOLDER() { return i18n.t('merlin:constants.askAboutLinePerformanceIssues'); },
  get LOADING_INSIGHTS() { return i18n.t('merlin:constants.loadingInsights'); },
  get NO_INSIGHTS() { return i18n.t('merlin:constants.noInsightsAvailableStartA'); },
  get LOADING_ANALYSIS() { return i18n.t('merlin:constants.analyzingYourQuestionWithReal'); },
  get USER_LABEL() { return i18n.t('merlin:constants.you'); },
  get ACTIVE_ISSUES() { return i18n.t('merlin:constants.activeIssues'); },
  get TOP_PATTERN() { return i18n.t('merlin:constants.topIssuePattern'); },
  get ALERT() { return i18n.t('merlin:constants.alert'); }
};

// Error messages
export const ERROR_MESSAGES = {
  get RATE_LIMIT() { return i18n.t('merlin:constants.messageLimitReachedPleaseTry'); },
  get GENERIC_ERROR() { return i18n.t('merlin:constants.iMHavingTroubleResponding'); },
  get NO_RESPONSE() { return i18n.t('merlin:constants.iMSorryIDon'); }
};

// Insight types for styling
export const INSIGHT_TYPES = {
  URGENT: 'urgent',
  WARNING: 'warning',
  SUCCESS: 'success',
  PERFORMANCE: 'performance',
  INFO: 'info'
};

// Alert severity levels
export const ALERT_SEVERITY = {
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low'
};

// Severity color mapping for inline styles
export const SEVERITY_COLORS = {
  [ALERT_SEVERITY.HIGH]: '#ef4444',
  [ALERT_SEVERITY.MEDIUM]: '#f59e0b',
  [ALERT_SEVERITY.LOW]: '#3b82f6'
};

// Thresholds for UI logic
export const THRESHOLDS = {
  LOW_PERFORMANCE_RATE: 80
};

// Intents that trigger insights refresh
export const REFRESH_INSIGHTS_INTENTS = ['recommendation_request', 'line_analysis'];

// Default insights structure for error fallback
export const DEFAULT_INSIGHTS = {
  summary: {
    activeIssues: {
      totalActive: 0,
      open: 0,
      inProgress: 0,
      longTermAction: 0,
      linesAffected: 0
    },
    topResolutionPatterns: [],
    linePerformance: []
  },
  recommendations: [],
  alerts: []
};

// Helper function to format welcome message as string
export const getFormattedWelcomeMessage = () => {
  return WELCOME_MESSAGE.greeting;
};

// Proposal types for agentic AI responses
export const PROPOSAL_TYPES = {
  PM_TASK: 'pm_task',
  ISSUE_UPDATE: 'issue_update',
  RECURRING_PATTERN: 'recurring_pattern',
  SAFETY_ACTION: 'safety_action',
  TRAINING_ASSIGNMENT: 'training_assignment'
};

// Tool display names for UI rendering
export const TOOL_DISPLAY_NAMES = {
  // Consolidated read tools
  get query_data() { return i18n.t('merlin:constants.dataQuery'); },
  get get_line_context() { return i18n.t('merlin:constants.lineContext'); },
  get get_line_parameters() { return i18n.t('merlin:constants.lineParameters'); },
  get get_diagnostic_tree() { return i18n.t('merlin:constants.diagnosticTree'); },
  get search_everything() { return i18n.t('merlin:constants.search'); },
  get get_statistics() { return i18n.t('merlin:constants.statistics'); },
  get query_work_notes() { return i18n.t('merlin:constants.workNotes'); },
  // Vision tools
  get view_document_page() { return i18n.t('merlin:constants.pageViewer'); },
  // Proposal tools
  get propose_pm_task() { return i18n.t('merlin:constants.pmTaskSuggestion'); },
  get propose_issue_update() { return i18n.t('merlin:constants.issueUpdateSuggestion'); },
  get flag_recurring_pattern() { return i18n.t('merlin:constants.patternAlert'); },
  get propose_safety_action() { return i18n.t('merlin:constants.safetyActionSuggestion'); },
  get propose_training_assignment() { return i18n.t('merlin:constants.trainingSuggestion'); }
};

// Agent display names for transparency panel
export const AGENT_DISPLAY_NAMES = {
  get data_agent() { return i18n.t('merlin:constants.dataSearch'); },
  get analysis_agent() { return i18n.t('merlin:constants.analysis'); },
  get statistical_agent() { return i18n.t('merlin:constants.statistics'); },
  get document_agent() { return i18n.t('merlin:constants.knowledgeBase'); },
  get context_agent() { return i18n.t('merlin:constants.context'); },
  get resolution_agent() { return i18n.t('merlin:constants.troubleshooting'); }
};

// Default export
const AIChatConstants = {
  BOT_CONFIG,
  WELCOME_MESSAGE,
  UI_TEXT,
  ERROR_MESSAGES,
  INSIGHT_TYPES,
  ALERT_SEVERITY,
  SEVERITY_COLORS,
  THRESHOLDS,
  REFRESH_INSIGHTS_INTENTS,
  DEFAULT_INSIGHTS,
  getFormattedWelcomeMessage,
  PROPOSAL_TYPES,
  TOOL_DISPLAY_NAMES,
  AGENT_DISPLAY_NAMES
};

export default AIChatConstants;
