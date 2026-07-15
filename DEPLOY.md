# Deploy with Docker through PuTTY

PuTTY is the SSH client. The Docker commands below run on your Linux server after you connect with PuTTY.

This guide assumes an Ubuntu server and a GitHub repository containing this project.

## 1. Connect to the server

Open PuTTY, enter the server IP or hostname, use port `22`, and sign in with the server account.

## 2. Install Docker and Git

Skip this section if `docker --version`, `docker compose version`, and `git --version` already work.

```bash
sudo apt update
sudo apt install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
exit
```

Reconnect with PuTTY so the Docker group membership applies, then verify:

```bash
docker --version
docker compose version
```

## 3. Clone the GitHub repository

```bash
git clone https://github.com/ipmingsum2/channel-utilities-bot.git
cd channel-utilities-bot
```

## 4. Add the Discord token

Create the local environment file. This file is excluded from Git and the Docker build context.

```bash
cp .env.example .env
nano .env
chmod 600 .env
```

Set the values, save with `Ctrl+O`, press Enter, then exit nano with `Ctrl+X`:

```dotenv
DISCORD_TOKEN=your_real_discord_bot_token
PREFIX=!
```

Never commit or paste the real token into GitHub.

## 5. Build and start

```bash
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 bot
```

The service has no web port. It connects outbound to Discord and runs in the background. Permission snapshots are kept in the persistent `bot-data` Docker volume.

Follow the live logs with:

```bash
docker compose logs -f bot
```

Press `Ctrl+C` to stop following the logs; the container continues running.

## Update after a GitHub push

```bash
cd channel-utilities-bot
git pull --ff-only
docker compose up -d --build
docker compose logs --tail=100 bot
```

## Useful commands

```bash
# Restart the bot
docker compose restart bot

# Stop the bot without deleting its persistent data volume
docker compose down

# Start it again
docker compose up -d

# Show the current service state
docker compose ps
```

Do not run `docker compose down -v` unless you intentionally want to delete the saved permission snapshots.
