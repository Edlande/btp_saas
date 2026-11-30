import { buildChatApp } from './app.js';

const PORT = Number(process.env['PORT'] ?? 3005);
const HOST = process.env['HOST'] ?? '0.0.0.0';

async function start() {
  const { app } = await buildChatApp({ logger: true });
  try {
    await app.listen({ port: PORT, host: HOST });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
