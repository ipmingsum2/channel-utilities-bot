const test = require('node:test');
const assert = require('node:assert/strict');
const { PermissionFlagsBits, PermissionsBitField } = require('discord.js');
const {
  readPermissionState,
  restorePatchFromStates,
} = require('../src/permission-state');

test('permission states distinguish allow, deny, and inherit', () => {
  const overwrite = {
    allow: new PermissionsBitField([PermissionFlagsBits.SendMessages]),
    deny: new PermissionsBitField([PermissionFlagsBits.CreatePublicThreads]),
  };

  assert.equal(readPermissionState(overwrite, 'SendMessages'), 'allow');
  assert.equal(readPermissionState(overwrite, 'CreatePublicThreads'), 'deny');
  assert.equal(readPermissionState(overwrite, 'CreatePrivateThreads'), 'inherit');
});

test('stored states produce a Discord permission overwrite patch', () => {
  assert.deepEqual(
    restorePatchFromStates({
      SendMessages: 'allow',
      CreatePublicThreads: 'deny',
      CreatePrivateThreads: 'inherit',
    }),
    {
      SendMessages: true,
      CreatePublicThreads: false,
      CreatePrivateThreads: null,
    },
  );
});
