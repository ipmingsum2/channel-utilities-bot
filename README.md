# Channel Utilities Bot

A Discord.js bot with the `!` prefix for managing the channel where a command is run.

For a Linux server deployment through PuTTY, follow [DEPLOY.md](DEPLOY.md). The included Docker Compose service runs as a non-root user, uses a read-only root filesystem, restarts automatically, rotates logs, and keeps permission snapshots in a persistent Docker volume.

## Commands

All commands require **Manage Channels** in the current channel.

| Command | Behavior |
| --- | --- |
| `!lock [reason]` | Denies `Send Messages`, `Create Public Threads`, and `Create Private Threads` for `@everyone`. |
| `!lock [reason] --roles Role 1, Role 2` | Also locks the listed roles. Role mentions and role IDs work too. |
| `!lock [reason] \| Role 1, Role 2` | Shorter alternative to `--roles`. |
| `!unlock [reason]` | Restores the exact allow/deny/inherit values saved by `!lock`. |
| `!rename <name>` | Renames the current channel. |
| `!hide [Role 1, Role 2]` | Denies `View Channel` for `@everyone` and any listed roles. |
| `!unhide` | Restores the exact visibility values saved by `!hide`. |
| `!delete` | Immediately deletes the current channel. |
| `!nuke` | Clones the channel, moves the clone to the old position, transfers saved restore data, then deletes the original. Messages are not copied. |

Examples:

```text
!lock Server maintenance
!lock Event ended --roles Event Member, Spectator
!lock Cleaning up | @Event Member, @Spectator
!unlock Maintenance complete
!rename staff-chat
!hide Guest, 123456789012345678
!unhide
!delete
!nuke
```

For `!lock`, use `--roles` or `|` when specifying roles by name. If all extra roles are mentions, this also works:

```text
!lock Maintenance <@&123456789012345678>, <@&234567890123456789>
```

The bot keeps itself and the moderator who runs `!lock` or `!hide` able to send/view the channel so the action can be reversed. Their original member overwrites are restored by `!unlock` or `!unhide`.

Permission snapshots are stored in `data/state.json`, so they survive restarts. Only permission bits changed by a command are restored; unrelated permission changes made later are preserved.

## Setup

1. Install [Node.js](https://nodejs.org/) 18 or newer.
2. In the [Discord Developer Portal](https://discord.com/developers/applications), create an application and bot.
3. On the bot page, enable the **Message Content Intent**.
4. Invite the bot with these permissions:
   - View Channels
   - Send Messages
   - Read Message History
   - Manage Channels
5. Copy `.env.example` to `.env`, then place the bot token in `.env`.
6. Install and run:

```powershell
npm install
npm start
```

To use a different prefix, change `PREFIX` in `.env`.

## Docker quick start

After creating `.env`:

```bash
docker compose up -d --build
docker compose logs --tail=100 bot
```

No ports need to be opened for the bot. It makes an outbound connection to Discord.

## Notes

- Do not share or commit `.env`; it contains the bot token.
- Channel deletion is immediate.
- `!nuke` copies the channel configuration and permission overwrites, but Discord does not copy message history.
- If an API error interrupts a lock/hide operation, the snapshot remains saved so `!unlock`/`!unhide` can still restore affected values.
