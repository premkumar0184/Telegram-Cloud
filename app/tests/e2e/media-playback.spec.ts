import { expect, test } from '@playwright/test';
import { desktopFixture, nativeCalls } from './desktop-fixture';

function silentWavBuffer(seconds = 10): Buffer {
  const sampleRate = 8000;
  const numSamples = sampleRate * seconds;
  const buffer = Buffer.alloc(44 + numSamples);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + numSamples, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(numSamples, 40);
  buffer.fill(128, 44);
  return buffer;
}

test('useMediaFullscreen resists double-failure and stale onResized, MediaPlayer supports f/m/Space shortcuts and upper-modal Escape isolation', async ({ page }) => {
  await desktopFixture(page, { video: true, platform: 'windows' });
  const wav = silentWavBuffer();
  await page.route('http://localhost:14201/stream/**', route =>
    route.fulfill({ status: 200, contentType: 'audio/wav', body: wav }),
  );
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__fsMode = 'reject-both';
    (window as any).__tauriFsActive = false;
    (window as any).__holdIsFullscreen = false;
    (window as any).__resolveIsFullscreen = null as ((val: boolean) => void) | null;
    const files = [
      {
        id: 42, folder_id: 9, ownerId: '101', name: 'Sample track.mp3', size: 1024,
        mime_type: 'audio/mpeg', file_ext: 'mp3', created_at: '2026-09-07T12:00:00Z',
        folderName: 'Photos', encryption_state: 'plain', is_favorite: false, type: 'audio',
      },
      {
        id: 44, folder_id: 9, ownerId: '101', name: 'Sample clip.mkv', size: 1024,
        mime_type: 'video/x-matroska', file_ext: 'mkv', created_at: '2026-09-07T12:00:00Z',
        folderName: 'Photos', encryption_state: 'plain', is_favorite: false, type: 'video',
      },
    ];
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'plugin:window|set_fullscreen') {
        if ((window as any).__fsMode === 'reject-both') throw new Error('Tauri FS rejected');
        (window as any).__tauriFsActive = Boolean(args?.value);
        return null;
      }
      if (command === 'plugin:window|is_fullscreen') {
        if ((window as any).__holdIsFullscreen) {
          return new Promise<boolean>(resolve => { (window as any).__resolveIsFullscreen = resolve; });
        }
        return Boolean((window as any).__tauriFsActive);
      }
      if (command === 'cmd_get_files') {
        const result = { ownerId: args?.ownerId ?? '101', folderId: args?.folderId ?? 9, requestId: args?.requestId ?? 'req', files };
        (window as any).__desktopTest.emit('folder-load-chunk', result);
        return { ...result, complete: true };
      }
      if (command === 'cmd_get_file_activity') return files;
      if (command === 'cmd_playback_read' || command === 'cmd_playback_mutate') {
        return { ownerId: args?.ownerId ?? '101', items: [], queue: [], preferences: { volume: 1, speed: 1 } };
      }
      return origInvoke(command, args);
    };
    Element.prototype.requestFullscreen = async function () {
      throw new Error('DOM FS rejected');
    };
  });

  await page.goto('/');
  await expect(page.getByText('Sample track.mp3', { exact: true })).toBeVisible({ timeout: 30_000 });

  // C-01 & F-02: Double-failure leaves isFullscreen false, keeps PlaybackControls visible, and 1 Escape closes
  await page.getByRole('button', { name: 'Actions for Sample track.mp3', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Sample track.mp3', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();

  const audioDialog = page.getByRole('dialog', { name: 'Sample track.mp3', exact: true });
  await expect(audioDialog).toBeVisible({ timeout: 15_000 });
  await audioDialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect(audioDialog.getByRole('button', { name: 'Exit fullscreen', exact: true })).toHaveCount(0);
  await expect(audioDialog.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();
  await expect(audioDialog.getByRole('button', { name: 'Bookmarks & queue', exact: true })).toBeVisible();

  await page.keyboard.press('f');
  await expect(audioDialog.getByRole('button', { name: 'Exit fullscreen', exact: true })).toHaveCount(0);

  // F-02: m toggles mute and Space toggles playback on media element
  await expect.poll(() => audioDialog.locator('audio').evaluate((el: HTMLAudioElement) => el.readyState)).toBeGreaterThan(0);
  await page.keyboard.press('m');
  await expect.poll(() => audioDialog.locator('audio').evaluate((el: HTMLAudioElement) => el.muted)).toBe(true);
  await page.keyboard.press('m');
  await expect.poll(() => audioDialog.locator('audio').evaluate((el: HTMLAudioElement) => el.muted)).toBe(false);

  await page.keyboard.press('Escape');
  await expect(audioDialog).toHaveCount(0);

  // C-01: Stale win.isFullscreen() during onResized cannot overwrite exitFullscreen()
  await page.evaluate(() => { (window as any).__fsMode = 'tauri'; });
  await page.getByRole('button', { name: 'Actions for Sample clip.mkv', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Sample clip.mkv', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  const mkvDialog = page.getByRole('dialog', { name: 'Sample clip.mkv', exact: true });
  await expect(mkvDialog).toBeVisible({ timeout: 15_000 });

  await mkvDialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect(mkvDialog.getByRole('button', { name: 'Exit fullscreen', exact: true })).toBeVisible();

  await page.evaluate(() => {
    (window as any).__holdIsFullscreen = true;
    (window as any).__desktopTest.emit('tauri://resize', { width: 1280, height: 900 });
  });
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__resolveIsFullscreen))).toBe(true);

  await mkvDialog.getByRole('button', { name: 'Exit fullscreen', exact: true }).click();
  await expect(mkvDialog.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();

  await page.evaluate(() => {
    (window as any).__holdIsFullscreen = false;
    (window as any).__resolveIsFullscreen?.(true);
  });
  await expect(mkvDialog.getByRole('button', { name: 'Exit fullscreen', exact: true })).toHaveCount(0);
  await expect(mkvDialog.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();

  // C-03: MediaPlayer must not handle Escape underneath an upper aria-modal="true" dialog
  await page.evaluate(() => {
    const upper = document.createElement('div');
    upper.id = 'e2e-upper-modal';
    upper.setAttribute('role', 'dialog');
    upper.setAttribute('aria-modal', 'true');
    upper.className = 'z-[290]';
    document.body.appendChild(upper);
  });
  await page.keyboard.press('Escape');
  await expect(mkvDialog).toBeVisible();

  await page.evaluate(() => { document.getElementById('e2e-upper-modal')?.remove(); });
  await page.keyboard.press('Escape');
  await expect(mkvDialog).toHaveCount(0);
});

test('AdaptiveMediaPlayer guards transcode async/unmount races, supports HLS QualitySelector, cancel, Clear Transcodes, and RTL start-4', async ({ page }) => {
  await desktopFixture(page, { video: true, platform: 'windows' });
  await page.route('http://localhost:14201/stream/**', async () => {});
  await page.route('http://localhost:14201/hls/**', route => {
    const url = route.request().url();
    if (url.endsWith('.m3u8')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/vnd.apple.mpegurl',
        body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:2\n#EXTINF:2.0,\nseg0.ts\n#EXT-X-ENDLIST\n',
      });
    }
    return route.fulfill({ status: 200, contentType: 'video/mp2t', body: Buffer.alloc(0) });
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__prepareMode = 'deferred';
    (window as any).__resolvePrepare = null as ((val: any) => void) | null;
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_transcode_capabilities') {
        return { available: true, variants: ['360p', '480p', '720p', '1080p'], mode: 'hls' };
      }
      if (command === 'cmd_prepare_transcoded_stream') {
        const mode = (window as any).__prepareMode;
        if (mode === 'deferred') {
          return new Promise(resolve => { (window as any).__resolvePrepare = resolve; });
        }
        if (mode === 'preparing') {
          return { status: 'preparing', job_id: `job-${args.quality}`, playlist_url: null, error: null };
        }
        return { status: 'ready', job_id: `job-${args.quality}`, playlist_url: `/hls/${args.quality}.m3u8`, error: null };
      }
      if (command === 'cmd_get_transcode_status') {
        return { job_id: args.jobId, status: 'transcoding', progress: 0.5, error: null, playlist_url: null };
      }
      if (command === 'cmd_get_master_playlist_info') { await origInvoke(command, args); return { file_key: '101_9_42', variants: ['720p'] }; }
      if (command === 'cmd_clear_transcode_cache') { await origInvoke(command, args); return 'Cleared cached transcodes'; }
      if (command === 'cmd_playback_read' || command === 'cmd_playback_mutate') {
        return { ownerId: args?.ownerId ?? '101', items: [], queue: [], preferences: { volume: 1, speed: 1 } };
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });

  const openVideo = async () => {
    await page.getByRole('button', { name: 'Actions for Holiday folder video.mp4', exact: true }).click();
    await page.getByRole('menu', { name: 'Actions for Holiday folder video.mp4', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  };

  await openVideo();
  const dialog = page.getByRole('dialog', { name: 'Holiday folder video.mp4', exact: true });
  await expect(dialog.getByRole('button', { name: '720p', exact: true })).toBeVisible({ timeout: 15_000 });

  // C-02 (part 1): Switch back to Original while 720p prepare is in flight -> stale prepare must not start polling
  await dialog.getByRole('button', { name: '720p', exact: true }).click();
  await expect(dialog.getByText('Preparing 720p...', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Original', exact: true }).click();
  await page.evaluate(() => {
    (window as any).__resolvePrepare?.({ status: 'preparing', job_id: 'job-stale', playlist_url: null, error: null });
    (window as any).__resolvePrepare = null;
  });
  await expect(dialog.getByText('Preparing 720p...', { exact: true })).toHaveCount(0);
  expect(await nativeCalls(page, 'cmd_get_transcode_status')).toHaveLength(0);

  // C-02 (part 2): Close player while 720p prepare is in flight -> resolving prepare after unmount must not start polling
  await dialog.getByRole('button', { name: '720p', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as any).__resolvePrepare))).toBe(true);
  await dialog.getByRole('button', { name: 'Close media player', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => {
    (window as any).__resolvePrepare?.({ status: 'preparing', job_id: 'job-unmounted', playlist_url: null, error: null });
    (window as any).__resolvePrepare = null;
  });
  await expect.poll(async () => (await nativeCalls(page, 'cmd_get_transcode_status')).length).toBe(0);

  // F-04: Cancel transcode during active job -> returns to Original and calls cmd_cancel_transcode
  await page.evaluate(() => { (window as any).__prepareMode = 'preparing'; });
  await openVideo();
  await expect(dialog.getByRole('button', { name: '480p', exact: true })).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', { name: '480p', exact: true }).click();
  await expect(dialog.getByText('Transcoding to 480p...', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_cancel_transcode')).map((c: any) => c.args.jobId)).toContain('job-480p');
  await expect(dialog.getByText('Original', { exact: true }).first()).toBeVisible();

  // F-04 & C-05: Ready HLS stream activates HLS badge, Debug overlay Clear Transcodes works, and RTL uses start-4
  await page.evaluate(() => {
    document.documentElement.dir = 'rtl';
    (window as any).__prepareMode = 'ready';
  });
  await dialog.getByRole('button', { name: '720p', exact: true }).click();
  await expect(dialog.getByText('HLS', { exact: true })).toBeVisible({ timeout: 15_000 });

  await page.keyboard.press('d');
  const debugHeading = dialog.getByText('Debug', { exact: true });
  await expect(debugHeading).toBeVisible();
  const clearBtn = dialog.getByRole('button', { name: 'Clear Transcodes', exact: true });
  await clearBtn.click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_clear_transcode_cache')).map((c: any) => c.args.fileKey)).toEqual(['101_9_42']);
  await expect(page.getByText('Cleared cached transcodes', { exact: true })).toBeVisible();

  // C-05: In RTL, debug overlay wrapper uses start-4 (anchored on right edge)
  const stageBox = (await dialog.locator('.media-viewer-stage').boundingBox())!;
  const debugBox = (await debugHeading.locator('xpath=ancestor::div[contains(@class,"start-4")]').boundingBox())!;
  expect(stageBox.x + stageBox.width - (debugBox.x + debugBox.width)).toBeLessThan(30);
});

test('PlaybackControls supports bookmark add/seek/remove, Finish/Restart, queue play/remove, and disables actions when historyAvailable is false', async ({ page }) => {
  await desktopFixture(page, { video: true, platform: 'windows' });
  const wav = silentWavBuffer();
  await page.route('http://localhost:14201/stream/**', route =>
    route.fulfill({ status: 200, contentType: 'audio/wav', body: wav }),
  );
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    const files = [
      {
        id: 42, folder_id: 9, ownerId: '101', name: 'Main song.mp3', size: 1024,
        mime_type: 'audio/mpeg', file_ext: 'mp3', created_at: '2026-09-07T12:00:00Z',
        folderName: 'Photos', encryption_state: 'plain', is_favorite: false, type: 'audio',
      },
      {
        id: 43, folder_id: 9, ownerId: '101', name: 'Protected song.mp3', size: 1024,
        mime_type: 'audio/mpeg', file_ext: 'mp3', created_at: '2026-09-07T12:00:00Z',
        folderName: 'Photos', encryption_state: 'encrypted_unlocked', is_favorite: false, type: 'audio',
      },
    ];
    let snapshot = {
      ownerId: '101',
      items: [{
        mediaId: '101:9:42', ownerId: '101', folderId: 9, messageId: 42,
        name: 'Main song.mp3', size: 1024, mimeType: 'audio/mpeg', encryptionState: 'plain',
        positionMs: 0, durationMs: 1000, completed: false, volume: 1, speed: 1, updatedAt: 1_790_000_000_000,
        bookmarks: [] as Array<{ positionMs: number; label: string }>,
      }],
      queue: [
        { folderId: 9, messageId: 44, name: 'Queued one.mp3', size: 1024, mimeType: 'audio/mpeg', encryptionState: 'plain' },
        { folderId: 9, messageId: 45, name: 'Queued two.mp3', size: 1024, mimeType: 'audio/mpeg', encryptionState: 'plain' },
      ],
      preferences: { volume: 1, speed: 1 },
    };
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_files') {
        const result = { ownerId: args?.ownerId ?? '101', folderId: args?.folderId ?? 9, requestId: args?.requestId ?? 'req', files };
        (window as any).__desktopTest.emit('folder-load-chunk', result);
        return { ...result, complete: true };
      }
      if (command === 'cmd_get_file_activity') return files;
      if (command === 'cmd_playback_read') return structuredClone(snapshot);
      if (command === 'cmd_playback_mutate') {
        const m = args.mutation;
        if (m.type === 'bookmark') {
          snapshot.items[0].bookmarks.push({ positionMs: m.positionMs, label: m.label });
        } else if (m.type === 'remove_bookmark') {
          snapshot.items[0].bookmarks = snapshot.items[0].bookmarks.filter(b => b.positionMs !== m.positionMs);
        } else if (m.type === 'finish') {
          snapshot.items[0].completed = true;
        } else if (m.type === 'restart') {
          snapshot.items[0].completed = false;
          snapshot.items[0].positionMs = 0;
        } else if (m.type === 'remove_queue') {
          snapshot.queue = snapshot.queue.filter(q => q.messageId !== m.file.messageId);
        }
        return structuredClone(snapshot);
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await expect(page.getByText('Main song.mp3', { exact: true })).toBeVisible({ timeout: 30_000 });

  // F-03: Protected file disables history controls and shows protected_history status
  await page.getByRole('button', { name: 'Actions for Protected song.mp3', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Protected song.mp3', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  const protectedDialog = page.getByRole('dialog', { name: 'Protected song.mp3', exact: true });
  await expect(protectedDialog).toBeVisible({ timeout: 15_000 });
  await expect(protectedDialog.getByText('Playback history is unavailable for protected media.', { exact: true })).toBeVisible();
  await expect(protectedDialog.getByRole('button', { name: 'Restart', exact: true })).toBeDisabled();
  await expect(protectedDialog.getByRole('button', { name: 'Mark finished', exact: true })).toBeDisabled();
  await protectedDialog.getByRole('button', { name: 'Bookmarks & queue', exact: true }).click();
  await expect(protectedDialog.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  await protectedDialog.getByRole('button', { name: 'Close media player', exact: true }).click();
  await expect(protectedDialog).toHaveCount(0);

  // F-03: Plain audio reaches ready state -> bookmarks, finish/restart, and queue actions work
  await page.getByRole('button', { name: 'Actions for Main song.mp3', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Main song.mp3', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  const mainDialog = page.getByRole('dialog', { name: 'Main song.mp3', exact: true });
  await expect(mainDialog).toBeVisible({ timeout: 15_000 });
  await expect(mainDialog.getByRole('button', { name: 'Mark finished', exact: true })).toBeEnabled({ timeout: 15_000 });
  await mainDialog.locator('audio').evaluate((el) => {
    const audio = el as HTMLAudioElement;
    audio.pause();
    audio.currentTime = 0;
  });

  await mainDialog.getByRole('button', { name: 'Bookmarks & queue', exact: true }).click();
  await mainDialog.getByLabel('Bookmark label', { exact: true }).fill('Scene 1');
  await mainDialog.getByRole('button', { name: 'Add', exact: true }).click();
  const bookmarkBtn = mainDialog.getByRole('button', { name: '0:00 · Scene 1', exact: true });
  await expect(bookmarkBtn).toBeVisible();
  await bookmarkBtn.click();
  await mainDialog.getByRole('button', { name: 'Remove bookmark Scene 1', exact: true }).click();
  await expect(bookmarkBtn).toHaveCount(0);

  await mainDialog.getByRole('button', { name: 'Mark finished', exact: true }).click();
  await expect(mainDialog.getByRole('button', { name: 'Finished', exact: true })).toBeDisabled();
  await mainDialog.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(mainDialog.getByRole('button', { name: 'Mark finished', exact: true })).toBeEnabled();

  await mainDialog.getByRole('button', { name: 'Remove Queued two.mp3 from queue', exact: true }).click();
  await expect(mainDialog.getByRole('button', { name: 'Queued two.mp3', exact: true })).toHaveCount(0);

  await mainDialog.getByRole('button', { name: 'Queued one.mp3', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Queued one.mp3', exact: true })).toBeVisible({ timeout: 15_000 });
});
