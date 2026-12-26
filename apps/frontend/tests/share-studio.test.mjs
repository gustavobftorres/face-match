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
    platform: 'browser',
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

test('normalizeBaseMimeType and normalizeShareFileName align extensions and strip codec params', () => {
  assert.equal(formats.normalizeBaseMimeType('video/mp4;codecs=avc1.42E01E'), 'video/mp4');
  assert.equal(formats.normalizeBaseMimeType('image/JPEG; charset=utf-8'), 'image/jpeg');
  assert.equal(formats.normalizeBaseMimeType('application/octet-stream'), 'image/jpeg');
  assert.equal(formats.normalizeBaseMimeType(''), 'image/jpeg');

  assert.equal(formats.normalizeShareFileName('DSC_1234.HEIC', 'image/jpeg'), 'DSC_1234.jpg');
  assert.equal(formats.normalizeShareFileName('sem-extensao', 'image/jpeg'), 'sem-extensao.jpg');
  assert.equal(formats.normalizeShareFileName('clip.webm', 'video/mp4;codecs=avc1.42E01E'), 'clip.mp4');
});

test('buildShareFileName and buildShareCaption produce clean share metadata', () => {
  assert.equal(
    formats.buildShareFileName('Siqui Floripa', 'color-mosaic', 'story', 'jpg'),
    'siqui-floripa-color-mosaic-story.jpg'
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

test('resolveVideoDurationMs enforces at least 15 seconds for story videos', () => {
  assert.equal(formats.MIN_STORY_VIDEO_DURATION_MS, 15_000);
  assert.equal(formats.resolveVideoDurationMs(undefined), 15_000);
  assert.equal(formats.resolveVideoDurationMs(3_000), 15_000);
  assert.equal(formats.resolveVideoDurationMs(5_000), 15_000);
  assert.equal(formats.resolveVideoDurationMs(15_000), 15_000);
  assert.equal(formats.resolveVideoDurationMs(20_000), 20_000);
  assert.equal(formats.resolveVideoDurationMs(Number.NaN), 15_000);
});

test('pickSupportedVideoMimeType prefers mp4 over webm and exposes clean base MIME', () => {
  const mp4CodecPick = formats.pickSupportedVideoMimeType((m) => m === 'video/mp4;codecs=avc1.42E01E');
  assert.deepEqual(mp4CodecPick, {
    mimeType: 'video/mp4;codecs=avc1.42E01E',
    baseMimeType: 'video/mp4',
    extension: 'mp4',
    instagramCompatible: true,
  });

  const mp4Pick = formats.pickSupportedVideoMimeType((m) => m === 'video/mp4' || m === 'video/webm');
  assert.deepEqual(mp4Pick, {
    mimeType: 'video/mp4',
    baseMimeType: 'video/mp4',
    extension: 'mp4',
    instagramCompatible: true,
  });

  const webmPick = formats.pickSupportedVideoMimeType((m) => m === 'video/webm;codecs=vp9');
  assert.deepEqual(webmPick, {
    mimeType: 'video/webm;codecs=vp9',
    baseMimeType: 'video/webm',
    extension: 'webm',
    instagramCompatible: false,
  });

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
  assert.equal(siquiProfile.animationDurationMs, 15_000);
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

test('detectMobilePlatform handles iOS, iPadOS, Android, and desktop and builds valid Instagram deep links', () => {
  assert.equal(exporter.detectMobilePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', 5), 'ios');
  assert.equal(exporter.detectMobilePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'ios');
  assert.equal(exporter.detectMobilePlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), 'desktop');
  assert.equal(exporter.detectMobilePlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 5), 'android');

  assert.equal(exporter.buildInstagramStoriesDeepLink('ios'), 'instagram://story-camera');
  assert.ok(exporter.buildInstagramStoriesDeepLink('android').startsWith('intent://story-camera/#Intent;'));
  assert.equal(exporter.buildInstagramFeedDeepLink('ios'), 'instagram://camera');
  assert.ok(exporter.buildInstagramFeedDeepLink('android').startsWith('intent://instagram.com/_n/camera/#Intent;'));
});

test('shareFileOnlyNatively distinguishes shared, cancelled, gesture_expired, and unsupported', async () => {
  const prevNav = globalThis.navigator;
  const file = new File(['jpg'], 'story.jpg', { type: 'image/jpeg' });
  const sharedPayloads = [];

  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        canShare: (payload) => Array.isArray(payload?.files) && payload.files.length === 1,
        share: async (payload) => {
          sharedPayloads.push(payload);
        },
      },
    });
    assert.equal(await exporter.shareFileOnlyNatively(file), 'shared');
    assert.deepEqual(Object.keys(sharedPayloads[0]), ['files']);

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        canShare: () => true,
        share: async () => {
          throw new DOMException('Cancelled', 'AbortError');
        },
      },
    });
    assert.equal(await exporter.shareFileOnlyNatively(file), 'cancelled');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        canShare: () => true,
        share: async () => {
          throw new DOMException('Expired activation', 'NotAllowedError');
        },
      },
    });
    assert.equal(await exporter.shareFileOnlyNatively(file), 'gesture_expired');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        canShare: () => false,
        share: async () => {},
      },
    });
    assert.equal(await exporter.shareFileOnlyNatively(file), 'unsupported');
  } finally {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
  }
});

test('shareToInstagram skips desktop OS share sheet, guides iOS with story-camera, handles Android and rejects WebM', async () => {
  const prevNav = globalThis.navigator;
  const prevDoc = globalThis.document;
  const prevCreateObjectURL = URL.createObjectURL;
  const prevRevokeObjectURL = URL.revokeObjectURL;

  const downloads = [];
  const fakeDoc = {
    createElement: () => ({
      href: '',
      download: '',
      click() {
        downloads.push(this.download);
      },
      remove() {},
    }),
    body: {
      appendChild() {},
    },
  };

  Object.defineProperty(globalThis, 'document', { configurable: true, value: fakeDoc });
  URL.createObjectURL = () => 'blob:mock';
  URL.revokeObjectURL = () => {};

  const jpegFile = new File(['jpg'], 'story.jpg', { type: 'image/jpeg' });
  const webmFile = new File(['webm'], 'story.webm', { type: 'video/webm' });

  try {
    let desktopShareCalled = false;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        maxTouchPoints: 0,
        canShare: () => true,
        share: async () => {
          desktopShareCalled = true;
        },
      },
    });
    const desktopStory = await exporter.shareToInstagramStories(jpegFile);
    assert.equal(desktopShareCalled, false);
    assert.equal(desktopStory.outcome, 'downloaded_desktop');
    assert.equal(desktopStory.platform, 'desktop');
    assert.equal(desktopStory.deepLink, null);
    assert.equal(downloads.at(-1), 'story.jpg');

    const desktopFeed = await exporter.shareToInstagramFeed(jpegFile);
    assert.equal(desktopFeed.outcome, 'downloaded_desktop');
    assert.equal(desktopFeed.deepLink, 'https://www.instagram.com/');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        maxTouchPoints: 5,
        canShare: () => true,
        share: async () => {},
      },
    });
    const iosShared = await exporter.shareToInstagramStories(jpegFile);
    assert.equal(iosShared.outcome, 'ios_shared');
    assert.equal(iosShared.deepLink, 'instagram://story-camera');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        maxTouchPoints: 5,
      },
    });
    const downloadsBeforeIosManual = downloads.length;
    const iosManual = await exporter.shareToInstagramStories(jpegFile);
    assert.equal(iosManual.outcome, 'ios_manual');
    assert.equal(iosManual.deepLink, 'instagram://story-camera');
    assert.equal(downloads.length, downloadsBeforeIosManual);

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)',
        maxTouchPoints: 5,
        canShare: () => true,
        share: async () => {},
      },
    });
    const androidShared = await exporter.shareToInstagramStories(jpegFile);
    assert.equal(androidShared.outcome, 'shared');
    assert.ok(androidShared.deepLink.startsWith('intent://story-camera/#Intent;'));

    const webmBlocked = await exporter.shareToInstagramStories(webmFile);
    assert.equal(webmBlocked.outcome, 'unsupported_video_format');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)',
        maxTouchPoints: 5,
      },
    });
    const androidFallback = await exporter.shareToInstagramStories(jpegFile);
    assert.equal(androidFallback.outcome, 'android_fallback');
    assert.equal(downloads.at(-1), 'story.jpg');
  } finally {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
    Object.defineProperty(globalThis, 'document', { configurable: true, value: prevDoc });
    URL.createObjectURL = prevCreateObjectURL;
    URL.revokeObjectURL = prevRevokeObjectURL;
  }
});
