// client/src/components/app/TrainingManagement/trainingHelpers.js
// Centralized helper functions for Training module
// Only training-specific logic: the rest comes from the common components and utilities

import {
  isTodayEST,
  daysBetweenEST,
  getTodayInEST
} from '../../../utils/timezone/timezoneUtils';
import { Video, FileText, Link as LinkIcon, BookMarked } from 'lucide-react';
import i18n from '../../../i18n';
import { formatDate as formatLocalDate } from '../../../i18n/format';

// ==================== CONSTANTS ====================

export const TRAINING_TYPES = [
  { value: 'video', get label() { return i18n.t('training:trainingHelpers.video'); }, icon: Video },
  { value: 'document', get label() { return i18n.t('training:trainingHelpers.document'); }, icon: FileText },
  { value: 'link', get label() { return i18n.t('training:trainingHelpers.externalLink'); }, icon: LinkIcon },
  { value: 'in-app', get label() { return i18n.t('training:trainingHelpers.inApp'); }, icon: BookMarked }
];

export const CATEGORIES = [
  { value: 'safety', get label() { return i18n.t('training:trainingHelpers.safety'); } },
  { value: 'quality', get label() { return i18n.t('training:trainingHelpers.quality'); } },
  { value: 'operations', get label() { return i18n.t('training:trainingHelpers.operations'); } },
  { value: 'equipment', get label() { return i18n.t('training:trainingHelpers.equipment'); } },
  { value: 'compliance', get label() { return i18n.t('training:trainingHelpers.compliance'); } },
  { value: 'onboarding', get label() { return i18n.t('training:trainingHelpers.onboarding'); } },
  { value: 'other', get label() { return i18n.t('training:trainingHelpers.other'); } }
];

export const FREQUENCY_OPTIONS = [
  { value: 'weekly', get label() { return i18n.t('training:trainingHelpers.weekly'); } },
  { value: 'biweekly', get label() { return i18n.t('training:trainingHelpers.biWeekly'); } },
  { value: 'monthly', get label() { return i18n.t('training:trainingHelpers.monthly'); } },
  { value: 'bimonthly', get label() { return i18n.t('training:trainingHelpers.biMonthly'); } },
  { value: 'quarterly', get label() { return i18n.t('training:trainingHelpers.quarterly'); } },
  { value: 'semi_annual', get label() { return i18n.t('training:trainingHelpers.semiAnnual'); } },
  { value: 'annual', get label() { return i18n.t('training:trainingHelpers.annual'); } }
];

// ==================== HELPER FUNCTIONS ====================

/**
 * Returns the status text for a training assignment
 * @param {Object} assignment - Assignment object with status and isOverdue
 * @returns {string} - Human-readable status text
 */
export const getStatusText = (assignment) => {
  if (assignment.status === 'completed') return i18n.t('training:trainingHelpers.completed');
  if (assignment.isOverdue) return i18n.t('training:trainingHelpers.overdue');
  if (assignment.status === 'in_progress') return i18n.t('training:trainingHelpers.inProgress');
  return i18n.t('training:trainingHelpers.notStarted');
};

/**
 * Calculate progress percentage for a training assignment
 * @param {Object} assignment - Assignment object with status, progress, training
 * @returns {number} Progress percentage (0-100)
 */
export const getProgress = (assignment) => {
  if (assignment.status === 'completed') return 100;
  if (assignment.progress?.contentViewed && assignment.training?.quiz?.enabled) {
    return 50; // Content viewed, quiz pending
  }
  if (assignment.progress?.contentViewed) return 100;
  if (assignment.status === 'in_progress') return 25;
  return 0;
};

/**
 * Returns the label for a training type
 * @param {string} type - Training type
 * @returns {string} - Human-readable label
 */
export const getTypeLabel = (type) => {
  const typeConfig = TRAINING_TYPES.find(t => t.value === type);
  return typeConfig?.label || type;
};

/**
 * Returns the Badge variant for a training category
 * @param {string} category - Training category
 * @returns {string} - Badge variant ('error', 'info', 'success', 'warning', 'neutral')
 */
export const getCategoryVariant = (category) => {
  switch (category) {
    case 'safety': return 'error';
    case 'quality': return 'info';
    case 'operations': return 'success';
    case 'equipment': return 'warning';
    case 'compliance': return 'error';
    case 'onboarding': return 'info';
    default: return 'neutral';
  }
};

/**
 * Returns the Badge variant for an assignment/training status
 * @param {string} status - Status value
 * @returns {string} - Badge variant
 */
export const getStatusBadgeVariant = (status) => {
  switch (status) {
    case 'completed': return 'success';
    case 'in_progress': return 'warning';
    case 'assigned': return 'neutral';
    case 'not_started': return 'neutral';
    case 'overdue': return 'error';
    case 'expired': return 'error';
    case 'failed': return 'error';
    case 'pending_review': return 'warning';
    default: return 'neutral';
  }
};

/**
 * Formats a date for display using facility timezone
 * @param {string|Date} dateString - Date to format
 * @returns {string} - Formatted date string
 */
export const formatDate = (dateString) => {
  if (!dateString) return i18n.t('training:trainingHelpers.noDeadline');
  return formatLocalDate(dateString, 'date');
};

/**
 * Converts a YouTube URL to embed format
 * @param {string} url - YouTube URL
 * @returns {string|null} - Embed URL or null
 */
export const getYouTubeEmbedUrl = (url) => {
  if (!url) return null;
  
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  
  if (match && match[2].length === 11) {
    return `https://www.youtube.com/embed/${match[2]}`;
  }
  
  return url;
};

/**
 * Converts a Vimeo URL to embed format
 * @param {string} url - Vimeo URL
 * @returns {string|null} - Embed URL or null
 */
export const getVimeoEmbedUrl = (url) => {
  if (!url) return null;

  const regExp = /vimeo\.com\/(\d+)/;
  const match = url.match(regExp);

  if (match && match[1]) {
    return `https://player.vimeo.com/video/${match[1]}`;
  }

  return url;
};

/**
 * Formats seconds into MM:SS format for quiz timers (countdown display)
 * @param {number} seconds - Time in seconds
 * @returns {string} - Formatted time string (e.g., "5:03")
 */
export const formatTime = (seconds) => {
  if (!seconds && seconds !== 0) return 'N/A';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

/**
 * Formats seconds into human-readable duration (e.g., "5m 30s")
 * Used for displaying elapsed time after quiz completion
 * @param {number} seconds - Time in seconds
 * @returns {string} - Formatted duration string
 */
export const formatTimeSpent = (seconds) => {
  if (!seconds && seconds !== 0) return 'N/A';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}m ${secs}s`;
};

/**
 * Formats a due date with relative context (e.g., "Due today", "2 days overdue")
 * Uses facility timezone for accurate date calculations
 * @param {string|Date} dueDate - Due date (UTC from database)
 * @param {number} [daysUntilDue] - Pre-calculated days until due (optional)
 * @returns {string|null} - Formatted due date string or null if no due date
 */
export const formatDueDate = (dueDate, daysUntilDue) => {
  if (!dueDate) return null;

  // Use pre-calculated value if provided, otherwise calculate using timezone utils
  const days = daysUntilDue ?? daysBetweenEST(getTodayInEST().startISO, dueDate);

  if (days < 0) {
    return i18n.t('training:trainingHelpers.daysOverdue', { count: Math.abs(days) });
  } else if (days === 0 || isTodayEST(dueDate)) {
    return i18n.t('training:trainingHelpers.dueToday');
  } else if (days === 1) {
    return i18n.t('training:trainingHelpers.dueTomorrow');
  } else if (days <= 7) {
    return i18n.t('training:trainingHelpers.dueInDays', { count: days });
  }
  return i18n.t('training:trainingHelpers.dueOn', { date: formatLocalDate(dueDate, 'date') });
};
