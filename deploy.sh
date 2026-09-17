#!/bin/bash
# ─────────────────────────────────────────────────────────
#  MMI Lab - Server Deploy Script
#  Run this on the PowerEdge R730 server to update the site.
#  Usage:  ./deploy.sh
# ─────────────────────────────────────────────────────────
set -e

echo ""
echo "═══════════════════════════════════════════"
echo "  MMI Lab - Deploying latest version..."
echo "═══════════════════════════════════════════"
echo ""

# 1. Pull latest code from GitHub, then restart this script from the freshly pulled copy.
#    Bash has already read the old version into memory, so without the re-exec a pull that
#    changes deploy.sh would still run the previous deploy steps.
cd "$(dirname "$0")"
if [ -z "$MMILAB_DEPLOY_PULLED" ]; then
  echo "▶ Pulling latest code from Git..."
  git pull origin main
  echo ""
  MMILAB_DEPLOY_PULLED=1 exec bash "$0" "$@"
fi

# 2. Validate the nginx config BEFORE stopping anything - a typo here would otherwise take
#    the whole site down. The API host only exists on the compose network, so map it locally.
echo "▶ Checking nginx config..."
docker run --rm --add-host api:127.0.0.1 \
  -v "$PWD/nginx/default.conf:/etc/nginx/conf.d/default.conf:ro" \
  nginx:alpine nginx -t -q
echo "  ✓ nginx config OK"
echo ""

# 3. Choose the tunnel: the permanent named tunnel when a token is configured, otherwise the
#    quick tunnel so the site is still reachable (at a temporary URL) while setup is incomplete.
TOKEN=$(grep -E '^TUNNEL_TOKEN=' .env 2>/dev/null | cut -d= -f2- | tr -d '"'"'"' ')
PUBLIC_URL=$(grep -E '^PUBLIC_URL=' .env 2>/dev/null | cut -d= -f2- | tr -d '"'"'"' ' | sed 's:/*$::')
if [ ${#TOKEN} -gt 50 ]; then
  TUNNEL_MODE=named
else
  TUNNEL_MODE=quick
  echo "  ! TUNNEL_TOKEN is not set in .env - using the temporary quick tunnel."
  echo ""
fi

# 4. Tear down old containers completely, including any from the other tunnel profile and
#    services that no longer exist (e.g. the old Tailscale container).
echo "▶ Stopping old containers..."
COMPOSE_PROFILES=named,quick docker compose down --remove-orphans
echo ""

# 5. Rebuild and start fresh
echo "▶ Rebuilding and starting containers ($TUNNEL_MODE tunnel)..."
COMPOSE_PROFILES=$TUNNEL_MODE docker compose up --build -d --remove-orphans
echo ""

# 6. Wait for API health check to pass
echo "▶ Waiting for API to start..."
sleep 15
COMPOSE_PROFILES=$TUNNEL_MODE docker compose ps

echo ""
echo "▶ Checking API health..."
curl -sf http://localhost:8080/api/health && echo " ✓ API is healthy" || echo " ✗ API not ready yet - check: docker logs mmilab-api"
echo ""

# 7. Report the public URL
if [ "$TUNNEL_MODE" = quick ]; then
  sleep 5
  SITE_URL=$(docker logs mmilab-cloudflare-quick 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1)
fi

echo "═══════════════════════════════════════════"
echo "  ✓ Deploy complete!"
echo ""
echo "  Local:     http://$(hostname -I | awk '{print $1}'):$(grep HOST_PORT .env 2>/dev/null | cut -d= -f2 || echo 8080)"
if [ "$TUNNEL_MODE" = named ]; then
  echo "  Public:    ${PUBLIC_URL:-(set PUBLIC_URL in .env to show it here)}"
  [ -n "$PUBLIC_URL" ] && echo "  Login:     $PUBLIC_URL/login.html"
else
  echo "  Temporary: ${SITE_URL:-not ready yet - run: bash get-url.sh}  (changes on restart)"
fi
echo "═══════════════════════════════════════════"
echo ""
