// client/src/hooks/useWorkNotes.js
// Hook for managing work notes on issues - CRUD + real-time updates

import { useState, useEffect, useCallback } from 'react';
import { api, ApiError } from '../utils/apiClient';
import i18n from '../i18n';
import { errorMessage } from '../i18n/errors';
import websocketClient from '../utils/websocketClient';

/**
 * Hook for managing work notes on an issue
 *
 * @param {Object} options
 * @param {string} options.lineId - Line ID
 * @param {string} options.issueId - Issue ID
 * @param {Object} options.user - Current user
 * @param {boolean} options.enabled - Whether to fetch notes (default: true)
 * @param {*} [options.refreshKey] - the notes are loaded again when this changes (how many
 *   notes the issue says it has: an action that adds an automatic note, such as correcting
 *   a fix, then shows its note at once)
 * @returns {Object} Notes data, loading state, and action handlers
 */
export function useWorkNotes({ lineId, issueId, user, enabled = true, refreshKey = null }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);

  // Fetch all notes
  const fetchNotes = useCallback(async () => {
    if (!lineId || !issueId || !enabled) return;

    setLoading(true);
    setError(null);

    try {
      const response = await api.lines.getWorkNotes(lineId, issueId);
      setNotes(response.data?.workNotes || []);
    } catch (err) {
      console.error('Failed to fetch work notes:', err);
      setError(err instanceof ApiError ? errorMessage(err) : i18n.t('issues:notes.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [lineId, issueId, enabled]);

  // Fetch on mount, and when the caller's refreshKey changes
  useEffect(() => {
    fetchNotes();
  }, [fetchNotes, refreshKey]);

  // Add a note (text + optional photo)
  const addNote = useCallback(async (text, photo) => {
    if (!lineId || !issueId) return null;

    setAdding(true);
    setError(null);

    try {
      let payload;
      if (photo) {
        payload = new FormData();
        payload.append('text', text);
        payload.append('photo', photo);
      } else {
        payload = { text };
      }

      const response = await api.lines.addWorkNote(lineId, issueId, payload);
      const workNotes = response.data?.workNotes || [];
      const newNote = workNotes[workNotes.length - 1];

      if (newNote) {
        setNotes(prev => [...prev, newNote]);
      }


      return newNote;
    } catch (err) {
      console.error('Failed to add work note:', err);
      setError(err instanceof ApiError ? errorMessage(err) : i18n.t('issues:notes.addFailed'));
      throw err;
    } finally {
      setAdding(false);
    }
  }, [lineId, issueId]);

  // WebSocket listener for new notes from other users
  useEffect(() => {
    if (!lineId || !issueId || !enabled) return;

    const handleUpdate = (update) => {
      if (update.type !== 'WORK_NOTE_ADDED') return;
      if (update.data.lineId !== lineId || update.data.issueId !== issueId) return;
      // Someone else added a note: reload the notes (the update carries no note id)
      if (update.data.note?.createdBy?.id === user?.id) return;
      fetchNotes();
    };

    websocketClient.on('realtime:update', handleUpdate);
    return () => websocketClient.off('realtime:update', handleUpdate);
  }, [lineId, issueId, user, enabled, fetchNotes]);

  const clearError = useCallback(() => setError(null), []);

  return {
    notes,
    loading,
    adding,
    error,
    addNote,
    refetch: fetchNotes,
    clearError
  };
}

export default useWorkNotes;
