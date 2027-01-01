// gateway-service/src/services/OPCUAClient.js
// OPC UA client for a PLC

const {
  OPCUAClient,
  MessageSecurityMode,
  SecurityPolicy,
  AttributeIds,
  TimestampsToReturn,
  DataType,
  StatusCodes
} = require('node-opcua');
const { config } = require('../config');
const logger = require('../utils/logger');
const EventEmitter = require('events');

class OPCUAClientService extends EventEmitter {
  constructor() {
    super();
    this.client = null;
    this.session = null;
    this.subscription = null;
    this.monitoredItems = new Map(); // nodeId -> monitoredItem
    this.signalMap = new Map(); // nodeId -> signal config from server
    this.isConnected = false;
    this.isConnecting = false;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.startTime = Date.now();
  }

  /**
   * Get security mode enum from string
   */
  _getSecurityMode(mode) {
    const modes = {
      'None': MessageSecurityMode.None,
      'Sign': MessageSecurityMode.Sign,
      'SignAndEncrypt': MessageSecurityMode.SignAndEncrypt
    };
    return modes[mode] || MessageSecurityMode.None;
  }

  /**
   * Get security policy enum from string
   */
  _getSecurityPolicy(policy) {
    const policies = {
      'None': SecurityPolicy.None,
      'Basic256Sha256': SecurityPolicy.Basic256Sha256,
      'Aes128_Sha256_RsaOaep': SecurityPolicy.Aes128_Sha256_RsaOaep,
      'Aes256_Sha256_RsaPss': SecurityPolicy.Aes256_Sha256_RsaPss
    };
    return policies[policy] || SecurityPolicy.None;
  }

  /**
   * Initialize the OPC UA client
   */
  async connect() {
    if (this.isConnecting) {
      logger.opcua('Connection already in progress, skipping');
      return false;
    }

    if (this.isConnected) {
      logger.opcua('Already connected');
      return true;
    }

    this.isConnecting = true;

    try {
      logger.opcua(`Connecting to PLC at ${config.opcua.endpoint}`, {
        securityMode: config.opcua.securityMode,
        securityPolicy: config.opcua.securityPolicy
      });

      // Build client options
      const clientOptions = {
        applicationName: config.opcua.applicationName,
        connectionStrategy: {
          initialDelay: 1000,
          maxRetry: 3,
          maxDelay: 5000
        },
        securityMode: this._getSecurityMode(config.opcua.securityMode),
        securityPolicy: this._getSecurityPolicy(config.opcua.securityPolicy),
        endpointMustExist: false,
        keepSessionAlive: true
      };

      // Add certificate options if configured
      if (config.opcua.certPath && config.opcua.keyPath) {
        const fs = require('fs');
        clientOptions.certificateFile = config.opcua.certPath;
        clientOptions.privateKeyFile = config.opcua.keyPath;
        
        if (config.opcua.caPath) {
          clientOptions.serverCertificate = fs.readFileSync(config.opcua.caPath);
        }
      }

      // Create client
      this.client = OPCUAClient.create(clientOptions);

      // Set up client event handlers
      this.client.on('backoff', (retry, delay) => {
        logger.opcua(`Connection backoff, retry ${retry}, delay ${delay}ms`);
      });

      this.client.on('connection_lost', () => {
        logger.opcua('Connection lost to PLC');
        this.isConnected = false;
        this.emit('disconnected', { reason: 'connection_lost' });
        this._scheduleReconnect();
      });

      this.client.on('connection_reestablished', () => {
        logger.opcua('Connection reestablished to PLC');
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.emit('connected');
      });

      // Connect to endpoint
      await this.client.connect(config.opcua.endpoint);
      logger.opcua('Connected to OPC UA server');

      // Create session (with authentication if credentials provided)
      if (config.opcua.username && config.opcua.password) {
        logger.opcua('Creating authenticated session', { username: config.opcua.username });
        this.session = await this.client.createSession({
          userName: config.opcua.username,
          password: config.opcua.password
        });
        logger.opcua('Authenticated session created', { username: config.opcua.username });
      } else {
        logger.opcua('Creating anonymous session');
        this.session = await this.client.createSession();
        logger.opcua('Anonymous session created');
      }

      // Create subscription for monitored items
      await this._createSubscription();

      this.isConnected = true;
      this.isConnecting = false;
      this.reconnectAttempts = 0;
      this.emit('connected');

      return true;

    } catch (error) {
      logger.error('Failed to connect to OPC UA server', {
        error: error.message,
        endpoint: config.opcua.endpoint
      });
      this.isConnecting = false;
      this.emit('error', error);
      this._scheduleReconnect();
      return false;
    }
  }

  /**
   * Create OPC UA subscription for monitoring
   */
  async _createSubscription() {
    if (!this.session) {
      throw new Error('No active session');
    }

    this.subscription = await this.session.createSubscription2({
      requestedPublishingInterval: config.monitoring.publishingInterval,
      requestedLifetimeCount: 100,
      requestedMaxKeepAliveCount: 10,
      maxNotificationsPerPublish: 100,
      publishingEnabled: true,
      priority: 10
    });

    this.subscription.on('started', () => {
      logger.opcua('Subscription started', {
        subscriptionId: this.subscription.subscriptionId
      });
    });

    this.subscription.on('keepalive', () => {
      logger.debug('Subscription keepalive');
    });

    this.subscription.on('terminated', () => {
      logger.opcua('Subscription terminated');
    });

    logger.opcua('Subscription created', {
      publishingInterval: config.monitoring.publishingInterval
    });
  }

  /**
   * Subscribe to a list of signals
   * @param {Array} signals - Array of signal objects from server
   */
  async subscribeToSignals(signals) {
    if (!this.subscription) {
      throw new Error('No active subscription');
    }

    logger.opcua(`Subscribing to ${signals.length} signals`);

    for (const signal of signals) {
      try {
        await this._subscribeToSignal(signal);
      } catch (error) {
        logger.error(`Failed to subscribe to signal ${signal.name}`, {
          nodeId: signal.nodeId,
          error: error.message
        });
      }
    }

    logger.opcua(`Subscribed to ${this.monitoredItems.size} signals`);
  }

  /**
   * Subscribe to a single signal
   */
  async _subscribeToSignal(signal) {
    const { nodeId, name, _id: signalId, dataType } = signal;

    // Skip if already monitoring
    if (this.monitoredItems.has(nodeId)) {
      logger.debug(`Already monitoring ${nodeId}`);
      return;
    }

    // Store signal config
    this.signalMap.set(nodeId, signal);

    // Create monitored item
    const monitoredItem = await this.subscription.monitor(
      {
        nodeId: nodeId,
        attributeId: AttributeIds.Value
      },
      {
        samplingInterval: config.monitoring.samplingInterval,
        discardOldest: true,
        queueSize: config.monitoring.queueSize
      },
      TimestampsToReturn.Both
    );

    // Handle value changes
    monitoredItem.on('changed', (dataValue) => {
      this._handleValueChange(nodeId, signalId, dataValue);
    });

    monitoredItem.on('err', (error) => {
      logger.error(`Monitored item error for ${name}`, {
        nodeId,
        error: error.message
      });
    });

    this.monitoredItems.set(nodeId, monitoredItem);
    logger.signal(`Subscribed to signal: ${name}`, { nodeId, dataType });
  }

  /**
   * Handle value change from monitored item
   */
  _handleValueChange(nodeId, signalId, dataValue) {
    const signal = this.signalMap.get(nodeId);
    
    // Extract value based on status
    let value = null;
    let quality = 'Unknown';

    if (dataValue.statusCode.equals(StatusCodes.Good)) {
      value = dataValue.value?.value;
      quality = 'Good';
    } else if (dataValue.statusCode.equals(StatusCodes.Bad)) {
      quality = 'Bad';
    } else if (dataValue.statusCode.equals(StatusCodes.Uncertain)) {
      value = dataValue.value?.value;
      quality = 'Uncertain';
    }

    const update = {
      signalId,
      nodeId,
      name: signal?.name,
      value,
      quality,
      timestamp: new Date(),
      sourceTimestamp: dataValue.sourceTimestamp || new Date(),
      serverTimestamp: dataValue.serverTimestamp,
      statusCode: dataValue.statusCode.value
    };

    logger.signal(`Value change: ${signal?.name}`, {
      value,
      quality,
      nodeId
    });

    // Emit value change event
    this.emit('valueChange', update);
  }

  /**
   * Unsubscribe from a signal
   */
  async unsubscribeFromSignal(nodeId) {
    const monitoredItem = this.monitoredItems.get(nodeId);
    if (monitoredItem) {
      await monitoredItem.terminate();
      this.monitoredItems.delete(nodeId);
      this.signalMap.delete(nodeId);
      logger.opcua(`Unsubscribed from ${nodeId}`);
    }
  }

  /**
   * Read current value of a node (one-time read)
   */
  async readValue(nodeId) {
    if (!this.session) {
      throw new Error('No active session');
    }

    const dataValue = await this.session.read({
      nodeId,
      attributeId: AttributeIds.Value
    });

    return {
      value: dataValue.value?.value,
      quality: dataValue.statusCode.equals(StatusCodes.Good) ? 'Good' : 
               dataValue.statusCode.equals(StatusCodes.Bad) ? 'Bad' : 'Uncertain',
      sourceTimestamp: dataValue.sourceTimestamp,
      serverTimestamp: dataValue.serverTimestamp
    };
  }

  /**
   * Browse available nodes (for discovery)
   */
  async browse(nodeId = 'RootFolder') {
    if (!this.session) {
      throw new Error('No active session');
    }

    const browseResult = await this.session.browse(nodeId);
    
    return browseResult.references?.map(ref => ({
      nodeId: ref.nodeId.toString(),
      browseName: ref.browseName.toString(),
      displayName: ref.displayName.text,
      nodeClass: ref.nodeClass,
      isForward: ref.isForward
    })) || [];
  }

  /**
   * Browse recursively to find all variables
   */
  async browseRecursive(nodeId = 'RootFolder', depth = 3, currentDepth = 0) {
    if (currentDepth >= depth) return [];

    const nodes = await this.browse(nodeId);
    const variables = [];

    for (const node of nodes) {
      // Only follow forward references
      if (!node.isForward) continue;

      // If it's a variable, add it
      if (node.nodeClass === 2) { // Variable
        variables.push(node);
      }

      // If it's an object or folder, recurse
      if (node.nodeClass === 1 || node.nodeClass === 61) { // Object or View
        try {
          const children = await this.browseRecursive(
            node.nodeId, 
            depth, 
            currentDepth + 1
          );
          variables.push(...children);
        } catch (e) {
          // Ignore browse errors for child nodes
        }
      }
    }

    return variables;
  }

  /**
   * Schedule reconnection attempt
   */
  _scheduleReconnect() {
    if (this.reconnectTimer) return;

    this.reconnectAttempts++;
    const delay = Math.min(
      config.opcua.retryDelay * Math.pow(2, this.reconnectAttempts - 1),
      config.opcua.maxRetryDelay
    );

    logger.opcua(`Scheduling reconnect in ${delay}ms`, {
      attempt: this.reconnectAttempts
    });

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      await this.connect();
      
      // Re-subscribe to signals if we have them
      if (this.isConnected && this.signalMap.size > 0) {
        const signals = Array.from(this.signalMap.values());
        this.monitoredItems.clear();
        await this.subscribeToSignals(signals);
      }
    }, delay);
  }

  /**
   * Get uptime in seconds
   */
  getUptimeSeconds() {
    return Math.floor((Date.now() - this.startTime) / 1000);
  }

  /**
   * Disconnect from PLC
   */
  async disconnect() {
    logger.opcua('Disconnecting from PLC');

    // Clear reconnect timer
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    // Terminate monitored items
    for (const [nodeId, item] of this.monitoredItems) {
      try {
        await item.terminate();
      } catch (e) {
        // Ignore errors during cleanup
      }
    }
    this.monitoredItems.clear();

    // Close subscription
    if (this.subscription) {
      try {
        await this.subscription.terminate();
      } catch (e) {
        // Ignore
      }
      this.subscription = null;
    }

    // Close session
    if (this.session) {
      try {
        await this.session.close();
      } catch (e) {
        // Ignore
      }
      this.session = null;
    }

    // Disconnect client
    if (this.client) {
      try {
        await this.client.disconnect();
      } catch (e) {
        // Ignore
      }
      this.client = null;
    }

    this.isConnected = false;
    this.emit('disconnected', { reason: 'manual' });
    logger.opcua('Disconnected from PLC');
  }
}

module.exports = OPCUAClientService;
