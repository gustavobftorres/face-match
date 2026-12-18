import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';

const source = await readFile(new URL('../src/lib/tenant-api.ts', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'ts', format: 'esm' });
const api = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('session calls stay same-origin and preserve status', async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, options]);
    return { ok: true, status: 200, json: async () => ({ nonce: 'nonce' }) };
  };
  assert.deepEqual(await api.createChallenge(), { nonce: 'nonce' });
  await api.loginWithGoogle('credential');
  assert.equal(calls[0][0], '/api/v1/session/challenge');
  assert.equal(calls[0][1].credentials, 'same-origin');
  assert.deepEqual(JSON.parse(calls[1][1].body), { id_token: 'credential' });
  globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  await assert.rejects(api.getTenant(), error => error instanceof api.ApiError && error.status === 404);
});

test('logout sends the CSRF cookie in the required header', async () => {
  globalThis.document = { cookie: 'other=x; __Host-fm_csrf=abc%2D123' };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/v1/session');
    assert.equal(options.method, 'DELETE');
    assert.equal(options.headers['X-CSRF-Token'], 'abc-123');
    return { ok: true, status: 204 };
  };
  await api.logout();
  document.cookie = '';
  assert.throws(() => api.logout(), /CSRF/);
});

test('organizer admin calls are same-origin, CSRF-protected and never send a tenant id', async () => {
  globalThis.document = { cookie: '__Host-fm_csrf=csrf-value' };
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, options]);
    return { ok: true, status: 200, json: async () => ({}) };
  };
  await api.getAdminAccess();
  await api.listAdminEvents();
  await api.getAdminBranding();
  await api.createAdminEvent({ name: 'Corrida', slug: 'corrida', description: null });
  await api.updateAdminEvent('id/x', { name: 'Novo' });
  await api.setAdminEventStatus('id/x', 'publish');
  await api.setAdminEventStatus('id/x', 'unpublish');
  await api.setAdminEventStatus('id/x', 'close');
  await api.updateAdminBranding('ocean');
  await api.uploadAdminLogo(new File(['png'], 'logo.png', { type: 'image/png' }));
  await api.deleteAdminLogo();
  const [read, create, update, publish, unpublish, close, palette, logo, remove] = [calls[0], calls[3], calls[4], calls[5], calls[6], calls[7], calls[8], calls[9], calls[10]];
  assert.deepEqual(calls.slice(0, 3).map(c => c[0]), ['/api/v1/admin/access', '/api/v1/admin/events', '/api/v1/admin/branding']);
  assert.equal(read[1].credentials, 'same-origin');
  assert.equal(read[1].headers, undefined);
  assert.equal(create[0], '/api/v1/admin/events');
  assert.equal(create[1].method, 'POST');
  assert.deepEqual(JSON.parse(create[1].body), { name: 'Corrida', slug: 'corrida', description: null });
  assert.equal(update[0], '/api/v1/admin/events/id%2Fx');
  assert.equal(update[1].method, 'PATCH');
  assert.deepEqual([publish[0], unpublish[0], close[0]], ['/api/v1/admin/events/id%2Fx/publish', '/api/v1/admin/events/id%2Fx/unpublish', '/api/v1/admin/events/id%2Fx/close']);
  assert.equal(palette[1].method, 'PUT');
  assert.deepEqual(JSON.parse(palette[1].body), { palette: 'ocean' });
  assert.equal(logo[0], '/api/v1/admin/branding/logo');
  assert.equal(logo[1].body.get('logo').name, 'logo.png');
  assert.equal(logo[1].headers['Content-Type'], undefined);
  assert.equal(remove[1].method, 'DELETE');
  for (const [, options] of [create, update, publish, unpublish, close, palette, logo, remove]) {
    assert.equal(options.headers['X-CSRF-Token'], 'csrf-value');
    assert.ok(!String(options.body ?? '').includes('tenant'));
  }
});

test('admin mutations refuse to run without the CSRF cookie and surface 403 status', () => {
  globalThis.document = { cookie: '' };
  assert.throws(() => api.createAdminEvent({ name: 'x', slug: 'xxx' }), /CSRF/);
  assert.throws(() => api.setAdminEventStatus('e', 'publish'), /CSRF/);
  assert.throws(() => api.uploadAdminLogo(new File(['x'], 'l.png')), /CSRF/);
});

test('admin access denial keeps the HTTP status for the not-authorized state', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({}) });
  await assert.rejects(api.getAdminAccess(), error => error instanceof api.ApiError && error.status === 403);
});

test('hub, public event search, password login, and dev fm_csrf cookie work cleanly', async () => {
  globalThis.document = { cookie: 'fm_csrf=local-csrf-token' };
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, options]);
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  await api.getHubClients();
  await api.listPublicEvents();
  await api.searchPublicEventFaces('ev-1', 'data:image/jpeg;base64,AAAA');
  await api.loginWithPassword('owner@siqui.com', 'secret123');
  await api.indexAdminEventDrive('ev-1', 'https://drive.google.com/drive/folders/abc123');
  await api.deleteAdminEvent('ev-1');
  assert.equal(calls[0][0], '/api/v1/hub/clients');
  assert.equal(calls[1][0], '/api/v1/public/events');
  assert.equal(calls[2][0], '/api/v1/public/events/ev-1/search');
  assert.deepEqual(JSON.parse(calls[2][1].body), { target_face: 'AAAA', tolerance: 0.6 });
  assert.equal(calls[3][0], '/api/v1/session/password');
  assert.deepEqual(JSON.parse(calls[3][1].body), { email: 'owner@siqui.com', password: 'secret123' });
  assert.equal(calls[4][0], '/api/v1/admin/events/ev-1/drive');
  assert.equal(calls[4][1].headers['X-CSRF-Token'], 'local-csrf-token');
  assert.equal(calls[5][0], '/api/v1/admin/events/ev-1');
  assert.equal(calls[5][1].method, 'DELETE');
  assert.equal(
    api.getPublicEventImageUrl('ev-1', 'file-9', 'preview', true),
    '/api/v1/public/events/ev-1/images/file-9?size=preview&download=true'
  );
});

test('Drive failure details and retries are scoped to the event and current run', async () => {
  globalThis.document = { cookie: 'fm_csrf=drive-csrf' };
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, options]);
    return { ok: true, status: 200, json: async () => ({ files: [] }) };
  };
  assert.deepEqual(await api.listDriveIndexFailures('event/id', 'run/id'), { files: [] });
  await api.retryAdminDriveRun('event/id', 'run/id', 'fresh-drive-token');
  const [[failureUrl, failures], [retryUrl, retry]] = calls;
  assert.equal(failureUrl, '/api/v1/admin/events/event%2Fid/drive/run%2Fid/failures');
  assert.equal(failures.credentials, 'same-origin');
  assert.equal(retryUrl, '/api/v1/admin/events/event%2Fid/drive/run%2Fid/retry');
  assert.equal(retry.method, 'POST');
  assert.equal(retry.headers['X-CSRF-Token'], 'drive-csrf');
  assert.deepEqual(JSON.parse(retry.body), { access_token: 'fresh-drive-token' });
});

test('public results keep the server ranking and separate review photos without dropping them', () => {
  const event = { event_id: 'album', total_photos: 9, elapsed_ms: 12 };
  const photo = (file_id, needs_review) => ({ file_id, needs_review, file_name: 'photo.jpg', confidence: 0.58 });
  const matches = [photo('z', false), photo('a', false), photo('uncertain', true)];
  const result = api.groupSearchResults({ ...event, matches });
  assert.equal(result.folder_id, 'album');
  assert.deepEqual(result.matches.map(item => item.file_id), ['z', 'a']);
  assert.deepEqual(result.review.map(item => item.file_id), ['uncertain']);
  const onlyReview = api.groupSearchResults({ ...event, matches: [matches[2]] });
  assert.equal(onlyReview.matches.length, 0);
  assert.equal(onlyReview.review.length, 1);
});

test('multi-selfie search, LGPD removal, hub signup, orders, grants, and direct uploads work as expected', async () => {
  globalThis.document = { cookie: 'fm_csrf=local-csrf' };
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, options]);
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };

  await api.getHubClients('esportes');
  await api.signupHubTenant({
    name: 'Ilha Run',
    slug: 'ilha-run',
    owner_email: 'run@example.com',
    password: 'password123',
    category: 'esportes',
    listed_on_hub: true,
  });
  await api.searchPublicEventFaces('ev-2', ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'], 0.6, true);
  await api.requestPhotoRemoval('ev-2', { file_id: 'f1', requester_contact: 'a@b.com', reason: 'Privacidade' });
  await api.createPublicOrder('ev-2', { file_ids: ['f1', 'f2'], buyer_email: 'a@b.com', fee_passed_to_buyer: true });
  await api.confirmMockOrder('ev-2', 'ord-1');
  await api.uploadAdminEventPhotos('ev-2', [new File(['jpg'], 'foto.jpg', { type: 'image/jpeg' })]);
  await api.deleteAdminEventPhoto('ev-2', 'f1');
  await api.resolveAdminRemovalRequest('ev-2', 'req-1', 'remove_photo');

  assert.equal(calls[0][0], '/api/v1/hub/clients?category=esportes');
  assert.equal(calls[1][0], '/api/v1/hub/signup');
  assert.equal(calls[1][1].method, 'POST');
  assert.deepEqual(JSON.parse(calls[2][1].body), {
    target_faces: ['AAA', 'BBB'],
    tolerance: 0.6,
    consent_accepted: true,
  });
  assert.equal(calls[3][0], '/api/v1/public/events/ev-2/removal-requests');
  assert.equal(calls[4][0], '/api/v1/public/events/ev-2/orders');
  assert.equal(calls[5][0], '/api/v1/public/events/ev-2/orders/ord-1/confirm-mock');
  assert.equal(calls[6][0], '/api/v1/admin/events/ev-2/photos');
  assert.equal(calls[6][1].headers['X-CSRF-Token'], 'local-csrf');
  assert.equal(calls[6][1].body.getAll('files').length, 1);
  assert.equal(calls[7][0], '/api/v1/admin/events/ev-2/photos/f1');
  assert.equal(calls[7][1].method, 'DELETE');
  assert.equal(calls[7][1].headers['X-CSRF-Token'], 'local-csrf');
  assert.equal(calls[8][0], '/api/v1/admin/events/ev-2/removal-requests/req-1/resolve');
  assert.equal(calls[8][1].headers['X-CSRF-Token'], 'local-csrf');

  assert.equal(
    api.getPublicEventImageUrl('ev-2', 'f1', 'full', true, 'tok-99'),
    '/api/v1/public/events/ev-2/images/f1?size=full&download=true&grant=tok-99'
  );

  const pricing = api.calculateCartPricing(
    5,
    1500,
    [
      { min_qty: 3, unit_price_cents: 1200 },
      { min_qty: 5, unit_price_cents: 1000 },
    ],
    0.1,
    true
  );
  assert.deepEqual(pricing, {
    effectiveUnit: 1000,
    subtotal: 5000,
    platformFee: 500,
    total: 5500,
  });
});
