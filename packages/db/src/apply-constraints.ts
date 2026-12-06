// Applies CONSTRAINTS_SQL to the database in DATABASE_URL. Chained after
// `drizzle-kit push` by the `db:push` script; safe to re-run. With
// `--functions` it only creates the SQL functions the schema's indexes
// call (run before `drizzle-kit push`).
//
// Usage: pnpm db:constraints

import { neon } from '@neondatabase/serverless';
import { CONSTRAINTS_SQL, FUNCTIONS_SQL } from './constraints';
import { env } from './env';

async function main() {
  const url = env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const sql = neon(url);
  const functionsOnly = process.argv.includes('--functions');
  for (const statement of functionsOnly ? FUNCTIONS_SQL : CONSTRAINTS_SQL) {
    await sql.query(statement);
  }
  console.log(functionsOnly ? 'Functions applied.' : 'Constraints applied.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
