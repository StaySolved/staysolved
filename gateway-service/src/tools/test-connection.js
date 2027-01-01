// gateway-service/src/tools/test-connection.js
// Test connections to both PLC and server
// Usage: npm run test-connection

require('dotenv').config();
const axios = require('axios');
const {
  OPCUAClient,
  MessageSecurityMode,
  SecurityPolicy
} = require('node-opcua');
const { config, validateConfig } = require('../config');

console.log(`
╔═══════════════════════════════════════════════════════════╗
║           Connection Test Utility                         ║
╚═══════════════════════════════════════════════════════════╝
`);

async function testServerConnection() {
  console.log('┌─────────────────────────────────────────────────────────┐');
  console.log('│  Testing Server Connection                              │');
  console.log('└─────────────────────────────────────────────────────────┘\n');

  console.log(`  URL: ${config.server.url}`);
  console.log(`  Gateway ID: ${config.gateway.id}`);
  console.log(`  Auth Token: ${config.gateway.authToken ? '[SET]' : '[NOT SET]'}`);
  console.log('');

  try {
    // First, test basic connectivity
    console.log('  1. Testing basic connectivity...');
    const healthCheck = await axios.get(`${config.server.url}/api/health`, {
      timeout: 5000
    }).catch(() => null);

    if (healthCheck) {
      console.log('     ✓ Server is reachable');
    } else {
      console.log('     ⚠ Could not reach /api/health endpoint (may be OK)');
    }

    // Test gateway endpoint
    console.log('  2. Testing gateway authentication...');
    const response = await axios.get(
      `${config.server.url}${config.server.apiBasePath}/gateways/${config.gateway.id}`,
      {
        headers: {
          'X-Gateway-ID': config.gateway.id,
          'X-Gateway-Token': config.gateway.authToken
        },
        timeout: 10000
      }
    );

    if (response.data?.success) {
      console.log('     ✓ Gateway authenticated successfully');
      console.log(`     ✓ Gateway name: ${response.data.gateway?.name}`);
      console.log(`     ✓ Gateway endpoint: ${response.data.gateway?.endpoint}`);
      return true;
    }

  } catch (error) {
    if (error.response?.status === 401) {
      console.log('     ✗ Authentication failed - check GATEWAY_AUTH_TOKEN');
    } else if (error.response?.status === 404) {
      console.log('     ✗ Gateway not found - check GATEWAY_ID');
    } else if (error.code === 'ECONNREFUSED') {
      console.log('     ✗ Connection refused - is the server running?');
    } else if (error.code === 'ENOTFOUND') {
      console.log('     ✗ Host not found - check SERVER_URL');
    } else {
      console.log(`     ✗ Error: ${error.message}`);
    }
    return false;
  }
}

async function testPLCConnection() {
  console.log('\n┌─────────────────────────────────────────────────────────┐');
  console.log('│  Testing PLC Connection (OPC UA)                        │');
  console.log('└─────────────────────────────────────────────────────────┘\n');

  console.log(`  Endpoint: ${config.opcua.endpoint}`);
  console.log(`  Security Mode: ${config.opcua.securityMode}`);
  console.log(`  Security Policy: ${config.opcua.securityPolicy}`);
  console.log('');

  const client = OPCUAClient.create({
    applicationName: 'ConnectionTest',
    connectionStrategy: {
      initialDelay: 1000,
      maxRetry: 2,
      maxDelay: 3000
    },
    securityMode: MessageSecurityMode[config.opcua.securityMode] || MessageSecurityMode.None,
    securityPolicy: SecurityPolicy[config.opcua.securityPolicy] || SecurityPolicy.None,
    endpointMustExist: false
  });

  try {
    console.log('  1. Connecting to OPC UA server...');
    await client.connect(config.opcua.endpoint);
    console.log('     ✓ Connected successfully');

    console.log('  2. Creating session...');
    const session = await client.createSession();
    console.log('     ✓ Session created');

    console.log('  3. Getting server info...');
    const serverStatus = await session.readNamespaceArray();
    console.log('     ✓ Server namespaces:');
    serverStatus.forEach((ns, i) => {
      console.log(`        [${i}] ${ns}`);
    });

    console.log('  4. Browsing root...');
    const browseResult = await session.browse('RootFolder');
    console.log(`     ✓ Found ${browseResult.references?.length || 0} root nodes`);

    await session.close();
    await client.disconnect();
    return true;

  } catch (error) {
    if (error.message.includes('ECONNREFUSED')) {
      console.log('     ✗ Connection refused - is the PLC powered on and network accessible?');
    } else if (error.message.includes('ETIMEDOUT')) {
      console.log('     ✗ Connection timed out - check IP address and network');
    } else if (error.message.includes('security')) {
      console.log('     ✗ Security error - try SECURITY_MODE=None and SECURITY_POLICY=None');
    } else {
      console.log(`     ✗ Error: ${error.message}`);
    }

    try {
      await client.disconnect();
    } catch (e) {
      // Ignore disconnect errors
    }
    return false;
  }
}

async function main() {
  // Validate config first
  const configErrors = validateConfig();
  
  if (configErrors.length > 0) {
    console.log('┌─────────────────────────────────────────────────────────┐');
    console.log('│  Configuration Errors                                   │');
    console.log('└─────────────────────────────────────────────────────────┘\n');
    configErrors.forEach(err => console.log(`  ✗ ${err}`));
    console.log('\nPlease fix these errors in your .env file and try again.\n');
    process.exit(1);
  }

  console.log('Configuration validated ✓\n');

  // Test connections
  const serverOK = await testServerConnection();
  const plcOK = await testPLCConnection();

  // Summary
  console.log('\n┌─────────────────────────────────────────────────────────┐');
  console.log('│  Summary                                                 │');
  console.log('└─────────────────────────────────────────────────────────┘\n');
  console.log(`  Server Connection: ${serverOK ? '✓ OK' : '✗ FAILED'}`);
  console.log(`  PLC Connection:    ${plcOK ? '✓ OK' : '✗ FAILED'}`);
  console.log('');

  if (serverOK && plcOK) {
    console.log('  🎉 All connections successful! Ready to start the gateway service.\n');
    console.log('  Run: npm start\n');
  } else {
    console.log('  ⚠ Some connections failed. Please fix the issues above.\n');
  }

  process.exit(serverOK && plcOK ? 0 : 1);
}

main().catch(error => {
  console.error(`\nFatal error: ${error.message}`);
  process.exit(1);
});
