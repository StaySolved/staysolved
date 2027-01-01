// client/src/utils/websocketClient.js

import { io } from 'socket.io-client';
import { WS_CONNECT_TIMEOUT_MS, WS_PING_INTERVAL_MS, WS_RECONNECT_DELAY_MS, WS_MAX_RECONNECT_ATTEMPTS, WS_SYSTEM_SETTLE_MS } from '../constants/time';

class WebSocketClient {
  constructor() {
    this.socket = null;
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = WS_MAX_RECONNECT_ATTEMPTS;
    this.eventListeners = new Map();
    this.connectionStatus = {
      isConnected: false,
      connectionCount: 0,
      lastConnected: null,
      lastDisconnected: null
    };
    this.pingInterval = null;
    this.reconnectTimeout = null;
    this.user = null;
  }

  /**
   * Connects once and keeps that one socket: Socket.IO reconnects it by itself after a drop.
   * Calling this again (focus, tab shown, network back) only nudges that socket when it is
   * down, never opens a second one (a tablet once collected sockets over a
   * shift and handled every event several times).
   */
  connect(user = null) {
    // Store user for reconnection attempts
    if (user) {
      this.user = user;
    }

    // Setup browser event listeners on first connection
    if (!this.eventListenersSetup) {
      this.setupBrowserEventListeners();
      this.eventListenersSetup = true;
    }

    if (this.socket) {
      if (!this.socket.connected) this.socket.connect();
      return this.socket;
    }

    // Connect to the page's own origin (or REACT_APP_API_URL's server when set).
    // In development the dev server forwards /socket.io to port 5000 (vite.config.mjs),
    // so this also works from another device or through a tunnel that only forwards port 3000.
    const serverUrl = process.env.REACT_APP_API_URL?.replace('/api', '') || window.location.origin;

    // Start with HTTP polling, then upgrade to WebSocket (Socket.IO's default). The dev proxy
    // only forwards WebSocket upgrades after a normal HTTP request has passed through it,
    // so WebSocket-only connections never got through it.
    this.socket = io(serverUrl, {
      transports: ['polling', 'websocket'],
      upgrade: true,
      timeout: WS_CONNECT_TIMEOUT_MS,
      autoConnect: true,
      // The server only accepts signed-in users; send the sign-in cookie to an API on another origin too
      withCredentials: true
    });

    this.socket.on('connect', () => {
      this.isConnected = true;
      this.reconnectAttempts = 0;
      this.connectionStatus.isConnected = true;
      this.connectionStatus.lastConnected = new Date().toISOString();

      // Clear any pending reconnect
      if (this.reconnectTimeout) {
        clearTimeout(this.reconnectTimeout);
        this.reconnectTimeout = null;
      }

      // Start health monitoring
      this.startPingInterval();

      // Notify app of connection (screens reload what they show: events during a drop are lost)
      this.emit('websocket:connected');
    });

    this.socket.on('disconnect', (reason) => {
      this.isConnected = false;
      this.connectionStatus.isConnected = false;
      this.connectionStatus.lastDisconnected = new Date().toISOString();

      // Stop health monitoring
      this.stopPingInterval();

      this.emit('websocket:disconnected', reason);
    });

    this.socket.on('connect_error', () => {
      this.reconnectAttempts++;

      // The server refused the connection (usually an expired sign-in). Socket.IO then
      // stops for good, so renew the sign-in and try again in a moment.
      if (!this.socket.active) {
        this.emit('websocket:disconnected', 'refused');
        this.scheduleReconnect(WS_SYSTEM_SETTLE_MS * 5, true);
        return;
      }

      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        this.emit('websocket:max_reconnect_failed');
      }
    });

    // Listen for real-time updates
    this.socket.on('realTimeUpdate', (update) => {
      this.emit('realtime:update', update);
    });

    // Connection count updates
    this.socket.on('connectionCount', (count) => {
      this.connectionStatus.connectionCount = count;
      this.emit('websocket:connection_count', count);
    });

    return this.socket;
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.isConnected = false;
      this.connectionStatus.isConnected = false;
    }
    
    // Clean up intervals and timeouts
    this.stopPingInterval();
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
  }

  // Send ping to test connection
  ping() {
    if (this.socket && this.isConnected) {
      this.socket.emit('ping');
    }
  }

  // Event emitter functionality
  on(event, callback) {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, []);
    }
    this.eventListeners.get(event).push(callback);
  }

  off(event, callback) {
    if (this.eventListeners.has(event)) {
      const listeners = this.eventListeners.get(event);
      const index = listeners.indexOf(callback);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    }
  }

  emit(event, data) {
    if (this.eventListeners.has(event)) {
      this.eventListeners.get(event).forEach(callback => {
        try {
          callback(data);
        } catch (error) {
          console.error('Error in WebSocket event callback:', error);
        }
      });
    }
  }

  // Send data to server
  send(event, data) {
    if (this.socket && this.isConnected) {
      this.socket.emit(event, data);
    }
  }

  // ============= QUALITY MANAGEMENT METHODS =============
  
  // Join Quality dashboard room for real-time updates
  joinQualityDashboard() {
    if (this.socket && this.isConnected) {
      this.socket.emit('joinQualityDashboard');
    }
  }

  // Leave Quality dashboard room
  leaveQualityDashboard() {
    if (this.socket && this.isConnected) {
      this.socket.emit('leaveQualityDashboard');
    }
  }

  // ============= SMED CHANGEOVER DASHBOARD METHODS =============
  
  // Join SMED Dashboard room for real-time updates
  joinSMEDDashboard() {
    if (this.socket && this.isConnected) {
      this.socket.emit('joinSMEDDashboard');
    }
  }

  // Leave SMED Dashboard room
  leaveSMEDDashboard() {
    if (this.socket && this.isConnected) {
      this.socket.emit('leaveSMEDDashboard');
    }
  }

  // ============= USER ACTIVITY TRACKING METHODS =============
  
  // Join Activity dashboard room for admin real-time updates
  joinActivityDashboard() {
    if (this.socket && this.isConnected) {
      this.socket.emit('joinActivityDashboard');
    }
  }

  // Leave Activity dashboard room
  leaveActivityDashboard() {
    if (this.socket && this.isConnected) {
      this.socket.emit('leaveActivityDashboard');
    }
  }

  getConnectionStatus() {
    return {
      ...this.connectionStatus,
      socketId: this.socket?.id,
      reconnectAttempts: this.reconnectAttempts
    };
  }

  // Health monitoring with ping/pong
  startPingInterval() {
    // Ping periodically to detect connection health
    this.pingInterval = setInterval(() => {
      if (this.isConnected) {
        this.ping();
      }
    }, WS_PING_INTERVAL_MS);
  }

  stopPingInterval() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  // Schedule reconnection attempt: the same socket, after renewing the sign-in when asked
  scheduleReconnect(delay = WS_RECONNECT_DELAY_MS, renewSignIn = false) {
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
    }

    this.reconnectTimeout = setTimeout(async () => {
      this.reconnectTimeout = null;
      if (!this.user || !this.socket || this.socket.connected) return;
      if (renewSignIn) {
        try {
          const { api } = await import('./apiClient');
          await api.auth.refreshToken();
        } catch {
          // Signed out: the app sends the person to sign in, and connects again after
        }
      }
      this.socket?.connect();
    }, delay);
  }

  // Setup browser event listeners for automatic reconnection
  setupBrowserEventListeners() {
    // Handle tab visibility changes (sleep/wake, tab switching)
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.isConnected) {
        setTimeout(() => {
          if (!this.isConnected && this.user) {
            this.connect(this.user);
          }
        }, WS_SYSTEM_SETTLE_MS); // Small delay to let system settle
      }
    });

    // Handle online/offline events
    window.addEventListener('online', () => {
      if (!this.isConnected && this.user) {
        this.connect(this.user);
      }
    });

    window.addEventListener('offline', () => {
      this.emit('websocket:network_offline');
    });

    // Handle page focus (for additional reliability)
    window.addEventListener('focus', () => {
      if (!this.isConnected && this.user) {
        setTimeout(() => {
          if (!this.isConnected) {
            this.connect(this.user);
          }
        }, 500);
      }
    });
  }
}

// Singleton instance
const websocketClient = new WebSocketClient();
export default websocketClient;
