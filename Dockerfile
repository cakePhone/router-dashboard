# syntax=docker/dockerfile:1

FROM oven/bun:1.4.0 AS build
WORKDIR /app

# Copy the manifest and source before installing so the prepare hook can run
# svelte-kit sync against the real routes.
COPY package.json bun.lock .npmrc ./
COPY tsconfig.json vite.config.ts ./
COPY src ./src
COPY static ./static

RUN bun install --frozen-lockfile
RUN bun run build

FROM oven/bun:1.4.0-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV HOME=/home/bun

# SvelteKit's adapter-node externalizes a few runtime packages, so the runtime
# image carries the installed modules rather than guessing a production subset.
COPY --from=build --chown=bun:bun /app/build ./build
COPY --from=build --chown=bun:bun /app/package.json ./package.json
COPY --from=build --chown=bun:bun /app/node_modules ./node_modules

# Starts as root only to read the compose secret, then drops to the bun user.
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod 0755 /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["bun", "build/index.js"]
