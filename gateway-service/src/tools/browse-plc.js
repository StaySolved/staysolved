// gateway-service/src/tools/browse-plc.js
// Utility to browse available OPC UA nodes on the PLC
// Usage: npm run browse

require('dotenv').config();
const {
  OPCUAClient,
  MessageSecurityMode,
  SecurityPolicy,
  AttributeIds,
  NodeClass
} = require('node-opcua');

const endpoint = process.env.PLC_ENDPOINT || 'opc.tcp://192.168.1.50:4840';

console.log(`
╔═══════════════════════════════════════════════════════════╗
║           PLC OPC UA Browser                              ║
╚═══════════════════════════════════════════════════════════╝
`);
console.log(`Connecting to: ${endpoint}\n`);

async function browseNode(session, nodeId, indent = '') {
  try {
    const browseResult = await session.browse(nodeId);
    
    for (const ref of browseResult.references || []) {
      const nodeClassStr = NodeClass[ref.nodeClass] || ref.nodeClass;
      const prefix = ref.nodeClass === NodeClass.Variable ? '📊' : 
                     ref.nodeClass === NodeClass.Object ? '📁' : '📄';
      
      console.log(`${indent}${prefix} ${ref.browseName.toString()}`);
      console.log(`${indent}   NodeId: ${ref.nodeId.toString()}`);
      console.log(`${indent}   Class: ${nodeClassStr}`);
      
      // If it's a variable, try to read its value
      if (ref.nodeClass === NodeClass.Variable) {
        try {
          const dataValue = await session.read({
            nodeId: ref.nodeId,
            attributeId: AttributeIds.Value
          });
          const value = dataValue.value?.value;
          const dataType = dataValue.value?.dataType;
          console.log(`${indent}   Value: ${JSON.stringify(value)}`);
          console.log(`${indent}   Type: ${dataType}`);
        } catch (e) {
          console.log(`${indent}   Value: [Could not read]`);
        }
      }
      console.log('');
    }
  } catch (error) {
    console.error(`Error browsing ${nodeId}: ${error.message}`);
  }
}

async function recursiveBrowse(session, nodeId, depth = 0, maxDepth = 3, visited = new Set()) {
  if (depth >= maxDepth) return;
  if (visited.has(nodeId.toString())) return;
  visited.add(nodeId.toString());

  try {
    const browseResult = await session.browse(nodeId);
    const indent = '  '.repeat(depth);
    
    for (const ref of browseResult.references || []) {
      if (!ref.isForward) continue;
      
      const nodeClassStr = NodeClass[ref.nodeClass] || ref.nodeClass;
      const isVariable = ref.nodeClass === NodeClass.Variable;
      const isObject = ref.nodeClass === NodeClass.Object;
      
      const prefix = isVariable ? '📊' : isObject ? '📁' : '📄';
      
      // Format output
      console.log(`${indent}${prefix} ${ref.browseName.toString()}`);
      
      if (isVariable) {
        console.log(`${indent}   └─ NodeId: ${ref.nodeId.toString()}`);
        
        // Read value
        try {
          const dataValue = await session.read({
            nodeId: ref.nodeId,
            attributeId: AttributeIds.Value
          });
          const value = dataValue.value?.value;
          console.log(`${indent}   └─ Value: ${JSON.stringify(value)}`);
        } catch (e) {
          // Skip value read errors
        }
      }
      
      // Recurse into objects
      if (isObject || ref.nodeClass === NodeClass.View) {
        await recursiveBrowse(session, ref.nodeId, depth + 1, maxDepth, visited);
      }
    }
  } catch (error) {
    // Silently skip nodes we can't browse
  }
}

async function main() {
  const client = OPCUAClient.create({
    applicationName: 'PLCBrowser',
    connectionStrategy: {
      initialDelay: 1000,
      maxRetry: 3
    },
    securityMode: MessageSecurityMode.None,
    securityPolicy: SecurityPolicy.None,
    endpointMustExist: false
  });

  try {
    await client.connect(endpoint);
    console.log('✓ Connected to OPC UA server\n');

    const session = await client.createSession();
    console.log('✓ Session created\n');

    // Check command line args
    const args = process.argv.slice(2);
    const startNode = args[0] || 'RootFolder';
    const maxDepth = parseInt(args[1]) || 3;

    console.log(`Browsing from: ${startNode} (depth: ${maxDepth})\n`);
    console.log('════════════════════════════════════════════════════════\n');

    await recursiveBrowse(session, startNode, 0, maxDepth);

    console.log('\n════════════════════════════════════════════════════════');
    console.log('Browse complete.\n');

    // Tips
    console.log('💡 Tips:');
    console.log('   - To browse a specific node: npm run browse -- "ns=4;s=GVL"');
    console.log('   - To change depth: npm run browse -- "RootFolder" 5');
    console.log('   - Common namespaces for Omron:');
    console.log('     ns=4 = Global Variables (GVL)');
    console.log('     ns=4;s=Programs.MainProgram = Program variables');
    console.log('');

    await session.close();
    await client.disconnect();

  } catch (error) {
    console.error(`\n❌ Error: ${error.message}`);
    process.exit(1);
  }
}

main();
