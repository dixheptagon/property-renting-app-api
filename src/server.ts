import app from './app.js';
import env from './env.js';
import database from './lib/config/prisma.client.js';

// start the server
const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(
    `[⚡SERVER ] Server is running at http://localhost:${env.PORT} in ${env.NODE_ENV} mode`,
  );
});

let isShuttingDown = false;

const shutdown = (signal: NodeJS.Signals) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`[⚡SERVER ] ${signal} received. Shutting down gracefully...`);

  const forceExitTimer = setTimeout(() => {
    console.error('[⚡SERVER ] Forced shutdown after timeout.');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close(async (error) => {
    if (error) {
      console.error('[⚡SERVER ] Error while closing HTTP server:', error);
    }

    try {
      await database.$disconnect();
    } catch (dbError) {
      console.error('[⚡SERVER ] Error while disconnecting Prisma:', dbError);
    } finally {
      clearTimeout(forceExitTimer);
      process.exit(error ? 1 : 0);
    }
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
