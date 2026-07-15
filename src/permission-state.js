const { PermissionFlagsBits } = require('discord.js');

const VALID_STATES = new Set(['allow', 'deny', 'inherit']);

function readPermissionState(overwrite, permissionName) {
  const flag = PermissionFlagsBits[permissionName];
  if (flag === undefined) {
    throw new Error(`Unknown Discord permission: ${permissionName}`);
  }

  if (!overwrite) return 'inherit';
  if (overwrite.allow.has(flag)) return 'allow';
  if (overwrite.deny.has(flag)) return 'deny';
  return 'inherit';
}

function snapshotPermissionStates(channel, targetId, permissionNames) {
  const overwrite = channel.permissionOverwrites.cache.get(targetId);
  const permissions = {};

  for (const permissionName of permissionNames) {
    permissions[permissionName] = readPermissionState(overwrite, permissionName);
  }

  return {
    hadOverwrite: Boolean(overwrite),
    permissions,
  };
}

function restorePatchFromStates(states) {
  const patch = {};

  for (const [permissionName, state] of Object.entries(states)) {
    if (!VALID_STATES.has(state)) {
      throw new Error(`Invalid stored permission state: ${state}`);
    }
    patch[permissionName] = state === 'allow' ? true : state === 'deny' ? false : null;
  }

  return patch;
}

module.exports = {
  readPermissionState,
  restorePatchFromStates,
  snapshotPermissionStates,
};
