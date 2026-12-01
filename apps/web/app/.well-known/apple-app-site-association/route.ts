import { env } from '@udyamflow/env/next';

// iOS universal links: lets https://udyamflow.com/book/… open the app
// (`associatedDomains` in apps/mobile/app.json). Needs APPLE_TEAM_ID.
const IOS_BUNDLE_ID = 'com.udyamflow.app';

export function GET() {
  const teamId = env.APPLE_TEAM_ID;
  if (!teamId) return new Response('Not configured', { status: 404 });
  return Response.json(
    {
      applinks: {
        details: [
          {
            appIDs: [`${teamId}.${IOS_BUNDLE_ID}`],
            // Order matters: the first matching component wins. Membership
            // sign-up (mandate approval and its return page) only exists on
            // the web, so those links must stay in the browser.
            components: [
              { '/': '/book/*/memberships', exclude: true, comment: 'Web-only memberships' },
              { '/': '/book/*/memberships/*', exclude: true, comment: 'Web-only memberships' },
              { '/': '/book/*', comment: 'Public booking pages' },
            ],
          },
        ],
      },
    },
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}
