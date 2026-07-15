const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCommand,
  parseLockArguments,
  parseRoleTokens,
} = require('../src/command-utils');

test('parseCommand handles the configured prefix and arguments', () => {
  assert.deepEqual(parseCommand('!rename staff-chat', '!'), {
    name: 'rename',
    argumentsText: 'staff-chat',
  });
  assert.equal(parseCommand('?rename staff-chat', '!'), null);
});

test('parseLockArguments supports --roles', () => {
  assert.deepEqual(parseLockArguments('Maintenance --roles @Members, @VIP'), {
    reason: 'Maintenance',
    rolesText: '@Members, @VIP',
  });
});

test('parseLockArguments supports the pipe shorthand and role mentions', () => {
  assert.deepEqual(parseLockArguments('Maintenance | Members, VIP'), {
    reason: 'Maintenance',
    rolesText: 'Members, VIP',
  });
  assert.deepEqual(parseLockArguments('Maintenance <@&12345678901234567>, <@&22345678901234567>'), {
    reason: 'Maintenance',
    rolesText: '<@&12345678901234567>, <@&22345678901234567>',
  });
});

test('parseRoleTokens splits comma-separated values', () => {
  assert.deepEqual(parseRoleTokens('Members, <@&12345678901234567>, 22345678901234567'), [
    'Members',
    '<@&12345678901234567>',
    '22345678901234567',
  ]);
});
