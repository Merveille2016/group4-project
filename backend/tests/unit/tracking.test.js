const { cleanBatch } = require('../../services/tracking');

const now = new Date('2026-12-07T12:00:00Z');
const ids = { visitorId: 'visitor-0001', sessionId: 'session-0001' };
const batch = (...events) => ({ ...ids, events });

describe('cleanBatch', () => {
  test('keeps known fields and adds ids and expiry', () => {
    const [doc] = cleanBatch(batch({
      type: 'search', path: '/', ts: now.getTime() - 1000, data: { query: ' nursing ', results: 4, extra: 'dropped' },
    }), now);

    expect(doc).toEqual({
      type: 'search',
      path: '/',
      ts: new Date(now.getTime() - 1000),
      data: { query: 'nursing', results: 4 },
      ...ids,
      expiresAt: new Date('2027-03-07T12:00:00Z'),
    });
  });

  test('strips query strings and hashes from paths', () => {
    const [doc] = cleanBatch(batch({
      type: 'page_view', path: '/universities/ictu?ref=x#top', durationMs: 1200, data: { from: '/?q=secret' },
    }), now);
    expect(doc).toMatchObject({ path: '/universities/ictu', durationMs: 1200, data: { from: '/' } });
  });

  test('timed events need a sane duration', () => {
    const docs = cleanBatch(batch(
      { type: 'page_view', path: '/', durationMs: -5 },
      { type: 'page_view', path: '/', durationMs: 7 * 60 * 60 * 1000 },
      { type: 'page_view', path: '/' },
      { type: 'section_view', path: '/', durationMs: 900.4, data: { section: 'programmes' } },
    ), now);
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ type: 'section_view', durationMs: 900 });
  });

  test('skips bad events but keeps the good ones', () => {
    const docs = cleanBatch(batch(
      { type: 'keylogger', path: '/' },
      { type: '__proto__', path: '/' },
      { type: 'js_error', path: 'https://evil.example' },
      { type: 'section_view', path: '/', durationMs: 10 },
      { type: 'api_call', path: '/login', data: { endpoint: '/not-api', status: 400 } },
      null,
      'text',
      { type: 'rage_click', path: '/login', data: { target: 'button "Log in"' } },
    ), now);
    expect(docs.map((d) => d.type)).toEqual(['api_call', 'rage_click']);
    expect(docs[0].data).toEqual({ status: 400 });
  });

  test('replaces far off client times with the server time', () => {
    const docs = cleanBatch(batch(
      { type: 'js_error', path: '/', ts: now.getTime() - 2 * 24 * 60 * 60 * 1000 },
      { type: 'js_error', path: '/', ts: now.getTime() + 60 * 60 * 1000 },
      { type: 'js_error', path: '/', ts: 'soon' },
    ), now);
    expect(docs.every((d) => d.ts.getTime() === now.getTime())).toBe(true);
  });

  test('field events keep the label and counts, never a value', () => {
    const docs = cleanBatch(batch(
      {
        type: 'field', path: '/signup', durationMs: 4000,
        data: { field: 'Confirm password', inputs: 12, deletes: 3, invalid: true, message: 'Passwords do not match.', value: 'secret' },
      },
      { type: 'field', path: '/signup', durationMs: 4000, data: { inputs: 2 } },
      { type: 'field', path: '/signup', data: { field: 'Email' } },
      { type: 'form_error', path: '/login', data: { field: 'Code', message: 'That code is not right.' } },
      { type: 'form_error', path: '/login', data: { field: 'Code' } },
    ), now);
    expect(docs.map((d) => d.data)).toEqual([
      { field: 'Confirm password', inputs: 12, deletes: 3, invalid: true, message: 'Passwords do not match.' },
      { field: 'Code', message: 'That code is not right.' },
    ]);
    expect(docs[0].durationMs).toBe(4000);
  });

  test('page views can carry the page title', () => {
    const [doc] = cleanBatch(batch({ type: 'page_view', path: '/universities/ictu', durationMs: 1000, data: { title: ' ICTU ' } }), now);
    expect(doc.data).toEqual({ title: 'ICTU' });
  });

  test('rejects malformed batches', () => {
    const event = { type: 'js_error', path: '/' };
    expect(cleanBatch(null, now)).toBeNull();
    expect(cleanBatch({ sessionId: ids.sessionId, events: [event] }, now)).toBeNull();
    expect(cleanBatch({ ...ids, visitorId: 'short', events: [event] }, now)).toBeNull();
    expect(cleanBatch({ ...ids, sessionId: { $ne: '' }, events: [event] }, now)).toBeNull();
    expect(cleanBatch({ ...ids, events: [] }, now)).toBeNull();
    expect(cleanBatch({ ...ids, events: Array(51).fill(event) }, now)).toBeNull();
  });
});
