#!/bin/bash
# Print the public URLs of the MMI Lab site and whether each tunnel is actually up.
# Containers: mmilab-cloudflare (quick tunnel, URL changes on restart)
#             mmilab-tailscale  (funnel, permanent URL)

line() { echo "──────────────────────────────────────────────"; }
# The Tailscale image puts its socket at /tmp; the CLI fails without --socket (see docker-compose healthcheck)
running() { [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = "true" ]; }

line
echo "  MMI Lab - Public URLs"
line

# ── Cloudflare quick tunnel ──
echo ""
echo "  Fast URL (Cloudflare, changes on restart):"
if running mmilab-cloudflare; then
  CF_URL=$(docker logs mmilab-cloudflare 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1)
  if [ -n "$CF_URL" ]; then
    echo "    $CF_URL"
    echo "    Login: $CF_URL/login.html"
  else
    echo "    Container is up but no URL in its logs yet - wait 30s and retry."
  fi
else
  echo "    NOT RUNNING - start with: docker compose up -d cloudflare"
fi

# ── Tailscale funnel ──
echo ""
echo "  Permanent URL (Tailscale):"
if running mmilab-tailscale; then
  TS_URL=$(docker exec mmilab-tailscale tailscale --socket=/tmp/tailscaled.sock funnel status 2>/dev/null | grep -oE 'https://[a-z0-9.-]+' | head -1)
  if [ -n "$TS_URL" ]; then
    echo "    $TS_URL"
    echo "    Login: $TS_URL/login.html"
  else
    echo "    Container is up but the funnel is not serving."
    echo "    Check: docker logs mmilab-tailscale --tail 40"
  fi
  RESTARTS=$(docker inspect -f '{{.RestartCount}}' mmilab-tailscale 2>/dev/null)
  if [ -n "$RESTARTS" ] && [ "$RESTARTS" -gt 0 ]; then
    echo "    Warning: container has restarted $RESTARTS times - it may be crash-looping."
  fi
else
  echo "    NOT RUNNING - start with: docker compose up -d tailscale"
fi

# ── API health (the site loads without it, but login and the dashboard do not) ──
echo ""
HEALTH=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' mmilab-api 2>/dev/null)
if [ "$HEALTH" = "healthy" ]; then
  echo "  API: healthy"
elif [ -n "$HEALTH" ]; then
  echo "  API: $HEALTH - login will fail. Fix with: docker compose restart api"
else
  echo "  API: NOT RUNNING - start with: docker compose up -d api"
fi
echo ""
line
