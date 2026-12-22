#!/bin/sh
set -eu

# Compose mounts the env file as a secret owned by the host user. When the
# container starts as root, copy it to a path owned by the runtime user and
# then drop privileges. This keeps host uid differences from breaking startup.
secret_path="${ROUTER_ENV_SECRET:-/run/secrets/router_env}"
env_path="${ROUTER_ENV_FILE:-/app/.env}"
data_dir="${DASHBOARD_DATA_DIR:-/app/data}"

if [ "$(id -u)" -eq 0 ]; then
	if [ -f "$secret_path" ]; then
		install -m 0400 -o bun -g bun "$secret_path" "$env_path"
		echo "router-dashboard: loaded env from $secret_path"
	fi

	# Persistent telemetry volume/directory must be writable by the runtime user.
	mkdir -p "$data_dir"
	chown -R bun:bun "$data_dir"

	# Keep only CAP_NET_RAW as an ambient capability so unprivileged ping and
	# traceroute diagnostics can open ICMP sockets inside the container.
	if command -v setpriv >/dev/null 2>&1; then
		exec setpriv --reuid=bun --regid=bun --init-groups \
			--inh-caps=+net_raw --ambient-caps=+net_raw \
			--no-new-privs "$@"
	fi
	exec setpriv --reuid=bun --regid=bun --init-groups --no-new-privs "$@"
fi

exec "$@"
