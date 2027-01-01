// models/ChannelSettings.js
// The plant's own channels as set in the app (services/channelService.js): the address of
// a Slack or Teams webhook, another system's webhook with its secret, a Telegram bot and
// group. One record. Each value is kept encrypted (utils/secretBox.js); a channel with
// nothing here follows the server's own settings.
const mongoose = require('mongoose');

const ChannelSettingsSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  // { [channel]: { [field]: encrypted value } }
  channels: { type: mongoose.Schema.Types.Mixed, default: {} },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true, minimize: false });

module.exports = mongoose.model('ChannelSettings', ChannelSettingsSchema);
