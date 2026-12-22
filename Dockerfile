# syntax=docker/dockerfile:1

FROM oven/bun:1.5.0 AS build
WORKDIR /app
ARG TRUSTED_ORIGINS=""
ENV TRUSTED_ORIGINS=$TRUSTED_ORIGINS

# Copy the manifest and source before installing so the prepare hook can run
# svelte-kit sync against the real routes.
COPY package.json bun.lock .npmrc ./
COPY patches ./patches
COPY tsconfig.json vite.config.ts ./
COPY src ./src
COPY static ./static
COPY scripts ./scripts

RUN bun install --frozen-lockfile
RUN bun run build

FROM oven/bun:1.5.0-slim AS runtime
WORKDIR /app

# Server-side diagnostics use the system ping/traceroute binaries. If a binary is
# missing the dashboard reports it as unavailable instead of faking results.
RUN apt-get update \
	&& apt-get install -y --no-install-recommends iputils-ping traceroute ca-certificates \
	&& rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV HOME=/home/bun
ENV DASHBOARD_DATA_DIR=/app/data

# Bun's AOT build embeds the server and its client assets in one executable.
COPY --from=build --chown=bun:bun /app/dist/router-dashboard /app/router-dashboard
RUN chmod 0755 /app/router-dashboard

# Starts as root only to read the compose secret, then drops to the bun user.
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod 0755 /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["/app/router-dashboard"]
