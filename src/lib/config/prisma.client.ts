import '../../env.js';
import { PrismaClient } from '@prisma/client';

// Supabase's transaction pooler (PgBouncer) rejects reused prepared statements
// unless Prisma is told to disable them. Appending `pgbouncer=true` keeps the
// runtime Prisma connection reliable when DATABASE_URL points at the pooler.
function getDatabaseUrl(): string | undefined {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) return undefined;

  try {
    const url = new URL(rawUrl);
    if (!url.searchParams.has('pgbouncer')) {
      url.searchParams.set('pgbouncer', 'true');
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}

const database = new PrismaClient({
  datasourceUrl: getDatabaseUrl(),
});

export default database;
