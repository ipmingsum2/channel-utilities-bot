function parseCommand(content, prefix) {
  if (!content.startsWith(prefix)) return null;

  const body = content.slice(prefix.length).trim();
  if (!body) return null;

  const firstSpace = body.search(/\s/);
  if (firstSpace === -1) {
    return { name: body.toLowerCase(), argumentsText: '' };
  }

  return {
    name: body.slice(0, firstSpace).toLowerCase(),
    argumentsText: body.slice(firstSpace).trim(),
  };
}

function parseLockArguments(argumentsText) {
  const text = argumentsText.trim();
  if (!text) return { reason: '', rolesText: '' };

  const rolesFlag = /(?:^|\s)--roles(?:\s+|=)/i.exec(text);
  if (rolesFlag) {
    return {
      reason: text.slice(0, rolesFlag.index).trim(),
      rolesText: text.slice(rolesFlag.index + rolesFlag[0].length).trim(),
    };
  }

  const pipeIndex = text.lastIndexOf('|');
  if (pipeIndex !== -1) {
    return {
      reason: text.slice(0, pipeIndex).trim(),
      rolesText: text.slice(pipeIndex + 1).trim(),
    };
  }

  const firstRoleMention = text.search(/<@&\d{17,20}>/);
  if (firstRoleMention !== -1) {
    return {
      reason: text.slice(0, firstRoleMention).trim(),
      rolesText: text.slice(firstRoleMention).trim(),
    };
  }

  return { reason: text, rolesText: '' };
}

function parseRoleTokens(rolesText) {
  if (!rolesText.trim()) return [];
  return rolesText
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);
}

function formatAuditReason(action, user, reason = '') {
  const suffix = reason.trim() ? ` | ${reason.trim()}` : '';
  return `${action} by ${user.tag} (${user.id})${suffix}`.slice(0, 500);
}

module.exports = {
  formatAuditReason,
  parseCommand,
  parseLockArguments,
  parseRoleTokens,
};
