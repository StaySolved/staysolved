// server/models/ConnectorToken.js
// A token for the Claude connector (services/connectorService.js). It lets an MCP client
// such as Claude read the plant's records as one person, with that person's permissions.
// An administrator makes it and sees it once; only its hash is kept, so a copy of the
// database can't be used to read the plant's records from outside.

const mongoose = require('mongoose');

if (mongoose.models.ConnectorToken) {
  module.exports = mongoose.models.ConnectorToken;
  return;
}

const ConnectorTokenSchema = new mongoose.Schema({
  // The person the token acts as
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  // What it is for: the Claude connector (routes/mcp.js), or the read-only numbers out
  // (routes/out.js). A token of one kind is refused by the other.
  kind: {
    type: String,
    // 'display': a link that signs a wall display in with no keyboard (routes/displayLinks.js)
    enum: ['connector', 'api', 'display'],
    default: 'connector'
  },
  // The day it stops by itself (a read-only token always has one)
  expiresAt: {
    type: Date,
    default: null
  },
  // What the administrator called it ("Maria's laptop")
  label: {
    type: String,
    trim: true,
    maxlength: [100, 'Label cannot exceed 100 characters'],
    default: ''
  },
  // sha256 of the token; never sent to a browser
  tokenHash: {
    type: String,
    required: true,
    unique: true,
    select: false
  },
  // The token's last four characters, to tell tokens apart in the list
  hint: {
    type: String,
    required: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  lastUsedAt: {
    type: Date,
    default: null
  },
  // Set when an administrator revokes it: the token stops at once and stays in the list
  revokedAt: {
    type: Date,
    default: null
  },
  revokedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  }
});

module.exports = mongoose.model('ConnectorToken', ConnectorTokenSchema);
