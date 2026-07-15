const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { StateStore } = require('../src/state-store');

test('StateStore persists, rekeys, and deletes snapshots', () => {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'channel-utilities-'));
  const statePath = path.join(temporaryDirectory, 'state.json');

  try {
    const store = new StateStore(statePath);
    const snapshot = { createdAt: 'test', entries: { role: { id: '1' } } };
    store.set('lock', 'guild', 'old-channel', snapshot);

    const reloaded = new StateStore(statePath);
    assert.deepEqual(reloaded.get('lock', 'guild', 'old-channel'), snapshot);

    reloaded.rekeyChannel('guild', 'old-channel', 'new-channel');
    assert.equal(reloaded.get('lock', 'guild', 'old-channel'), null);
    assert.deepEqual(reloaded.get('lock', 'guild', 'new-channel'), snapshot);

    reloaded.deleteChannel('guild', 'new-channel');
    assert.equal(reloaded.get('lock', 'guild', 'new-channel'), null);
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});
