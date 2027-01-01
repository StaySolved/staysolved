// gateway-service/src/services/ServerClient.js
// HTTP client for communicating with the webapp server

const axios = require('axios');
const { config } = require('../config');
const logger = require('../utils/logger');
const EventEmitter = require('events');

class ServerClient extends EventEmitter {
  constructor() {
    super();
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    this.signalCache = new Map(); // Cache of signals we're monitoring
    
    // Create axios instance with base config
    this.api = axios.create({
      baseURL: `${config.server.url}${config.server.apiBasePath}`,
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-ID': config.gateway.id,
        'X-Gateway-Token': config.gateway.authToken
      }
    });

    // Request interceptor for logging
    this.api.interceptors.request.use(
      (reqConfig) => {
        logger.debug(`API Request: ${reqConfig.method?.toUpperCase()} ${reqConfig.url}`);
        return reqConfig;
      },
      (error) => {
        logger.error('API Request Error', { error: error.message });
        return Promise.reject(error);
      }
    );

    // Response interceptor: the server answers { status: 'success', message, data: {...} }.
    // The calls below read response.data.success and the payload beside it, so lift the
    // payload up and set success here, in one place. (This client was written for an older
    // answer shape and treated every answer as "Invalid response from server".)
    this.api.interceptors.response.use(
      (response) => {
        const body = response.data;
        if (body && typeof body === 'object' && body.status === 'success' && body.success === undefined) {
          response.data = { ...(body.data && typeof body.data === 'object' ? body.data : {}), success: true, message: body.message };
        }
        return response;
      },
      (error) => {
        if (error.response) {
          logger.error('API Response Error', {
            status: error.response.status,
            data: error.response.data
          });
        } else if (error.request) {
          logger.error('API No Response', { error: error.message });
        } else {
          logger.error('API Error', { error: error.message });
        }
        return Promise.reject(error);
      }
    );
  }

  /**
   * Test connection to server and validate gateway credentials
   */
  async connect() {
    try {
      logger.server('Testing connection to server', {
        url: config.server.url,
        gatewayId: config.gateway.id
      });

      // Try to get gateway info (validates credentials)
      const response = await this.api.get(`/gateways/${config.gateway.id}`);
      
      if (response.data?.success) {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        
        logger.server('Connected to server successfully', {
          gatewayName: response.data.gateway?.name
        });

        // Start heartbeat
        this._startHeartbeat();
        
        this.emit('connected', response.data.gateway);
        return true;
      }

      throw new Error('Invalid response from server');

    } catch (error) {
      this.isConnected = false;
      
      if (error.response?.status === 401) {
        logger.error('Authentication failed - check GATEWAY_AUTH_TOKEN');
        this.emit('authError', error);
      } else if (error.response?.status === 404) {
        logger.error('Gateway not found - check GATEWAY_ID');
        this.emit('notFound', error);
      } else {
        logger.error('Failed to connect to server', {
          error: error.message
        });
        this._scheduleReconnect();
      }

      this.emit('error', error);
      return false;
    }
  }

  /**
   * Fetch signals configured for this gateway
   */
  async fetchSignals() {
    try {
      logger.server('Fetching signal configurations');

      const response = await this.api.get('/signals', {
        params: {
          gateway: config.gateway.id,
          enabledOnly: 'true'
        }
      });

      if (response.data?.success) {
        const signals = response.data.signals || [];
        
        // Update cache
        this.signalCache.clear();
        signals.forEach(signal => {
          this.signalCache.set(signal.nodeId, signal);
        });

        logger.server(`Fetched ${signals.length} signals`);
        return signals;
      }

      throw new Error('Invalid response from server');

    } catch (error) {
      logger.error('Failed to fetch signals', { error: error.message });
      throw error;
    }
  }

  /**
   * Send batch of signal value updates
   * @param {Array} updates - Array of { signalId, value, quality, sourceTimestamp }
   */
  async sendValueUpdates(updates, recordHistory = true) {
    if (!updates || updates.length === 0) return;

    try {
      const response = await this.api.post('/signals/values', {
        updates,
        recordHistory
      });

      if (response.data?.success) {
        logger.server(`Sent ${updates.length} value updates`, {
          updated: response.data.updated,
          historyRecorded: response.data.historyRecorded
        });
        return response.data;
      }

      throw new Error('Invalid response from server');

    } catch (error) {
      logger.error('Failed to send value updates', {
        error: error.message,
        updateCount: updates.length
      });
      
      // Mark as disconnected if server unreachable
      if (!error.response) {
        this.isConnected = false;
        this.emit('disconnected', { reason: 'server_unreachable' });
      }
      
      throw error;
    }
  }

  /**
   * Update gateway connection status
   */
  async updateStatus(isConnected, error = null) {
    try {
      const response = await this.api.post(`/gateways/${config.gateway.id}/status`, {
        isConnected,
        error: error?.substring?.(0, 500) || error
      });

      return response.data?.success;

    } catch (err) {
      logger.error('Failed to update gateway status', { error: err.message });
      return false;
    }
  }

  /**
   * Send heartbeat to server
   */
  async sendHeartbeat(uptimeSeconds, signalCount) {
    try {
      const response = await this.api.post(`/gateways/${config.gateway.id}/heartbeat`, {
        uptimeSeconds,
        signalCount
      });

      if (response.data?.success) {
        logger.debug('Heartbeat sent', { uptimeSeconds, signalCount });
        
        // Mark as connected if we were disconnected
        if (!this.isConnected) {
          this.isConnected = true;
          this.reconnectAttempts = 0;
          this.emit('connected');
        }
        
        return true;
      }

      return false;

    } catch (error) {
      logger.error('Heartbeat failed', { error: error.message });
      
      // Mark as disconnected
      if (!error.response) {
        this.isConnected = false;
        this.emit('disconnected', { reason: 'heartbeat_failed' });
        this._scheduleReconnect();
      }
      
      return false;
    }
  }

  /**
   * Start periodic heartbeat
   */
  _startHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }

    // Emit heartbeat event so main app can send with uptime info
    this.heartbeatTimer = setInterval(() => {
      this.emit('heartbeatDue');
    }, config.monitoring.heartbeatInterval);

    logger.server('Heartbeat started', {
      interval: config.monitoring.heartbeatInterval
    });
  }

  /**
   * Schedule reconnection attempt
   */
  _scheduleReconnect() {
    if (this.reconnectTimer) return;

    this.reconnectAttempts++;
    const delay = Math.min(
      config.server.retryDelay * Math.pow(2, this.reconnectAttempts - 1),
      config.server.maxRetryDelay
    );

    logger.server(`Scheduling reconnect in ${delay}ms`, {
      attempt: this.reconnectAttempts
    });

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      await this.connect();
    }, delay);
  }

  /**
   * Disconnect and cleanup
   */
  disconnect() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.isConnected = false;
    logger.server('Disconnected from server');
  }
}

module.exports = ServerClient;
