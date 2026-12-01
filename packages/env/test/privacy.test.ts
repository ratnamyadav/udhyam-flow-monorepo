import { describe, expect, it } from 'vitest';
import { scrubDiagnosticEnvelope, scrubDiagnosticEvent, scrubDiagnosticSpan } from '../src/privacy';

describe('Sentry privacy scrubbing', () => {
  it('removes customer data from error events', () => {
    const event = scrubDiagnosticEvent({
      user: { email: 'asha@example.com' },
      message: 'Booking failed for asha@example.com',
      breadcrumbs: [{ data: { url: '/api/trpc/booking.create?input=...' } }],
      exception: {
        values: [{ value: 'duplicate key: +919876543210', mechanism: { data: { x: 1 } } }],
      },
      request: {
        url: 'https://udyamflow.com/pay/tok_secret?x=1',
        query_string: 'x=1',
        data: '{"customerName":"Asha"}',
        cookies: 'session=abc',
        headers: { cookie: 'session=abc', 'content-type': 'application/json' },
      },
    });
    expect(event.user).toBeUndefined();
    expect(event.breadcrumbs).toBeUndefined();
    expect(event.message).not.toContain('asha');
    expect(event.exception?.values?.[0]?.value).not.toContain('9876');
    expect(event.request).toEqual({
      url: 'https://udyamflow.com/pay/tok_secret',
      headers: { 'content-type': 'application/json' },
    });
  });

  it('keeps only timing/status data on spans', () => {
    const span = scrubDiagnosticSpan({
      description: 'GET https://api.example.com/v1/orders?phone=9876543210',
      data: {
        'http.response.status_code': 200,
        'db.statement': 'SELECT * WHERE email = $1',
        url: 'x?y',
      },
    });
    expect(span.description).toBe('GET https://api.example.com/v1/orders');
    expect(span.data).toEqual({ 'http.response.status_code': 200 });
  });

  it('drops the transaction name from the envelope trace header', () => {
    const envelope = [{ trace: { trace_id: 't', transaction: '/manage-booking/tok_secret' } }, []];
    scrubDiagnosticEnvelope(envelope);
    expect(envelope[0]).toEqual({ trace: { trace_id: 't' } });
  });
});
