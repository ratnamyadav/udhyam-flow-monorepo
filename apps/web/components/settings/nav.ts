// The Settings map: one name per page, used by the rail, the index and the
// page titles, so a page is called the same thing everywhere.

export type SettingsPage = {
  href: string;
  title: string;
  /** One line for the Settings index. */
  description: string;
  /** Members can look but only owners and admins can change it. */
  adminOnly?: boolean;
};

export type SettingsGroup = { title: string; pages: SettingsPage[] };

export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    title: 'Business',
    pages: [
      {
        href: '/settings/locations',
        title: 'Locations',
        description: 'Where you see people: address, time zone and currency.',
        adminOnly: true,
      },
      {
        href: '/settings/resources',
        title: 'Team members',
        description: 'Who can be booked, and their working hours.',
        adminOnly: true,
      },
      {
        href: '/settings/services',
        title: 'Services',
        description: 'What people can book, how long it takes and what it costs.',
        adminOnly: true,
      },
      {
        href: '/settings/time-off',
        title: 'Time off',
        description: 'Holidays and days away, so nobody books them.',
      },
    ],
  },
  {
    title: 'Booking page',
    pages: [
      {
        href: '/settings/branding',
        title: 'Branding',
        description: 'Your logo, colours and words on the booking page.',
        adminOnly: true,
      },
      {
        href: '/settings/templates',
        title: 'Template',
        description: 'A ready-made look for your booking page.',
        adminOnly: true,
      },
      {
        href: '/settings/channels',
        title: 'Channels',
        description: 'Share your booking link on WhatsApp, Instagram and Google.',
      },
    ],
  },
  {
    title: 'Money',
    pages: [
      {
        href: '/settings/payments',
        title: 'Payments',
        description: 'Take payment online when people book.',
        adminOnly: true,
      },
      {
        href: '/settings/invoicing',
        title: 'Invoicing',
        description: 'GST invoices, and sending them to your accounting app.',
        adminOnly: true,
      },
      {
        href: '/settings/memberships',
        title: 'Memberships',
        description: 'Monthly plans that cover a number of visits.',
        adminOnly: true,
      },
      {
        href: '/settings/billing',
        title: 'Billing',
        description: 'Your UdyamFlow plan for each location.',
        adminOnly: true,
      },
    ],
  },
  {
    title: 'Workspace',
    pages: [
      {
        href: '/settings/team',
        title: 'Team access',
        description: 'Who can sign in to this workspace, and what they can change.',
        adminOnly: true,
      },
      {
        href: '/settings/notifications',
        title: 'Notifications',
        description: 'Messages customers get about their bookings.',
        adminOnly: true,
      },
      {
        href: '/settings/assistants',
        title: 'AI assistants',
        description: 'Let ChatGPT or Claude look up and make bookings for you.',
        adminOnly: true,
      },
    ],
  },
  {
    title: 'You',
    pages: [
      {
        href: '/settings/account',
        title: 'Account',
        description: 'Your name, sign-in, appearance and deleting your account.',
      },
    ],
  },
];

export const SETTINGS_PAGES = SETTINGS_GROUPS.flatMap((g) => g.pages);

export function settingsPage(href: string): SettingsPage {
  const page = SETTINGS_PAGES.find((p) => p.href === href);
  if (!page) throw new Error(`Unknown settings page ${href}`);
  return page;
}
