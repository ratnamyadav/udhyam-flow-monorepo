import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { readableZodMessage } from '../src/trpc';

describe('readableZodMessage', () => {
  it('names the field in plain words instead of returning zod JSON', () => {
    const result = z
      .object({ customerEmail: z.email('Enter a valid email address') })
      .safeParse({ customerEmail: 'nope' });
    expect(result.success).toBe(false);
    expect(readableZodMessage(result.error!)).toBe('Customer email: Enter a valid email address');
  });

  it('uses the innermost named field and drops repeats', () => {
    const result = z
      .object({ locations: z.array(z.object({ name: z.string().min(2, 'Too short') })) })
      .safeParse({ locations: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] });
    expect(readableZodMessage(result.error!)).toBe('Name: Too short');
  });
});
