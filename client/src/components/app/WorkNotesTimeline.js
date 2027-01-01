// client/src/components/app/WorkNotesTimeline.js
// Mobile-first chronological timeline for work notes on issues
// System notes styled differently from user notes (chat-like input)

// 1. React and React hooks
import React, { useState, useCallback, useRef, useEffect } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons (lucide-react ONLY)
import {
  Loader,
  MessageSquare,
  X,
  Activity,
  PauseCircle,
  PlayCircle,
  CheckCircle,
  Eye,
  XCircle,
  Camera,
  Edit,
  Send
} from 'lucide-react';

// 5. API and utilities
import { formatFileSize, processSingleFile } from '../../utils/imageProcessing';
import i18n from '../../i18n';
import { formatDate } from '../../i18n/format';
import { workNoteText } from '../../i18n/systemNotes';

// 6. Custom hooks
import { usePlantSettings } from '../../hooks';

// 6. Common components
import {
  CharCount,
  ErrorMessage,
  IconActionButton,
  Spin
} from './common';
import { pressable } from '../../utils/pressable';

// ==================== CONSTANTS ====================

// The server's limit for a note. The box stops there and counts down near it; before, a
// person who typed 600 characters found out only when the note was refused.
const MAX_NOTE_LENGTH = 500;
const NEAR_LIMIT = 0.8;

const EVENT_TYPE_CONFIG = {
  // Each type's label is notes.types.<type> in issues.json
  manual: { icon: MessageSquare, color: 'primary' },
  status_change: { icon: Activity, color: 'info' },
  deferred: { icon: PauseCircle, color: 'warning' },
  resumed: { icon: PlayCircle, color: 'info' },
  resolved: { icon: CheckCircle, color: 'success' },
  monitoring_started: { icon: Eye, color: 'info' },
  monitoring_confirmed: { icon: CheckCircle, color: 'success' },
  monitoring_ineffective: { icon: XCircle, color: 'error' },
  fix_corrected: { icon: Edit, color: 'warning' },
  made_permanent: { icon: CheckCircle, color: 'success' },
  waiting_parts: { icon: PauseCircle, color: 'warning' },
  parts_arrived: { icon: PlayCircle, color: 'info' }
};

// ==================== STYLED COMPONENTS ====================

const TimelineContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
  max-height: 400px;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing[1]};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    max-height: 500px;
    padding: ${({ theme }) => theme.spacing[2]};
  }
`;

const NoteEntry = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[1]} 0`};
`;

const NoteContent = styled.div`
  flex: 1;
  min-width: 0;
`;

const NoteHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  flex-wrap: wrap;
`;

const NoteAuthor = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const NoteTimestamp = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  white-space: nowrap;
`;

const NoteText = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme, $isSystem }) =>
    $isSystem ? theme.colors.neutral.text.secondary : theme.colors.neutral.text.primary};
  font-style: ${({ $isSystem }) => $isSystem ? 'italic' : 'normal'};
  margin: 0;
  line-height: ${({ theme }) => theme.typography.lineHeights.normal};
  word-break: break-word;
`;

const NotePhoto = styled.img`
  max-width: 200px;
  max-height: 150px;
  border-radius: 6px;
  margin-top: ${({ theme }) => theme.spacing[2]};
  cursor: pointer;
  object-fit: cover;

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    max-width: 280px;
    max-height: 200px;
  }
`;

const InputArea = styled.div`
  display: flex;
  align-items: flex-end;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border};
`;

const TextInput = styled.textarea`
  flex: 1;
  min-height: 36px;
  max-height: 100px;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: 18px;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-family: inherit;
  resize: none;
  outline: none;
  line-height: ${({ theme }) => theme.typography.lineHeights.normal};

  &:focus {
    border-color: ${({ theme }) => theme.colors.primary.base};
    box-shadow: 0 0 0 2px ${({ theme }) => `${theme.colors.primary.base}20`};
  }

  &:disabled {
    background: ${({ theme }) => theme.colors.neutral.background};
    cursor: not-allowed;
  }
`;

const DemoNote = styled.p`
  margin: ${({ theme }) => `${theme.spacing[1]} 0 0`};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const SendButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 50%;
  border: none;
  background: ${({ theme }) => theme.colors.primary.base};
  color: white;
  cursor: pointer;
  transition: ${({ theme }) => theme.transitions.base};

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.primary.dark};
  }

  &:disabled {
    background: ${({ theme }) => theme.colors.primary.light || theme.colors.primary.base};
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

const PhotoPreview = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  background: ${({ theme }) => theme.colors.neutral.background};
  border-radius: 6px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;


const LoadingWrapper = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[4]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const EventTypeBadge = styled.span`
  font-size: 10px;
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: ${({ theme, $colorKey }) => {
    switch ($colorKey) {
      case 'success': return theme.colors.status.success;
      case 'warning': return theme.colors.status.warning;
      case 'error': return theme.colors.status.error;
      case 'info': return theme.colors.status.info;
      default: return theme.colors.primary.base;
    }
  }};
`;


// ==================== HELPERS ====================

function formatNoteTime(dateStr) {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHrs = Math.floor(diffMs / 3600000);

  if (diffMins < 1) return i18n.t('common:time.justNow');
  if (diffMins < 60) return i18n.t('common:time.minutesShort', { count: diffMins });
  if (diffHrs < 24) return i18n.t('common:time.hoursShort', { count: diffHrs });

  return formatDate(date, 'dateTime');
}

// ==================== COMPONENT ====================

const WorkNotesTimeline = ({
  notes,
  loading = false,
  adding = false,
  error = null,
  onAddNote,
  disabled = false,
  canAdd = true
}) => {
  // Photo uploads are off on the demo site (server/middleware/demoLock.js)
  const { demoMode, demoLocked } = usePlantSettings();
  const { t } = useTranslation('issues');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState(null);
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const timelineEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const prevNotesCount = useRef(notes.length);

  // Bring a note just added into view, never the first load: the notes arrive after the
  // window opens, and scrolling then jumped an operator past the report form.
  // 'nearest' moves the window no further than needed, and reduced motion skips the
  // smooth scroll.
  useEffect(() => {
    if (prevNotesCount.current > 0 && notes.length > prevNotesCount.current && timelineEndRef.current) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      timelineEndRef.current.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
    }
    prevNotesCount.current = notes.length;
  }, [notes.length]);

  const handleSend = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed || adding) return;

    try {
      await onAddNote(trimmed, photo);
      setText('');
      setPhoto(null);
    } catch {
      // Error handled by parent hook
    }
  }, [text, photo, adding, onAddNote]);

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }, [handleSend]);

  const handlePhotoSelect = useCallback(async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoProcessing(true);
    try {
      const processed = await processSingleFile(file);
      setPhoto(processed);
    } catch (err) {
      console.error('Photo processing failed:', err);
    } finally {
      setPhotoProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, []);

  const removePhoto = useCallback(() => setPhoto(null), []);

  return (
    <>
      <TimelineContainer>
        {loading && notes.length === 0 ? (
          <LoadingWrapper>
            <Spin><Loader size={16} /></Spin>
            {t('notes.loading')}
          </LoadingWrapper>
        ) : notes.length === 0 ? null : (
          notes.map((note, index) => {
            const config = EVENT_TYPE_CONFIG[note.eventType] || EVENT_TYPE_CONFIG.manual;
            const colorKey = note.isSystemGenerated ? config.color : EVENT_TYPE_CONFIG.manual.color;
            const authorName = note.createdBy?.name || t('notes.system');

            return (
              <NoteEntry
                key={note._id || `note-${index}`}
                $isSystem={note.isSystemGenerated}
                $colorKey={colorKey}
              >
                <NoteContent>
                  <NoteHeader>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <NoteAuthor>{authorName}</NoteAuthor>
                      {note.isSystemGenerated && (
                        <EventTypeBadge $colorKey={colorKey}>
                          {t(`notes.types.${EVENT_TYPE_CONFIG[note.eventType] ? note.eventType : 'manual'}`)}
                        </EventTypeBadge>
                      )}
                    </div>
                    <NoteTimestamp>{formatNoteTime(note.createdAt)}</NoteTimestamp>
                  </NoteHeader>
                  <NoteText $isSystem={note.isSystemGenerated}>
                    {workNoteText(note)}
                  </NoteText>
                  {note.photo?.url && (
                    <NotePhoto
                      src={note.photo.url}
                      alt={t('notes.photoAlt')}
                      {...pressable(() => window.open(note.photo.url, '_blank'))}
                    />
                  )}
                </NoteContent>
              </NoteEntry>
            );
          })
        )}
        <div ref={timelineEndRef} />
      </TimelineContainer>

      {error && <ErrorMessage>{error}</ErrorMessage>}

      {canAdd && (
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoSelect}
            style={{ display: 'none' }}
          />
          {photo && (
            <PhotoPreview>
              <span>{photo.name} ({formatFileSize(photo.size)})</span>
              <IconActionButton $variant="danger" $size="sm" onClick={removePhoto} title={t('notes.removePhoto')}>
                <X size={14} />
              </IconActionButton>
            </PhotoPreview>
          )}
          <InputArea>
            <TextInput
              value={text}
              onChange={e => setText(e.target.value.slice(0, MAX_NOTE_LENGTH))}
              maxLength={MAX_NOTE_LENGTH}
              onKeyDown={handleKeyDown}
              aria-label={t('notes.label')}
              placeholder={t('notes.placeholder')}
              disabled={disabled || adding}
              rows={1}
            />
            <SendButton
              type="button"
              onClick={handleSend}
              disabled={!text.trim() || adding || disabled}
              title={t('notes.send')}
              aria-label={t('notes.send')}
            >
              {adding ? <Loader size={16} /> : <Send size={16} />}
            </SendButton>
            {!demoMode && (
              <IconActionButton
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled || adding || photoProcessing}
                title={t('notes.attachPhoto')}
                aria-label={t('notes.attachPhoto')}
              >
                {photoProcessing ? <Loader size={16} /> : <Camera size={16} />}
              </IconActionButton>
            )}
          </InputArea>
          {text.length > MAX_NOTE_LENGTH * NEAR_LIMIT && (
            <CharCount $isNearLimit>{t('notes.characters', { count: text.length, max: MAX_NOTE_LENGTH })}</CharCount>
          )}
          {/* Visitors share the demo plant */}
          {demoLocked && <DemoNote>{t('report.demoShared')}</DemoNote>}
        </>
      )}
    </>
  );
};

WorkNotesTimeline.propTypes = {
  notes: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string,
    text: PropTypes.string.isRequired,
    createdBy: PropTypes.shape({
      name: PropTypes.string
    }),
    createdAt: PropTypes.string,
    photo: PropTypes.shape({
      url: PropTypes.string
    }),
    isSystemGenerated: PropTypes.bool,
    eventType: PropTypes.string
  })).isRequired,
  loading: PropTypes.bool,
  adding: PropTypes.bool,
  error: PropTypes.string,
  onAddNote: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
  canAdd: PropTypes.bool
};

export default WorkNotesTimeline;
