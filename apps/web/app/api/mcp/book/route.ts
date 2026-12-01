import { publicMcpHandler } from '@udyamflow/api/mcp';
import { db } from '@udyamflow/db';
import { env } from '@udyamflow/env/next';

// Public MCP endpoint: customers' assistants find a business and book it, no
// sign-in. Same surface and rate limits as the public booking page;
// businesses that switched it off (Settings → AI assistants) are hidden.

const handler = publicMcpHandler({ db, appUrl: env.NEXT_PUBLIC_APP_URL });

const handle = (req: Request) => handler.fetch(req);

export { handle as DELETE, handle as GET, handle as POST };
