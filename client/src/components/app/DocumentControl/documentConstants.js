// client/src/components/app/DocumentControl/documentConstants.js
// Shared constants for the Document Control module — single source of truth
import i18n from '../../../i18n';

export const STATUS_CONFIG = {
  pending: { get label() { return i18n.t('docs:documentConstants.pending'); }, variant: 'warning' },
  processing: { get label() { return i18n.t('docs:documentConstants.processing'); }, variant: 'warning' },
  completed: { get label() { return i18n.t('docs:documentConstants.ready'); }, variant: 'success' },
  failed: { get label() { return i18n.t('docs:documentConstants.failed'); }, variant: 'error' }
};

export const REVIEW_STATUS_CONFIG = {
  current: { get label() { return i18n.t('docs:documentConstants.current'); }, variant: 'success' },
  due_soon: { get label() { return i18n.t('docs:documentConstants.dueSoon'); }, variant: 'warning' },
  overdue: { get label() { return i18n.t('docs:documentConstants.overdue'); }, variant: 'error' }
};

export const STATUS_OPTIONS = [
  { value: '', get label() { return i18n.t('docs:documentConstants.allStatuses'); } },
  { value: 'completed', get label() { return i18n.t('docs:documentConstants.ready'); } },
  { value: 'processing', get label() { return i18n.t('docs:documentConstants.processing'); } },
  { value: 'pending', get label() { return i18n.t('docs:documentConstants.pending'); } },
  { value: 'failed', get label() { return i18n.t('docs:documentConstants.failed'); } }
];

export const REVIEW_STATUS_OPTIONS = [
  { value: '', get label() { return i18n.t('docs:documentConstants.allReviewStatus'); } },
  { value: 'overdue', get label() { return i18n.t('docs:documentConstants.overdue'); } },
  { value: 'due_soon', get label() { return i18n.t('docs:documentConstants.dueSoon'); } },
  { value: 'current', get label() { return i18n.t('docs:documentConstants.current'); } }
];

export const CONTENT_TYPE_OPTIONS = [
  { value: '', get label() { return i18n.t('docs:documentConstants.allTypes'); } },
  { value: 'file', get label() { return i18n.t('docs:documentConstants.uploadedFiles'); } },
  { value: 'authored', get label() { return i18n.t('docs:documentConstants.authoredArticles'); } }
];
