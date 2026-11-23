/**
 * Production entry point for adapter-node.
 *
 * Adapter-node reads HOST and PORT from the environment. This wrapper takes
 * them from the same .env files as the router client, so the dashboard binds to
 * BIND_HOST and uses PORT without extra shell plumbing. ORIGIN is left alone so
 * adapter-node derives it from the request, which keeps form actions working
 * whether the browser uses 127.0.0.1 or localhost.
 */
import { getRouterConfig } from '../src/lib/server/config';

const config = getRouterConfig();

process.env.HOST ??= config.bindHost;
process.env.PORT ??= String(config.port);

await import('../build/index.js');
