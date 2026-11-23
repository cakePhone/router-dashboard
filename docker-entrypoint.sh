#!/bin/sh
set -eu

# Compose mounts the env file as a secret owned by the host user. When the
# container starts as root, copy it to a path owned by the runtime user and
# then drop privileges. This keeps host uid differences from breaking startup.
secret_path="${ROUTER_ENV_SECRET:-/run/secrets/router_env}"
env_path="${ROUTER_ENV_FILE:-/app/.env}"

if [ "$(id -u)" -eq 0 ]; then
	if [ -f "$secret_path" ]; then
		install -m 0400 -o bun -g bun "$secret_path" "$env_path"
		echo "router-dashboard: loaded env from $secret_path"
	fi

	exec setpriv --reuid=bun --regid=bun --init-groups --no-new-privs "$@"
fi

exec "$@"
