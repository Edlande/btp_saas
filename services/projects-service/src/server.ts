import { buildProjectsApp } from './app.js';

const PORT = Number(process.env['PORT'] ?? 3002);
const HOST = process.env['HOST'] ?? '0.0.0.0';

async function start() {
  const { app } = await buildProjectsApp({ logger: true });
  try {
    await app.listen({ port: PORT, host: HOST });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
