# StaySolved connector: the local connection

StaySolved has a connector that lets a person ask Claude about the plant's own records: issues, how they were fixed and their root causes, preventive maintenance, changeovers and quality holds. It speaks MCP, the Model Context Protocol.

Claude's servers can only reach a StaySolved that is on the internet. Most plants keep theirs on the plant network. This small program is for them: Claude Desktop starts it on your computer, and it passes each request to StaySolved over the plant network and passes the answer back.

It holds no logic and no data of its own, and it never calls an AI provider. What you can read is decided by StaySolved: you see what your own role may see, and nothing can be changed.

**Know before you switch it on:** what Claude reads leaves the plant's server and goes to Anthropic, under your plant's own Claude account and its terms.

**Status:** tested with the MCP project's own client (`server/tests/connector.test.js`). It has not been tried in Claude Desktop itself yet. The steps below follow the MCP documentation for connecting a local server.

## What you need

- StaySolved with the **Claude connector (MCP)** module switched on (Setup > Plant Settings > Modules).
- A connector token. An administrator makes it for you in Plant Settings and gives it to you once.
- Your computer on the plant network, with [Node.js](https://nodejs.org) 18 or later.
- Claude Desktop.

## Set it up

1. Copy this `connector` folder to your computer and install what it needs:

   ```bash
   cd connector
   npm install
   ```

2. In Claude Desktop, open the Claude menu in your system's menu bar, choose **Settings...**, go to **Developer** and click **Edit Config**. That opens `claude_desktop_config.json`:

   - macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
   - Windows: `%APPDATA%\Claude\claude_desktop_config.json`
   - Linux: `~/.config/Claude/claude_desktop_config.json`

3. Add StaySolved to it. Use the full path to `staysolved-connector.js` on your computer, your plant's StaySolved address and your token:

   ```json
   {
     "mcpServers": {
       "staysolved": {
         "command": "node",
         "args": ["C:\\Users\\you\\connector\\staysolved-connector.js"],
         "env": {
           "STAYSOLVED_URL": "http://plant-server:5000",
           "STAYSOLVED_TOKEN": "ssc_your_token"
         }
       }
     }
   }
   ```

4. Quit Claude Desktop completely and start it again.

5. Ask it something about the plant: "Which problems came back most often on Line 3 in the last four weeks, and what fixed them?"

## If it doesn't work

Claude Desktop keeps a log for each local server (`mcp-server-staysolved.log`, in `~/Library/Logs/Claude` on macOS, `%APPDATA%\Claude\logs` on Windows, `~/.config/Claude/logs` on Linux). This program writes the reason there:

| It says | What to do |
|---|---|
| StaySolved could not be reached | Check `STAYSOLVED_URL`, and that this computer is on the plant network. |
| StaySolved did not accept the connector token | The token was mistyped or revoked. Ask an administrator for a new one. |
| The Claude connector is switched off | An administrator switches it on in Plant Settings > Modules. |
| Too many requests | Wait a minute and ask again. |

## Keep the token safe

The token reads the plant's records as you. Don't share it or put it in a shared file. If the computer is lost or you no longer need it, ask an administrator to revoke it: it stops at once.
