// utils/sseHelper.js - Server-Sent Events helper for streaming responses

const { logger } = require('./errorHandler');

/**
 * Initialize an SSE (Server-Sent Events) response.
 * Sets appropriate headers and returns send/close helpers.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @returns {{ send: (event: string, data: object) => void, close: () => void, isClosed: () => boolean }}
 */
function initSSE(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no' // Disable nginx/reverse-proxy buffering
  });

  let closed = false;

  // Handle client disconnect
  req.on('close', () => {
    closed = true;
  });

  const send = (eventType, data) => {
    if (closed || res.writableEnded) return;
    try {
      res.write(`event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`);
      // Flush through compression middleware
      if (typeof res.flush === 'function') res.flush();
    } catch (err) {
      logger.warn('SSE write failed', { event: eventType, error: err.message });
      closed = true;
    }
  };

  const close = () => {
    if (!res.writableEnded) {
      res.end();
    }
    closed = true;
  };

  const isClosed = () => closed || res.writableEnded;

  return { send, close, isClosed };
}

module.exports = { initSSE };
