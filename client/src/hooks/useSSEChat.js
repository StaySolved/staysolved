// hooks/useSSEChat.js - SSE stream parser for Merlin AI chat streaming

import { useCallback } from 'react';

/**
 * Hook that provides an SSE stream parser for the AI chat streaming endpoint.
 * Reads a fetch Response body as a ReadableStream and dispatches parsed SSE events
 * to a callback map.
 *
 * SSE Event Types:
 *   status         - { message, phase }
 *   token          - { text }
 *   tool_result    - { toolName, args, summary, type }
 *   proposal       - { ...proposal }
 *   agent_metadata - { orchestratorDecision, agentsInvoked[], totalTokens, totalDurationMs }
 *   done           - { conversationId, fullText, context }
 *   error          - { message, code }
 */
export function useSSEChat() {
  const parseSSEStream = useCallback(async (response, callbacks) => {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // SSE events are separated by double newlines
        const parts = buffer.split('\n\n');
        // Keep the last (potentially incomplete) part in the buffer
        buffer = parts.pop() || '';

        for (const part of parts) {
          if (!part.trim()) continue;

          const lines = part.split('\n');
          let eventType = null;
          let dataStr = '';

          for (const line of lines) {
            if (line.startsWith('event: ')) {
              eventType = line.slice(7).trim();
            } else if (line.startsWith('data: ')) {
              dataStr += line.slice(6);
            }
          }

          if (eventType && dataStr) {
            try {
              const data = JSON.parse(dataStr);
              if (callbacks[eventType]) {
                callbacks[eventType](data);
              }
            } catch (parseErr) {
              console.warn('SSE parse error:', parseErr, 'raw:', dataStr);
            }
          }
        }
      }

      // Process any remaining buffer
      if (buffer.trim()) {
        const lines = buffer.split('\n');
        let eventType = null;
        let dataStr = '';

        for (const line of lines) {
          if (line.startsWith('event: ')) {
            eventType = line.slice(7).trim();
          } else if (line.startsWith('data: ')) {
            dataStr += line.slice(6);
          }
        }

        if (eventType && dataStr) {
          try {
            const data = JSON.parse(dataStr);
            if (callbacks[eventType]) {
              callbacks[eventType](data);
            }
          } catch (e) {
            // Ignore trailing parse errors
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }, []);

  return { parseSSEStream };
}

export default useSSEChat;
