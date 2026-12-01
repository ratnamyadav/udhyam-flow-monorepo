import path from 'node:path';
import { loadEnvConfig } from '@next/env';

// Load the monorepo-root .env so apps/admin inherits the same DATABASE_URL +
// BETTER_AUTH_* vars that drizzle-kit uses. Next loads .env from cwd by default,
// but in a turborepo we want a single source of truth at the workspace root.
// A separate module so next.config.ts can import it before @udyamflow/env/next
// (imports are hoisted, so a call in next.config.ts's body would run after
// validation).
loadEnvConfig(path.resolve(__dirname, '../..'));
