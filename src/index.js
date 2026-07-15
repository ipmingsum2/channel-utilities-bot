require('dotenv').config({ quiet: true });

const path = require('node:path');
const {
  Client,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
} = require('discord.js');
const {
  formatAuditReason,
  parseCommand,
  parseLockArguments,
  parseRoleTokens,
} = require('./command-utils');
const {
  restorePatchFromStates,
  snapshotPermissionStates,
} = require('./permission-state');
const { StateStore } = require('./state-store');

const PREFIX = process.env.PREFIX || '!';
const TOKEN = process.env.DISCORD_TOKEN;
const LOCK_PERMISSIONS = [
  'SendMessages',
  'CreatePublicThreads',
  'CreatePrivateThreads',
];
const HIDE_PERMISSIONS = ['ViewChannel'];
const COMMANDS = new Set(['lock', 'unlock', 'rename', 'hide', 'unhide', 'delete', 'nuke']);

if (!TOKEN || TOKEN === 'put_your_bot_token_here') {
  console.error('DISCORD_TOKEN is missing. Copy .env.example to .env and add your token.');
  process.exit(1);
}

const store = new StateStore(path.join(__dirname, '..', 'data', 'state.json'));
const channelQueues = new Map();
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

function supportsPermissionOverwrites(channel) {
  return Boolean(channel.permissionOverwrites) && !channel.isThread();
}

function queueForChannel(channelId, task) {
  const previous = channelQueues.get(channelId) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(task);
  channelQueues.set(channelId, current);

  const cleanUp = () => {
    if (channelQueues.get(channelId) === current) channelQueues.delete(channelId);
  };
  current.then(cleanUp, cleanUp);

  return current;
}

function reply(message, content) {
  return message.reply({
    content: content.slice(0, 1_900),
    allowedMentions: { parse: [], repliedUser: false },
  });
}

function roleLabel(role) {
  return role.id === role.guild.id ? '@everyone' : `@${role.name}`;
}

function resolveRoles(guild, rolesText) {
  const tokens = parseRoleTokens(rolesText);
  const roles = [];

  for (const token of tokens) {
    const mentionMatch = /^<@&(\d{17,20})>$/.exec(token);
    const rawIdMatch = /^(\d{17,20})$/.exec(token);
    const id = mentionMatch?.[1] ?? rawIdMatch?.[1];

    if (id) {
      const role = guild.roles.cache.get(id);
      if (!role) throw new Error(`I could not find the role \`${token}\`.`);
      roles.push(role);
      continue;
    }

    const normalizedName = token.replace(/^@/, '').toLowerCase();
    const matches = guild.roles.cache.filter(
      (role) => role.name.toLowerCase() === normalizedName,
    );

    if (matches.size === 0) {
      throw new Error(`I could not find the role \`${token}\`.`);
    }
    if (matches.size > 1) {
      throw new Error(`More than one role is named \`${token}\`; mention it or use its ID.`);
    }
    roles.push(matches.first());
  }

  return [...new Map(roles.map((role) => [role.id, role])).values()];
}

function targetKey(type, id) {
  return `${type}:${id}`;
}

async function applyMode({ channel, mode, permissionNames, deniedRoles, exemptMembers, reason }) {
  const guildId = channel.guild.id;
  const existing = store.get(mode, guildId, channel.id);
  const snapshot = existing ?? {
    createdAt: new Date().toISOString(),
    entries: {},
  };

  const changes = [];
  // Exempt the bot and command runner before hiding/locking @everyone. In
  // particular, this prevents the bot from losing access halfway through hide.
  for (const member of exemptMembers) {
    changes.push({ subject: member, type: 'member', value: true, permissionNames });
  }
  for (const role of deniedRoles) {
    changes.push({ subject: role, type: 'role', value: false, permissionNames });
  }

  for (const change of changes) {
    const key = targetKey(change.type, change.subject.id);
    let entry = snapshot.entries[key];

    if (!entry) {
      const captured = snapshotPermissionStates(channel, change.subject.id, change.permissionNames);
      entry = {
        id: change.subject.id,
        type: change.type,
        hadOverwrite: captured.hadOverwrite,
        permissions: captured.permissions,
      };
      snapshot.entries[key] = entry;
    } else {
      const missingNames = change.permissionNames.filter(
        (permissionName) => entry.permissions[permissionName] === undefined,
      );
      if (missingNames.length) {
        Object.assign(
          entry.permissions,
          snapshotPermissionStates(channel, change.subject.id, missingNames).permissions,
        );
      }
    }
  }

  // Save the original values before the API calls, so a restart can never lose restoration data.
  store.set(mode, guildId, channel.id, snapshot);

  for (const change of changes) {
    const patch = Object.fromEntries(
      change.permissionNames.map((permissionName) => [permissionName, change.value]),
    );
    await channel.permissionOverwrites.edit(change.subject, patch, { reason });
  }
}

async function resolveStoredSubject(guild, entry) {
  if (entry.type === 'role') return guild.roles.cache.get(entry.id) ?? null;
  if (entry.id === guild.members.me?.id) return guild.members.me;

  try {
    return await guild.members.fetch(entry.id);
  } catch (error) {
    if (error.code === 10007) return null; // Unknown Member: they left the server.
    throw error;
  }
}

async function restoreMode(channel, mode, reason) {
  const guildId = channel.guild.id;
  const snapshot = store.get(mode, guildId, channel.id);
  if (!snapshot) return false;

  const botMemberId = channel.guild.members.me?.id;
  const entries = Object.values(snapshot.entries).sort((left, right) => {
    const rank = (entry) => {
      if (entry.type === 'role') return 0;
      if (entry.id === botMemberId) return 2;
      return 1;
    };
    return rank(left) - rank(right);
  });

  // Restore role overwrites first and the bot's member overwrite last, keeping
  // the bot able to finish even when the original channel was already hidden.
  for (const entry of entries) {
    const subject = await resolveStoredSubject(channel.guild, entry);
    if (!subject) continue;

    await channel.permissionOverwrites.edit(
      subject,
      restorePatchFromStates(entry.permissions),
      { reason },
    );

    // Remove empty entries, including ones shared by lock and hide snapshots restored
    // in the opposite order. Empty overwrites do not grant or deny any permission.
    const restoredOverwrite = channel.permissionOverwrites.cache.get(entry.id);
    if (
      restoredOverwrite
      && restoredOverwrite.allow.bitfield === 0n
      && restoredOverwrite.deny.bitfield === 0n
    ) {
      await channel.permissionOverwrites.delete(subject, reason);
    }
  }

  store.remove(mode, guildId, channel.id);
  return true;
}

async function handleLock(message, argumentsText) {
  const parsed = parseLockArguments(argumentsText);
  const extraRoles = resolveRoles(message.guild, parsed.rolesText);
  const deniedRoles = [message.guild.roles.everyone, ...extraRoles]
    .filter((role, index, roles) => roles.findIndex((item) => item.id === role.id) === index);
  const exemptMembers = [message.guild.members.me, message.member]
    .filter(Boolean)
    .filter((member, index, members) => members.findIndex((item) => item.id === member.id) === index);
  const auditReason = formatAuditReason('Channel locked', message.author, parsed.reason);

  await applyMode({
    channel: message.channel,
    mode: 'lock',
    permissionNames: LOCK_PERMISSIONS,
    deniedRoles,
    exemptMembers,
    reason: auditReason,
  });

  const roleSummary = deniedRoles.map(roleLabel).join(', ');
  const reasonSummary = parsed.reason ? ` Reason: ${parsed.reason}` : '';
  await reply(message, `🔒 Channel locked for ${roleSummary}.${reasonSummary}`);
}

async function handleUnlock(message, argumentsText) {
  const auditReason = formatAuditReason('Channel unlocked', message.author, argumentsText);
  const restored = await restoreMode(message.channel, 'lock', auditReason);
  if (!restored) {
    await reply(message, 'This channel does not have a saved lock state.');
    return;
  }

  const reasonSummary = argumentsText ? ` Reason: ${argumentsText}` : '';
  await reply(message, `🔓 Original lock permissions restored.${reasonSummary}`);
}

async function handleRename(message, argumentsText) {
  const name = argumentsText.trim();
  if (!name) throw new Error(`Usage: \`${PREFIX}rename <name>\``);
  if (name.length > 100) throw new Error('Channel names cannot be longer than 100 characters.');

  await message.channel.setName(
    name,
    formatAuditReason(`Channel renamed to ${name}`, message.author),
  );
  await reply(message, `✅ Channel renamed to **${message.channel.name}**.`);
}

async function handleHide(message, argumentsText) {
  const extraRoles = resolveRoles(message.guild, argumentsText);
  const deniedRoles = [message.guild.roles.everyone, ...extraRoles]
    .filter((role, index, roles) => roles.findIndex((item) => item.id === role.id) === index);
  const exemptMembers = [message.guild.members.me, message.member]
    .filter(Boolean)
    .filter((member, index, members) => members.findIndex((item) => item.id === member.id) === index);
  const auditReason = formatAuditReason('Channel hidden', message.author);

  await applyMode({
    channel: message.channel,
    mode: 'hide',
    permissionNames: HIDE_PERMISSIONS,
    deniedRoles,
    exemptMembers,
    reason: auditReason,
  });

  await reply(message, `🙈 Channel hidden from ${deniedRoles.map(roleLabel).join(', ')}.`);
}

async function handleUnhide(message) {
  const restored = await restoreMode(
    message.channel,
    'hide',
    formatAuditReason('Channel unhidden', message.author),
  );
  if (!restored) {
    await reply(message, 'This channel does not have a saved hide state.');
    return;
  }
  await reply(message, '👀 Original visibility permissions restored.');
}

async function handleDelete(message) {
  const channel = message.channel;
  const guildId = channel.guild.id;
  const channelId = channel.id;
  await channel.delete(formatAuditReason('Channel deleted', message.author));
  store.deleteChannel(guildId, channelId);
}

async function handleNuke(message) {
  const oldChannel = message.channel;
  const oldPosition = oldChannel.rawPosition;
  const auditReason = formatAuditReason('Channel nuked', message.author);
  const clonedChannel = await oldChannel.clone({ reason: auditReason });

  try {
    await clonedChannel.setPosition(oldPosition);
  } catch (error) {
    console.warn(`Could not restore position for nuked channel ${clonedChannel.id}:`, error);
  }

  store.rekeyChannel(oldChannel.guild.id, oldChannel.id, clonedChannel.id);

  try {
    await oldChannel.delete(auditReason);
  } catch (error) {
    store.rekeyChannel(oldChannel.guild.id, clonedChannel.id, oldChannel.id);
    await clonedChannel.delete('Nuke rollback: original channel could not be deleted').catch(() => undefined);
    throw error;
  }

  if (clonedChannel.isTextBased()) {
    await clonedChannel.send({
      content: `💥 Channel nuked by ${message.author}.`,
      allowedMentions: { parse: [] },
    });
  }
}

const handlers = {
  lock: handleLock,
  unlock: handleUnlock,
  rename: handleRename,
  hide: handleHide,
  unhide: handleUnhide,
  delete: handleDelete,
  nuke: handleNuke,
};

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Channel Utilities is online as ${readyClient.user.tag} with prefix ${PREFIX}`);
});

client.on(Events.MessageCreate, async (message) => {
  if (!message.inGuild() || message.author.bot) return;

  const command = parseCommand(message.content, PREFIX);
  if (!command || !COMMANDS.has(command.name)) return;

  if (!supportsPermissionOverwrites(message.channel)) {
    await reply(message, 'This command can only be used in a non-thread server channel.');
    return;
  }

  if (!message.member.permissionsIn(message.channel).has(PermissionFlagsBits.ManageChannels)) {
    await reply(message, 'You need the **Manage Channels** permission to use this command.');
    return;
  }

  const botMember = message.guild.members.me;
  if (!botMember?.permissionsIn(message.channel).has(PermissionFlagsBits.ManageChannels)) {
    await reply(message, 'I need the **Manage Channels** permission in this channel.');
    return;
  }

  try {
    await queueForChannel(message.channel.id, () => handlers[command.name](message, command.argumentsText));
  } catch (error) {
    console.error(`Command ${command.name} failed in ${message.guild.id}/${message.channel.id}:`, error);
    const detail = error instanceof Error ? error.message : 'Unknown error';
    if (message.channel.isTextBased()) {
      await reply(message, `❌ ${detail}`).catch(() => undefined);
    }
  }
});

function shutDown(signal) {
  console.log(`Received ${signal}; closing the Discord connection.`);
  client.destroy();
  process.exit(0);
}

process.once('SIGTERM', () => shutDown('SIGTERM'));
process.once('SIGINT', () => shutDown('SIGINT'));

client.login(TOKEN).catch((error) => {
  console.error('Discord login failed:', error);
  process.exit(1);
});
