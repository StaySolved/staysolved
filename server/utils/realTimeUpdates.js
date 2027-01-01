// server/utils/realTimeUpdates.js
// Real-time update utility for WebSocket communication

const { logger } = require('./errorHandler');

/**
 * Emit real-time updates to all connected clients
 * @param {Object} io - Socket.IO instance
 * @param {string} eventType - Type of event (ISSUE_CREATED, LINE_ADDED, etc.)
 * @param {Object} data - Event data
 * @param {string} room - Socket room to emit to (default: 'dashboard')
 */
// The server's sockets, kept once they are set up, for what is sent with no request at hand
let theIo = null;

/** To one person's open pages (services/tellService.js): nothing where no socket server runs */
const toUser = (userId, eventType, data = {}) => {
  if (!theIo) return;
  theIo.to(`user_${userId}`).emit('realTimeUpdate', { type: eventType, data, timestamp: new Date().toISOString(), source: 'server' });
};

const emitRealTimeUpdate = (io, eventType, data, room = 'dashboard') => {
  if (!io) {
    logger.warn('Socket.IO not available for real-time update', { eventType });
    return;
  }

  const updatePayload = {
    type: eventType,
    data,
    timestamp: new Date().toISOString(),
    source: 'server'
  };

  try {
    // Every room the event goes to, sent in one emit: Socket.IO then delivers one copy per
    // socket, though every signed-in socket sits in several of these rooms
    const rooms = new Set([room]);

    // Also to the maintenance room for critical updates
    if (eventType.includes('ISSUE_CREATED') ||
        eventType.includes('MONITORING_') || eventType === 'WORK_NOTE_ADDED' ||
        eventType.includes('ISSUE_ANALYSIS')) {
      rooms.add('maintenance');
    }

    // Also to the quality_dashboard room for quality-related updates
    if (eventType.includes('QUALITY_') ||
        (eventType === 'ISSUE_CREATED' && data.isQualityRelated) ||
        (eventType === 'ISSUE_STATUS_UPDATED' && data.isQualityRelated) ||
        (eventType === 'ISSUE_DELETED' && data.isQualityRelated)) {
      rooms.add('quality_dashboard');
    }

    io.to([...rooms]).emit('realTimeUpdate', updatePayload);

    logger.info('Real-time update emitted', {
      eventType,
      room,
      connectedClients: io.sockets.sockets.size
    });
  } catch (error) {
    logger.error('Failed to emit real-time update', {
      eventType,
      error: error.message
    });
  }
};

// ==================== SOCKET SECURITY ====================

/**
 * Who a connection's sign-in cookie says it is: { id, permissions, issuedAt }, or null. It
 * never fails: Socket.IO does not hear of a middleware's failed promise.
 */
async function socketUser(socket) {
  try {
    const jwt = require('jsonwebtoken');
    const config = require('../config');
    const { extractToken, signInUserId, signedInAs } = require('../middleware/auth');
    const decoded = jwt.verify(extractToken(socket.request) || '', config.JWT_SECRET);
    const userId = signInUserId(decoded);
    if (!userId) return null;
    const found = await signedInAs(userId);
    // (removed, ended or its password changed since: as the API refuses it)
    if (!found || !found.user.mayStillEnter(decoded.iat)) return null;
    return { id: String(found.user._id), permissions: found.permissions, issuedAt: decoded.iat };
  } catch (error) {
    return null;
  }
}

/** Only signed-in users may connect: live updates carry plant data. */
const requireSignedIn = async (socket, next) => {
  const signedIn = await socketUser(socket);
  if (!signedIn) return next(new Error('unauthorized'));
  socket.userId = signedIn.id;
  socket.permissions = signedIn.permissions;
  socket.signInIssuedAt = signedIn.issuedAt;
  return next();
};

/** Closes a person's open connections at once: an administrator ended their sign-ins */
const endLiveUpdates = (userId) => {
  if (theIo) theIo.in(`user_${userId}`).disconnectSockets(true);
};

// How often open connections are looked at again
const RECHECK_MS = 60 * 1000;

/**
 * A connection is checked as it opens and can then stay open for days: this closes those of
 * anyone who was removed, is past their last day or whose password changed since, so they
 * stop receiving as the API stops answering them.
 */
async function closeEndedConnections(io) {
  const sockets = [...io.sockets.sockets.values()];
  if (!sockets.length) return;
  const people = await require('../models/User').find({ _id: { $in: [...new Set(sockets.map(socket => socket.userId))] } })
    .select('deletedAt noSignIn endsOn passwordChangedAt');
  const byId = new Map(people.map(person => [String(person._id), person]));
  for (const socket of sockets) {
    if (!byId.get(socket.userId)?.mayStillEnter(socket.signInIssuedAt)) socket.disconnect(true);
  }
}

// Rooms whose updates only some people may read: a socket joins them
// only with one of these permissions
const ROOM_PERMISSIONS = {
  quality_dashboard: ['VIEW_QUALITY_DASHBOARD', 'QUALITY_HOLD_RESPONSIBLE', 'APPROVE_QUALITY_HOLD'],
  activity_dashboard: ['MANAGE_USERS', 'VIEW_USER_STATS'],
  security: ['VIEW_SECURITY_INCIDENTS', 'MANAGE_SECURITY_INCIDENTS']
};
const mayJoin = (socket, room) => {
  const needed = ROOM_PERMISSIONS[room];
  if (!needed) return true;
  const have = socket.permissions || [];
  return have.includes('SUPER_ADMIN') || needed.some(p => have.includes(p));
};

const safeId = value => (typeof value === 'string' && /^[\w.:-]{1,100}$/.test(value) ? value : undefined);

// At most this many events from one socket per 10 seconds
const RELAY_LIMIT = 30;

/**
 * Setup Socket.IO connection handling.
 * Every update comes from the API routes (the server is the source of truth). A client
 * only joins and leaves rooms, each as its permissions allow; it never sends an update to
 * other screens (it once could, into any room, including ones it could not join).
 * @param {Object} io - Socket.IO instance
 */
const setupSocketHandlers = (io) => {
  theIo = io;
  io.use(requireSignedIn);
  setInterval(() => closeEndedConnections(io)
    .catch(error => logger.warn('Open connections not checked', { error: error.message })), RECHECK_MS).unref();

  io.on('connection', (socket) => {
    logger.info('Client connected', {
      socketId: socket.id,
      userId: socket.userId,
      totalConnections: io.sockets.sockets.size
    });

    socket.join('dashboard');
    socket.join('maintenance');
    socket.join(`user_${socket.userId}`);
    socket.join('line_updates');
    if (mayJoin(socket, 'security')) socket.join('security');

    io.to('dashboard').emit('connectionCount', io.sockets.sockets.size);

    socket.on('disconnect', (reason) => {
      logger.info('Client disconnected', { socketId: socket.id, reason });
      setTimeout(() => {
        io.to('dashboard').emit('connectionCount', io.sockets.sockets.size);
      }, 100);
    });

    // A handler that can never crash the server, with a per-socket rate limit
    let windowStart = Date.now();
    let count = 0;
    const on = (event, handler) => socket.on(event, (...args) => {
      const now = Date.now();
      if (now - windowStart > 10000) { windowStart = now; count = 0; }
      if (++count > RELAY_LIMIT) return;
      try {
        handler(...args);
      } catch (error) {
        logger.warn('Socket event ignored', { event, socketId: socket.id, error: error.message });
      }
    });
    const room = value => safeId(typeof value === 'string' ? value : String(value ?? ''));
    // The user's own room comes from the sign-in, never from what the client sends
    on('authenticate', () => {});
    on('ping', () => socket.emit('pong'));

    // Rooms for pages that want their own updates
    const ROOMS = {
      QualityDashboard: () => 'quality_dashboard',
      ActivityDashboard: () => 'activity_dashboard',
      SMEDDashboard: () => 'smed_dashboard',
      Changeover: id => id && `changeover_${id}`
    };
    for (const [name, roomFor] of Object.entries(ROOMS)) {
      on(`join${name}`, (id) => { const target = roomFor(room(id)); if (target && mayJoin(socket, target)) socket.join(target); });
      on(`leave${name}`, (id) => { const target = roomFor(room(id)); if (target) socket.leave(target); });
    }
  });
};

module.exports = {
  emitRealTimeUpdate,
  toUser,
  setupSocketHandlers,
  requireSignedIn,
  endLiveUpdates,
  closeEndedConnections
};
