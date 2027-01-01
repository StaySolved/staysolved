# StaySolved PLC gateway

StaySolved can show live values from a PLC beside a line: a door switch, a temperature, a counter. This small Node.js program is how they get there: it runs on a PC on the plant network, reads the PLC's signals over OPC UA and sends them to StaySolved.

It speaks OPC UA. The examples below use an Omron NX1P2 and Omron's tools.

**Status:** it has not been tested against real hardware in this release. Try it on one PLC before you rely on it.

## Architecture

```
┌─────────────┐      OPC UA       ┌──────────────┐      HTTP       ┌──────────────┐
│     PLC     │ ◄───────────────► │  Gateway PC  │ ◄─────────────► │  StaySolved  │
│             │  192.168.x.x:4840 │  (this app)  │                 │   server     │
└─────────────┘                   └──────────────┘                 └──────────────┘
```

## Features

- **OPC UA Subscriptions**: Real-time monitoring of PLC signals with configurable sampling rates
- **Automatic Reconnection**: Handles network interruptions gracefully
- **Local Buffering**: Stores data locally when server is unreachable, syncs when connection restored
- **Batch Updates**: Efficiently batches signal changes before sending to server
- **Heartbeat Monitoring**: Regular heartbeats to track gateway health
- **Logging**: Rotating log files with configurable levels

## Prerequisites

- Node.js 18+ installed on the Gateway PC
- Network connectivity to both the PLC and the StaySolved server
- StaySolved with the **PLC monitoring** module switched on (Setup > Plant Settings > Modules)
- A gateway added in StaySolved (it gives the `GATEWAY_ID` and the `GATEWAY_AUTH_TOKEN`; see below)
- PLC variables published via OPC UA (on an Omron NX1P2: set to "Publish Only" in Sysmac Studio)

## Installation

1. **Copy the `gateway-service` folder to your Gateway PC**

2. **Install dependencies:**
   ```bash
   cd gateway-service
   npm install
   ```

3. **Create configuration file:**
   ```bash
   cp .env.example .env
   ```

4. **Edit `.env` with your settings:**
   ```env
   # From StaySolved, after adding the gateway (below)
   GATEWAY_ID=your-gateway-id-here
   GATEWAY_AUTH_TOKEN=your-auth-token-here
   
   # Your StaySolved server's address
   SERVER_URL=http://your-server-ip:5000
   
   # Your PLC's OPC UA endpoint
   PLC_ENDPOINT=opc.tcp://192.168.1.50:4840
   ```

## Getting Gateway Credentials

1. Sign in to StaySolved as someone who may manage the PLC configuration
2. Open **Setup > PLC Configuration** and go to **Gateways**
3. Click **Add Gateway**
4. Fill in the gateway details (name, OPC UA endpoint)
5. On the new gateway, click **Token**, then **Make a new token**. The Gateway ID and the Auth Token are shown once
6. Copy the Gateway ID and Auth Token to your `.env` file

## Testing Connections

Before starting the service, test your connections:

```bash
npm run test-connection
```

This will verify:
- StaySolved server connectivity and authentication
- PLC OPC UA connection
- Network accessibility

## Browsing PLC Variables

To discover available OPC UA nodes on your PLC:

```bash
# Browse from root
npm run browse

# Browse specific node
npm run browse -- "ns=4;s=GVL"

# Browse with deeper depth
npm run browse -- "RootFolder" 5
```

Common Omron namespaces:
- `ns=4` - Global Variables (GVL)
- `ns=4;s=Programs.MainProgram` - Program variables

## Running the Service

### Development (with auto-restart):
```bash
npm run dev
```

### Production:
```bash
npm start
```

### As a Windows Service (recommended for production):

1. Install PM2:
   ```bash
   npm install -g pm2
   npm install -g pm2-windows-startup
   pm2-startup install
   ```

2. Start with PM2:
   ```bash
   pm2 start src/index.js --name "plc-gateway"
   pm2 save
   ```

3. View logs:
   ```bash
   pm2 logs plc-gateway
   ```

## Configuration Reference

| Variable | Default | Description |
|----------|---------|-------------|
| `GATEWAY_ID` | - | Gateway ID from StaySolved |
| `GATEWAY_AUTH_TOKEN` | - | Auth token from StaySolved |
| `SERVER_URL` | `http://localhost:5000` | StaySolved server URL |
| `PLC_ENDPOINT` | `opc.tcp://192.168.1.50:4840` | OPC UA endpoint |
| `SECURITY_MODE` | `None` | OPC UA security: None, Sign, SignAndEncrypt |
| `SECURITY_POLICY` | `None` | Security policy: None, Basic256Sha256, etc. |
| `PUBLISHING_INTERVAL` | `250` | OPC UA publish interval (ms) |
| `SAMPLING_INTERVAL` | `100` | OPC UA sampling interval (ms) |
| `HEARTBEAT_INTERVAL` | `30000` | Heartbeat to server (ms) |
| `BUFFER_ENABLED` | `true` | Enable local buffering |
| `BUFFER_MAX_SIZE_MB` | `100` | Max buffer size |
| `BATCH_SIZE` | `50` | Max updates per batch |
| `BATCH_TIMEOUT` | `1000` | Max wait before sending batch (ms) |
| `LOG_LEVEL` | `info` | Log level: error, warn, info, debug |

## Folder Structure

```
gateway-service/
├── src/
│   ├── config/           # Configuration management
│   ├── services/
│   │   ├── OPCUAClient.js    # OPC UA connection
│   │   ├── ServerClient.js   # StaySolved API client
│   │   ├── LocalBuffer.js    # Local file buffer
│   │   └── BatchManager.js   # Update batching
│   ├── tools/
│   │   ├── browse-plc.js     # OPC UA browser
│   │   └── test-connection.js # Connection tester
│   ├── utils/
│   │   └── logger.js         # Winston logger
│   └── index.js              # Main entry point
├── buffer/               # Local buffer storage
├── certs/                # OPC UA certificates (if needed)
├── logs/                 # Log files
├── .env                  # Configuration (create from .env.example)
├── .env.example          # Configuration template
└── package.json
```

## Troubleshooting

### "Authentication failed"
- Check `GATEWAY_AUTH_TOKEN` in `.env`
- Ensure the gateway exists in StaySolved, and is set to Active
- Make a new token (Setup > PLC Configuration > Gateways > Token) and put it in `.env`

### "Gateway not found"
- Check `GATEWAY_ID` in `.env`
- Add the gateway in StaySolved first (Setup > PLC Configuration > Gateways)

### "Connection refused" (PLC)
- Verify PLC IP address and port
- Check network connectivity: `ping <PLC_IP>`
- Ensure OPC UA server is enabled on PLC
- Check firewall settings

### "Connection refused" (Server)
- Verify `SERVER_URL` in `.env`
- Check if the StaySolved server is running
- Check firewall settings

### "No signals configured"
- Add signals in StaySolved (Setup > PLC Configuration > Signals)
- Assign signals to this gateway
- Enable monitoring for the signals

### Security connection issues
- Start with `SECURITY_MODE=None` and `SECURITY_POLICY=None`
- Once working, configure security as needed
- For secure connections, place certificates in `./certs/`

## Logs

Logs are stored in `./logs/`:
- `gateway-YYYY-MM-DD.log` - All logs
- `gateway-error-YYYY-MM-DD.log` - Errors only

View real-time logs:
```bash
tail -f logs/gateway-$(date +%Y-%m-%d).log
```

## Support

For issues related to:
- **PLC configuration**: Check Omron Sysmac Studio documentation
- **OPC UA**: Check node-opcua documentation
- **StaySolved**: Help, in the app's menu, has an article on PLC signals; for anything else, see "Getting help" in the [README](../README.md)
