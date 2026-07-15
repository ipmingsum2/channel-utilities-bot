const fs = require('node:fs');
const path = require('node:path');

class StateStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = this.#load();
  }

  #emptyData() {
    return { version: 1, modes: { lock: {}, hide: {} } };
  }

  #load() {
    if (!fs.existsSync(this.filePath)) return this.#emptyData();

    const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    if (parsed.version !== 1 || !parsed.modes?.lock || !parsed.modes?.hide) {
      throw new Error(`Unsupported or invalid state file: ${this.filePath}`);
    }
    return parsed;
  }

  #key(guildId, channelId) {
    return `${guildId}:${channelId}`;
  }

  save() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const temporaryPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(this.data, null, 2)}\n`, 'utf8');
    fs.renameSync(temporaryPath, this.filePath);
  }

  get(mode, guildId, channelId) {
    return this.data.modes[mode][this.#key(guildId, channelId)] ?? null;
  }

  set(mode, guildId, channelId, value) {
    this.data.modes[mode][this.#key(guildId, channelId)] = value;
    this.save();
  }

  remove(mode, guildId, channelId) {
    const key = this.#key(guildId, channelId);
    if (!this.data.modes[mode][key]) return false;
    delete this.data.modes[mode][key];
    this.save();
    return true;
  }

  deleteChannel(guildId, channelId) {
    const key = this.#key(guildId, channelId);
    let changed = false;

    for (const mode of Object.keys(this.data.modes)) {
      if (this.data.modes[mode][key]) {
        delete this.data.modes[mode][key];
        changed = true;
      }
    }

    if (changed) this.save();
  }

  rekeyChannel(guildId, oldChannelId, newChannelId) {
    const oldKey = this.#key(guildId, oldChannelId);
    const newKey = this.#key(guildId, newChannelId);
    let changed = false;

    for (const mode of Object.keys(this.data.modes)) {
      const snapshot = this.data.modes[mode][oldKey];
      if (!snapshot) continue;
      this.data.modes[mode][newKey] = snapshot;
      delete this.data.modes[mode][oldKey];
      changed = true;
    }

    if (changed) this.save();
  }
}

module.exports = { StateStore };
