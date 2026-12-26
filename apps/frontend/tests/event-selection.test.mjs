import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';

const source = await readFile(new URL('../src/lib/event-selection.ts', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'ts', format: 'esm' });
const selection = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

const indexing = { id: 'evt-1', slug: 'primeiro', index_status: 'indexing' };
const ready = { id: 'evt-2', slug: 'segundo', index_status: 'ready' };
const failed = { id: 'evt-3', slug: 'terceiro', index_status: 'failed' };

test('linked slug selects the matching event', () => {
  assert.deepEqual(selection.resolveEventSelection([indexing, ready], 'primeiro'), {
    event: indexing,
    linkedEventUnavailable: false,
  });
});

test('linked id selects the matching event', () => {
  assert.deepEqual(selection.resolveEventSelection([indexing, ready], 'evt-2'), {
    event: ready,
    linkedEventUnavailable: false,
  });
});

test('unknown or closed slug never falls back to another published event', () => {
  assert.deepEqual(selection.resolveEventSelection([indexing, ready], 'encerrado'), {
    event: null,
    linkedEventUnavailable: true,
  });
});

test('client root selects the first ready event', () => {
  assert.deepEqual(selection.resolveEventSelection([indexing, ready, failed]), {
    event: ready,
    linkedEventUnavailable: false,
  });
  assert.deepEqual(selection.resolveEventSelection([indexing, ready], ''), {
    event: ready,
    linkedEventUnavailable: false,
  });
});

test('client root falls back to the first event when none is ready', () => {
  assert.deepEqual(selection.resolveEventSelection([indexing, failed], undefined), {
    event: indexing,
    linkedEventUnavailable: false,
  });
});

test('empty event list selects nothing', () => {
  assert.deepEqual(selection.resolveEventSelection([]), { event: null, linkedEventUnavailable: false });
  assert.deepEqual(selection.resolveEventSelection([], 'primeiro'), { event: null, linkedEventUnavailable: true });
});

test('filterPublicEvents filters by query across name, slug, and description', () => {
  const events = [
    { name: 'Corrida da Lagoa', slug: 'corrida-lagoa', description: '5km matinal', delivery_mode: 'free' },
    { name: 'Festa Siqui', slug: 'siqui-2026', description: 'Edição verão', delivery_mode: 'paid' },
  ];
  assert.equal(selection.filterPublicEvents(events, '').length, 2);
  assert.deepEqual(
    selection.filterPublicEvents(events, 'lagoa').map((e) => e.slug),
    ['corrida-lagoa']
  );
  assert.deepEqual(
    selection.filterPublicEvents(events, 'verão').map((e) => e.slug),
    ['siqui-2026']
  );
  assert.deepEqual(
    selection.filterPublicEvents(events, '2026').map((e) => e.slug),
    ['siqui-2026']
  );
  assert.deepEqual(selection.filterPublicEvents(events, 'inexistente'), []);
});

test('filterPublicEvents filters by delivery mode', () => {
  const events = [
    { name: 'Aberto', slug: 'aberto', description: null },
    { name: 'Pago', slug: 'pago', description: null, delivery_mode: 'paid' },
  ];
  assert.deepEqual(
    selection.filterPublicEvents(events, '', 'free').map((e) => e.slug),
    ['aberto']
  );
  assert.deepEqual(
    selection.filterPublicEvents(events, '', 'paid').map((e) => e.slug),
    ['pago']
  );
});
