// gateway-service/src/index.js
// Main entry point for the PLC Gateway Service

const { config, validateConfig } = require('./config');
const logger = require('./utils/logger');
const OPCUAClientService = require('./services/OPCUAClient');
const ServerClient = require('./services/ServerClient');
const LocalBuffer = require('./services/LocalBuffer');
const BatchManager = require('./services/BatchManager');

// ==================== BANNER ====================
console.log(`
╔═══════════════════════════════════════════════════════════╗
║           PLC Gateway Service v1.0.0                      ║
║   Connecting PLCs to StaySolved over OPC UA               ║
╚═══════════════════════════════════════════════════════════╝
`);

// ==================== CONFIGURATION VALIDATION ====================
const configErrors = validateConfig();
if (configErrors.length > 0) {
  console.error('\n❌ Configuration errors:');
  configErrors.forEach(err => console.error(`   - ${err}`));
  console.error('\nPlease check your .env file and try again.\n');
  process.exit(1);
}

logger.info('Configuration validated', {
  gatewayId: config.gateway.id,
  serverUrl: config.server.url,
  plcEndpoint: config.opcua.endpoint
});

// ==================== SERVICE INSTANCES ====================
const opcuaClient = new OPCUAClientService();
const serverClient = new ServerClient();
const localBuffer = new LocalBuffer();
const batchManager = new BatchManager();

// Track state
let signals = [];
let isShuttingDown = false;
let bufferDrainInProgress = false;

// ==================== EVENT HANDLERS ====================

// OPC UA Connection Events
opcuaClient.on('connected', async () => {
  logger.info('✓ OPC UA connected to PLC');
  
  // Update server with connection status
  await serverClient.updateStatus(true);
});

opcuaClient.on('disconnected', async ({ reason }) => {
  logger.warn(`✗ OPC UA disconnected: ${reason}`);
  
  // Update server with disconnection status
  if (serverClient.isConnected) {
    await serverClient.updateStatus(false, `Disconnected: ${reason}`);
  }
});

opcuaClient.on('error', (error) => {
  logger.error('OPC UA error', { error: error.message });
});

// OPC UA Value Changes
opcuaClient.on('valueChange', (update) => {
  // Add to batch manager
  batchManager.add(update);
});

// Batch Ready - send to server or buffer
batchManager.on('batchReady', async (updates) => {
  if (serverClient.isConnected) {
    try {
      await serverClient.sendValueUpdates(updates);
    } catch (error) {
      // Server send failed, buffer locally
      logger.warn('Failed to send to server, buffering locally');
      await localBuffer.write(updates);
    }
  } else {
    // Server not connected, buffer locally
    await localBuffer.write(updates);
  }
});

// Server Connection Events
serverClient.on('connected', async (gateway) => {
  logger.info('✓ Connected to webapp server', {
    gatewayName: gateway?.name
  });

  // Drain buffer if we have data
  await drainBuffer();
});

serverClient.on('disconnected', ({ reason }) => {
  logger.warn(`✗ Server disconnected: ${reason}`);
});

serverClient.on('authError', () => {
  logger.error('Authentication failed! Please check GATEWAY_AUTH_TOKEN in .env');
});

serverClient.on('notFound', () => {
  logger.error('Gateway not found! Please check GATEWAY_ID in .env');
});

// Server Heartbeat
serverClient.on('heartbeatDue', async () => {
  const uptimeSeconds = opcuaClient.getUptimeSeconds();
  const signalCount = signals.length;
  
  await serverClient.sendHeartbeat(uptimeSeconds, signalCount);
});

// ==================== BUFFER DRAIN ====================

async function drainBuffer() {
  if (bufferDrainInProgress) return;
  
  const hasData = await localBuffer.hasBufferedData();
  if (!hasData) return;

  bufferDrainInProgress = true;
  logger.info('Draining buffered data to server...');

  try {
    let totalSent = 0;
    
    for await (const batch of localBuffer.readAndClear()) {
      if (!serverClient.isConnected) {
        logger.warn('Server disconnected during buffer drain, stopping');
        break;
      }

      try {
        await serverClient.sendValueUpdates(batch);
        totalSent += batch.length;
      } catch (error) {
        logger.error('Failed to send buffered batch, will retry later');
        // Re-buffer the failed batch
        await localBuffer.write(batch);
        break;
      }
    }

    if (totalSent > 0) {
      logger.info(`Buffer drain complete, sent ${totalSent} records`);
    }

  } finally {
    bufferDrainInProgress = false;
  }
}

// ==================== SIGNAL REFRESH ====================

async function refreshSignals() {
  try {
    logger.info('Refreshing signal configurations from server...');
    
    signals = await serverClient.fetchSignals();
    
    if (signals.length === 0) {
      logger.warn('No signals configured for this gateway');
      return;
    }

    // Initialize batch manager with current values
    batchManager.initializePreviousValues(signals);

    // Subscribe to signals in OPC UA
    if (opcuaClient.isConnected) {
      await opcuaClient.subscribeToSignals(signals);
    }

    logger.info(`Monitoring ${signals.length} signals`);

  } catch (error) {
    logger.error('Failed to refresh signals', { error: error.message });
  }
}

// ==================== STARTUP SEQUENCE ====================

async function startup() {
  logger.info('Starting PLC Gateway Service...');

  try {
    // Step 1: Connect to webapp server
    logger.info('Step 1: Connecting to webapp server...');
    const serverConnected = await serverClient.connect();
    
    if (!serverConnected) {
      logger.warn('Could not connect to server, will retry in background');
    }

    // Step 2: Fetch signal configurations
    if (serverConnected) {
      logger.info('Step 2: Fetching signal configurations...');
      await refreshSignals();
    }

    // Step 3: Connect to PLC
    logger.info('Step 3: Connecting to PLC via OPC UA...');
    const plcConnected = await opcuaClient.connect();
    
    if (!plcConnected) {
      logger.warn('Could not connect to PLC, will retry in background');
    }

    // Step 4: Subscribe to signals
    if (plcConnected && signals.length > 0) {
      logger.info('Step 4: Subscribing to signals...');
      await opcuaClient.subscribeToSignals(signals);
    }

    // Step 5: Drain any buffered data
    if (serverConnected) {
      logger.info('Step 5: Checking for buffered data...');
      await drainBuffer();
    }

    // Print status
    const bufferStats = await localBuffer.getStats();
    
    logger.info('');
    logger.info('═══════════════════════════════════════════════════════');
    logger.info('  Gateway Service Started');
    logger.info('═══════════════════════════════════════════════════════');
    logger.info(`  Server:     ${serverConnected ? '✓ Connected' : '✗ Disconnected'}`);
    logger.info(`  PLC:        ${plcConnected ? '✓ Connected' : '✗ Disconnected'}`);
    logger.info(`  Signals:    ${signals.length} configured`);
    logger.info(`  Buffer:     ${bufferStats.totalRecords} records (${bufferStats.totalSizeMB} MB)`);
    logger.info('═══════════════════════════════════════════════════════');
    logger.info('');

  } catch (error) {
    logger.error('Startup failed', { error: error.message });
    throw error;
  }
}

// ==================== GRACEFUL SHUTDOWN ====================

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info(`\nReceived ${signal}, shutting down gracefully...`);

  try {
    // Flush any pending batches
    batchManager.flush();

    // Update server with disconnection
    if (serverClient.isConnected) {
      await serverClient.updateStatus(false, 'Gateway shutting down');
    }

    // Disconnect from PLC
    await opcuaClient.disconnect();

    // Disconnect from server
    serverClient.disconnect();

    // Log buffer status
    const bufferStats = await localBuffer.getStats();
    if (bufferStats.totalRecords > 0) {
      logger.info(`Buffer contains ${bufferStats.totalRecords} records that will be sent on next startup`);
    }

    logger.info('Shutdown complete');
    process.exit(0);

  } catch (error) {
    logger.error('Error during shutdown', { error: error.message });
    process.exit(1);
  }
}

// Handle shutdown signals
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error: error.message, stack: error.stack });
  shutdown('uncaughtException');
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled rejection', { reason: String(reason) });
});

// ==================== START ====================

startup().catch(error => {
  logger.error('Fatal startup error', { error: error.message });
  process.exit(1);
});
