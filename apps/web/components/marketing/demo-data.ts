import { ACCENT_PRESETS } from '@udyamflow/tokens';
import type { DayGridBlock, DayGridColumn } from '@udyamflow/ui';

// Example businesses for the landing-page appointment book. They are labelled
// as examples on the page; nothing here is presented as a real customer.

export type DemoService = { id: string; name: string; minutes: number; pricePaise: number };

export type DemoBusiness = {
  id: 'clinic' | 'salon' | 'court' | 'tutor';
  /** Label on the switcher. */
  label: string;
  name: string;
  city: string;
  initials: string;
  /** What a customer books, lower case: "appointment", "court". */
  noun: string;
  /** The profession's word for a column: "physio", "stylist", "court". */
  columnWord: string;
  accentId: (typeof ACCENT_PRESETS)[number]['id'];
  hours: [number, number];
  step: 30 | 60;
  columns: DayGridColumn[];
  services: DemoService[];
  /** [columnIndex, "HH:MM", serviceIndex, customer, status?] */
  bookings: Array<[number, string, number, string, string?]>;
  slug: string;
};

export const DEMO_TZ = 'Asia/Kolkata';

export const DEMO_BUSINESSES: DemoBusiness[] = [
  {
    id: 'clinic',
    label: 'Clinic',
    name: 'Sahyadri Physio',
    city: 'Pune',
    initials: 'SP',
    noun: 'appointment',
    columnWord: 'physio',
    accentId: 'teal',
    hours: [9, 18],
    step: 30,
    slug: 'sahyadri-physio',
    columns: [
      { id: 'c1', name: 'Dr Neha Kulkarni', detail: 'Sports injuries' },
      { id: 'c2', name: 'Dr Aditya Shah', detail: 'Back and neck' },
      { id: 'c3', name: 'Dr Farah Rao', detail: 'Post-surgery rehab' },
    ],
    services: [
      { id: 's1', name: 'First assessment', minutes: 45, pricePaise: 90000 },
      { id: 's2', name: 'Follow-up session', minutes: 30, pricePaise: 60000 },
    ],
    bookings: [
      [0, '09:00', 0, 'Meera Joshi'],
      [0, '10:30', 1, 'Rohan Deshpande'],
      [0, '14:00', 1, 'Sana Shaikh', 'pending_payment'],
      [1, '09:30', 1, 'Arjun Patil'],
      [1, '11:00', 0, 'Kavita Iyer'],
      [1, '15:30', 1, 'Vikram Gokhale'],
      [2, '10:00', 0, 'Anjali Bhide'],
      [2, '12:30', 1, 'Imran Khan'],
      [2, '16:00', 1, 'Pooja Nair'],
    ],
  },
  {
    id: 'salon',
    label: 'Salon',
    name: 'Kesar Salon',
    city: 'Bengaluru',
    initials: 'KS',
    noun: 'appointment',
    columnWord: 'stylist',
    accentId: 'rose',
    hours: [10, 19],
    step: 30,
    slug: 'kesar-salon',
    columns: [
      { id: 'c1', name: 'Maya', detail: 'Colour and cut' },
      { id: 'c2', name: 'Arjun', detail: 'Cut and beard' },
      { id: 'c3', name: 'Lakshmi', detail: 'Bridal and skin' },
    ],
    services: [
      { id: 's1', name: 'Haircut and blow-dry', minutes: 45, pricePaise: 70000 },
      { id: 's2', name: 'Global colour', minutes: 90, pricePaise: 240000 },
    ],
    bookings: [
      [0, '10:00', 1, 'Divya Reddy'],
      [0, '13:00', 0, 'Nisha Menon'],
      [0, '16:30', 1, 'Ritu Agarwal', 'pending_payment'],
      [1, '10:30', 0, 'Karthik S'],
      [1, '12:00', 0, 'Faisal Ahmed'],
      [1, '15:00', 0, 'Rahul Hegde'],
      [2, '11:00', 1, 'Shreya Rao'],
      [2, '14:30', 0, 'Ananya Gowda'],
    ],
  },
  {
    id: 'court',
    label: 'Badminton court',
    name: 'Smash Arena',
    city: 'Hyderabad',
    initials: 'SA',
    noun: 'court',
    columnWord: 'court',
    accentId: 'orange',
    hours: [6, 14],
    step: 60,
    slug: 'smash-arena',
    columns: [
      { id: 'c1', name: 'Court 1', detail: 'Wooden floor' },
      { id: 'c2', name: 'Court 2', detail: 'Wooden floor' },
      { id: 'c3', name: 'Court 3', detail: 'Synthetic mat' },
    ],
    services: [
      { id: 's1', name: 'Court, 1 hour', minutes: 60, pricePaise: 50000 },
      { id: 's2', name: 'Court with coach', minutes: 60, pricePaise: 90000 },
    ],
    bookings: [
      [0, '06:00', 0, 'Sai Kiran'],
      [0, '07:00', 0, 'Harsha V'],
      [0, '11:00', 1, 'Tanvi Rao'],
      [1, '06:00', 1, 'Aditya Varma'],
      [1, '08:00', 0, 'Mohit Jain', 'pending_payment'],
      [2, '07:00', 0, 'Pranav Reddy'],
      [2, '09:00', 0, 'Zoya Ali'],
      [2, '12:00', 1, 'Nikhil Rao'],
    ],
  },
  {
    id: 'tutor',
    label: 'Tutor',
    name: 'Iyer Maths Classes',
    city: 'Chennai',
    initials: 'IM',
    noun: 'lesson',
    columnWord: 'tutor',
    accentId: 'violet',
    hours: [10, 20],
    step: 60,
    slug: 'iyer-maths',
    columns: [
      { id: 'c1', name: 'Kavya Iyer', detail: 'Class 11–12, JEE' },
      { id: 'c2', name: 'Rahul Menon', detail: 'Class 8–10' },
      { id: 'c3', name: 'Priya Raman', detail: 'Statistics' },
    ],
    services: [
      { id: 's1', name: 'One-to-one lesson', minutes: 60, pricePaise: 70000 },
      { id: 's2', name: 'Doubt-clearing session', minutes: 60, pricePaise: 40000 },
    ],
    bookings: [
      [0, '10:00', 0, 'Aarav K'],
      [0, '16:00', 0, 'Diya S'],
      [0, '18:00', 1, 'Kiran M'],
      [1, '11:00', 0, 'Varun P'],
      [1, '17:00', 0, 'Meenakshi R', 'pending_payment'],
      [2, '15:00', 1, 'Joel T'],
      [2, '19:00', 0, 'Harini V'],
    ],
  },
];

/** A wall-clock time on `ymd` in India time (no DST, fixed +05:30). */
export function istDate(ymd: string, hhmm: string, plusMinutes = 0): Date {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  const [h, min] = hhmm.split(':').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, d, h, min + plusMinutes) - 330 * 60_000);
}

export function blocksFor(b: DemoBusiness, ymd: string, now: Date | null): DayGridBlock[] {
  return b.bookings.map(([col, hhmm, svc, customer, status], i) => {
    const service = b.services[svc] ?? b.services[0]!;
    const start = istDate(ymd, hhmm);
    const end = istDate(ymd, hhmm, service.minutes);
    const past = now ? end.getTime() <= now.getTime() : false;
    return {
      id: `${b.id}-${i}`,
      columnId: b.columns[col]?.id ?? 'c1',
      start,
      end,
      title: customer,
      detail: service.name,
      status: past ? 'completed' : (status ?? 'confirmed'),
    };
  });
}

export function accentFor(b: DemoBusiness) {
  return ACCENT_PRESETS.find((p) => p.id === b.accentId) ?? ACCENT_PRESETS[0]!;
}
