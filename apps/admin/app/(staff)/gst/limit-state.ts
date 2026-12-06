// Result of a GST limit form submission (shared by the actions and forms;
// a 'use server' file may only export async functions).
export type LimitFormState =
  | { status: 'idle' }
  | { status: 'saved'; message: string; at: number }
  | { status: 'error'; error: string; value: string; at: number };

export const IDLE: LimitFormState = { status: 'idle' };
