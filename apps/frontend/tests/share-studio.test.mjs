import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

async function loadTsModule(entryPath) {
  const result = await build({
    entryPoints: [entryPath],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    alias: {
      '@': new URL('../src', import.meta.url).pathname,
    },
  });
  const code = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

const formats = await loadTsModule(new URL('../src/lib/share-studio/formats.ts', import.meta.url).pathname);
const exporter = await loadTsModule(new URL('../src/lib/share-studio/export.ts', import.meta.url).pathname);
const registry = await loadTsModule(new URL('../src/lib/share-studio/registry.ts', import.meta.url).pathname);
const themeRegistry = await loadTsModule(new URL('../src/themes/registry.ts', import.meta.url).pathname);

test('computeCoverCrop centers landscape photos into 9:16 story frames and respects zoom', () => {
  const crop = formats.computeCoverCrop(1600, 1200, 1080, 1920, 1);
  assert.equal(Math.round(crop.sh), 1200);
  assert.equal(Math.round(crop.sw), 675);
  assert.equal(Math.round(crop.sx), 463);
  assert.equal(crop.sy, 0);

  const zoomed = formats.computeCoverCrop(1600, 1200, 1080, 1920, 2);
  assert.equal(Math.round(zoomed.sw), 338);
  assert.equal(Math.round(zoomed.sh), 600);
});

test('extractInstagramHandle normalizes URLs, handles, and fallbacks', () => {
  assert.equal(formats.extractInstagramHandle('https://www.instagram.com/_siqui/', '@fallback'), '@_siqui');
  assert.equal(formats.extractInstagramHandle('@anyclubfl', '@fallback'), '@anyclubfl');
  assert.equal(formats.extractInstagramHandle('', '@_siqui'), '@_siqui');
  assert.equal(formats.extractInstagramHandle(null, '@_siqui'), '@_siqui');
});

test('buildShareFileName and buildShareCaption produce clean share metadata', () => {
  assert.equal(
    formats.buildShareFileName('Siqui Floripa', 'color-mosaic', 'story', 'png'),
    'siqui-floripa-color-mosaic-story.png'
  );
  assert.deepEqual(
    formats.SHARE_FORMAT_LIST.map((item) => item.id),
    ['story', 'portrait']
  );
  assert.equal(
    formats.buildShareCaption('Siqui', '16.10.2026 - siqui', 'https://siqui.localhost'),
    'Minha foto no 16.10.2026 - siqui https://siqui.localhost'
  );
  assert.equal(
    formats.buildShareCaption('Siqui', 'Festa de Verão'),
    'Minha foto no Festa de Verão · Siqui'
  );
  assert.ok(formats.buildWhatsAppShareUrl('Oi!').startsWith('https://wa.me/?text='));
});

test('pickSupportedVideoMimeType prefers mp4 over webm and handles unsupported browsers', () => {
  const mp4Pick = formats.pickSupportedVideoMimeType((m) => m === 'video/mp4' || m === 'video/webm');
  assert.deepEqual(mp4Pick, { mimeType: 'video/mp4', extension: 'mp4' });

  const webmPick = formats.pickSupportedVideoMimeType((m) => m === 'video/webm;codecs=vp9');
  assert.deepEqual(webmPick, { mimeType: 'video/webm;codecs=vp9', extension: 'webm' });

  assert.equal(formats.pickSupportedVideoMimeType(() => false), null);
  assert.equal(formats.pickSupportedVideoMimeType(undefined), null);
});

test('resolveShareBrandProfile activates Siqui presets while keeping other tenants disabled until configured', () => {
  const siquiProfile = registry.resolveShareBrandProfile(
    { name: 'Siqui', slug: 'siqui', theme_key: 'siqui', instagram_url: 'https://www.instagram.com/_siqui/' },
    themeRegistry.CLIENT_THEMES.siqui
  );
  assert.equal(siquiProfile.enabled, true);
  assert.equal(siquiProfile.brandHandle, '@_siqui');
  assert.equal(siquiProfile.defaultFormat, 'story');
  assert.equal(siquiProfile.defaultFrameId, 'color-mosaic');
  assert.deepEqual(
    siquiProfile.presets.map((preset) => preset.id),
    ['color-mosaic', 'polaroid-pista', 'clean-badge']
  );
  assert.ok(siquiProfile.presets.every((preset) => preset.supportsAnimation && typeof preset.render === 'function'));

  const anyclubProfile = registry.resolveShareBrandProfile(
    { name: 'AnyClub', slug: 'anyclub', theme_key: 'anyclub', instagram_url: 'https://www.instagram.com/anyclubfl/' },
    themeRegistry.CLIENT_THEMES.anyclub
  );
  assert.equal(anyclubProfile.enabled, false);
  assert.equal(anyclubProfile.presets.length, 0);

  const apogeeProfile = registry.resolveShareBrandProfile(
    { name: 'Apogee', slug: 'apogee', theme_key: 'apogee', instagram_url: 'https://www.instagram.com/apogeefln/' },
    themeRegistry.CLIENT_THEMES.apogee
  );
  assert.equal(apogeeProfile.enabled, false);
  assert.equal(apogeeProfile.presets.length, 0);
});

test('share studio source files exist and stay modular', async () => {
  const readme = await readFile(new URL('../src/lib/share-studio/README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes('Share Studio'));
});

test('instagram story and feed share use files-only Web Share payload and platform deep links', async () => {
  assert.equal(exporter.detectMobilePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'), 'ios');
  assert.equal(exporter.detectMobilePlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), 'android');
  assert.equal(exporter.detectMobilePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X)'), 'desktop');
  assert.equal(exporter.buildInstagramStoriesDeepLink('ios'), 'instagram-stories://share');
  assert.ok(exporter.buildInstagramStoriesDeepLink('android').startsWith('intent://story-camera#Intent;'));
  assert.equal(exporter.buildInstagramFeedDeepLink('ios'), 'instagram://camera');
  assert.ok(exporter.buildInstagramFeedDeepLink('android').startsWith('intent://instagram.com/_n/camera/#Intent;'));

  const sharedPayloads = [];
  const prevNav = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      canShare: (payload) => Array.isArray(payload?.files) && payload.files.length === 1,
      share: async (payload) => {
        sharedPayloads.push(payload);
      },
    },
  });
  try {
    const file = new File(['png'], 'story.png', { type: 'image/png' });
    const outcome = await exporter.shareFileOnlyNatively(file);
    assert.equal(outcome, 'shared');
    assert.deepEqual(Object.keys(sharedPayloads[0]), ['files']);
  } finally {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
  }
});
