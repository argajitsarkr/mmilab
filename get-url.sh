#!/bin/bash
# Show the site's public URL and whether each part of the stack is actually up.
#   mmilab-cloudflare        named tunnel - permanent URL (PUBLIC_URL in .env)
#   mmilab-cloudflare-quick  fallback quick tunnel - random URL, changes on restart

cd "$(dirname "$0")"
line() { echo "──────────────────────────────────────────────"; }
running() { [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = "true" ]; }
restarts() { docker inspect -f '{{.RestartCount}}' "$1" 2>/dev/null || echo 0; }

PUBLIC_URL=$(grep -E '^PUBLIC_URL=' .env 2>/dev/null | cut -d= -f2- | tr -d '"'"'"' ' | sed 's:/*$::')

line
echo "  MMI Lab - Public URL"
line
echo ""

if running mmilab-cloudflare; then
  echo "  Permanent (Cloudflare named tunnel):"
  echo "    ${PUBLIC_URL:-set PUBLIC_URL in .env to show the address here}"
  [ -n "$PUBLIC_URL" ] && echo "    Login: $PUBLIC_URL/login.html"
  # cloudflared logs "Registered tunnel connection" once per edge connection it holds
  CONNS=$(docker logs --since 24h mmilab-cloudflare 2>&1 | grep -c 'Registered tunnel connection')
  if [ "$(restarts mmilab-cloudflare)" -gt 3 ]; then
    echo "    Warning: restarted $(restarts mmilab-cloudflare) times - check the token:"
    echo "    docker logs mmilab-cloudflare --tail 30"
  elif [ "$CONNS" -eq 0 ]; then
    echo "    Warning: no Cloudflare connection registered in the last 24h."
    echo "    Check: docker logs mmilab-cloudflare --tail 30"
  fi
elif running mmilab-cloudflare-quick; then
  QUICK=$(docker logs mmilab-cloudflare-quick 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1)
  echo "  Temporary (quick tunnel - TUNNEL_TOKEN is not set in .env):"
  echo "    ${QUICK:-no URL yet - wait 30s and retry}"
  [ -n "$QUICK" ] && echo "    Login: $QUICK/login.html"
  echo "    This URL changes on every restart. Quick tunnels can also drop silently;"
  echo "    if it stops loading: docker compose --profile quick restart cloudflare-quick"
else
  echo "  NO TUNNEL RUNNING - the site is only reachable on the local network."
  echo "  Fix: ./deploy.sh"
fi

echo ""
HEALTH=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' mmilab-api 2>/dev/null)
case "$HEALTH" in
  healthy) echo "  API: healthy" ;;
  "")      echo "  API: NOT RUNNING - login will fail. Fix: ./deploy.sh" ;;
  *)       echo "  API: $HEALTH - login will fail. Fix: docker compose restart api" ;;
esac
echo ""
line
