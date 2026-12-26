import { expect, test, type Page } from '@playwright/test';
import axe from 'axe-core';
import { desktopFixture, nativeCalls, openSettings } from './desktop-fixture';

const PALETTE_CHUNK_RE = /commandpalette|cmdk/i;

async function audit(page: Page, context: string | null = '[role="dialog"][aria-modal="true"]') {
  await page.evaluate(async () => {
    await Promise.allSettled(
      document
        .getAnimations()
        .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map(animation => animation.finished),
    );
  });
  await page.addScriptTag({ content: axe.source });
  return page.evaluate(async target => {
    const result = await (window as any).axe.run(target ?? document);
    return result.violations.map((violation: any) => ({
      id: violation.id,
      nodes: violation.nodes.map((node: any) => ({
        target: node.target,
        html: node.html,
        failureSummary: node.failureSummary,
      })),
    }));
  }, context);
}

async function findLegacyTelegramClasses(page: Page, rootSelector: string) {
  return page.evaluate(selector => {
    const root = document.querySelector(selector);
    if (!root) throw new Error(`Expected element matching ${selector}`);
    const matches: Array<{ tag: string; classes: string[] }> = [];
    for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
      const cls = el.getAttribute('class') || '';
      const found = cls.split(/\s+/).filter(token => token.startsWith('telegram-'));
      if (found.length > 0) {
        matches.push({ tag: el.tagName.toLowerCase(), classes: found });
      }
    }
    return matches;
  }, rootSelector);
}

async function installWorkspaceFixture(page: Page) {
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    const now = Date.now();
    const oldDate = new Date(now - 400 * 86_400_000).toISOString();
    const recentDate = new Date(now - 2 * 86_400_000).toISOString();

    const workspaceFiles = [
      {
        id: 42,
        folder_id: 9,
        ownerId: '101',
        name: 'Holiday folder video.mp4',
        size: 120 * 1024 * 1024,
        mime_type: 'video/mp4',
        file_ext: 'mp4',
        created_at: recentDate,
        folderName: 'Photos',
        encryption_state: 'plain',
        is_favorite: true,
        type: 'video',
        key: '9:42',
        tags: ['trip'],
        collectionIds: ['col-1'],
      },
      {
        id: 43,
        folder_id: 9,
        ownerId: '101',
        name: 'Holiday folder photo.jpg',
        size: 2048,
        mime_type: 'image/jpeg',
        file_ext: 'jpg',
        created_at: recentDate,
        folderName: 'Photos',
        encryption_state: 'plain',
        is_favorite: false,
        type: 'image',
        key: '9:43',
        tags: [],
        collectionIds: ['col-1'],
      },
      {
        id: 44,
        folder_id: null,
        ownerId: '101',
        name: 'Holiday folder photo.jpg',
        size: 2048,
        mime_type: 'image/jpeg',
        file_ext: 'jpg',
        created_at: oldDate,
        folderName: 'Saved Messages',
        encryption_state: 'plain',
        is_favorite: false,
        type: 'image',
        key: 'saved:44',
        tags: [],
        collectionIds: [],
      },
    ];

    const byOwner: Record<string, any> = {
      '101': {
        ownerId: '101',
        files: workspaceFiles.map(file => ({ ...file, tags: [...file.tags], collectionIds: [...file.collectionIds] })),
        collections: [
          { id: 'col-1', name: 'Summer Trips', color: 'blue', icon: 'plane', coverKey: '9:43' },
        ],
        searches: [
          {
            id: 'search-1',
            name: 'Trip Videos',
            query: 'Holiday',
            filters: { type: 'video', size: 'any', date: 'any', scope: 'all', protection: 'any' },
            tags: ['trip'],
            folderKey: null,
            collectionId: null,
            favoritesOnly: false,
          },
        ],
        scans: [{ folderId: 9, folderName: 'Photos', complete: true, updatedAt: now }],
      },
      '202': {
        ownerId: '202',
        files: [],
        collections: [],
        searches: [],
        scans: [],
      },
    };

    const workspaceState = {
      holdMutate: false,
      mutateCalls: [] as Array<{ ownerId: string; mutation: any }>,
      resolveMutate: null as null | (() => void),
      rejectMutate: null as null | ((reason: unknown) => void),
    };
    (window as any).__workspaceFixture = workspaceState;

    const snapshotFor = (ownerId: string) => {
      const entry = byOwner[ownerId] ?? { ownerId, files: [], collections: [], searches: [], scans: [] };
      return {
        ownerId,
        files: entry.files,
        collections: entry.collections,
        searches: entry.searches,
        scans: entry.scans,
        nextCursor: null,
        totalFiles: entry.files.length,
      };
    };

    tauri.invoke = async (command: string, args: any = {}) => {
      if (command === 'cmd_workspace_read') {
        return snapshotFor(args.ownerId ?? '101');
      }
      if (command === 'cmd_workspace_mutate') {
        const ownerId = args.ownerId ?? '101';
        const mutation = args.mutation;
        workspaceState.mutateCalls.push({ ownerId, mutation });
        if (workspaceState.holdMutate) {
          await new Promise<void>((resolve, reject) => {
            workspaceState.resolveMutate = resolve;
            workspaceState.rejectMutate = reject;
          });
        }
        const entry = byOwner[ownerId];
        if (entry) {
          if (mutation.type === 'tag') {
            entry.files = entry.files.map((file: any) => {
              if (!mutation.keys.includes(file.key)) return file;
              const tags = mutation.add
                ? Array.from(new Set([...file.tags, mutation.tag]))
                : file.tags.filter((item: string) => item !== mutation.tag);
              return { ...file, tags };
            });
          } else if (mutation.type === 'save_collection') {
            const exists = entry.collections.some((c: any) => c.id === mutation.collection.id);
            entry.collections = exists
              ? entry.collections.map((c: any) => c.id === mutation.collection.id ? mutation.collection : c)
              : [...entry.collections, mutation.collection];
          } else if (mutation.type === 'remove_collection') {
            entry.collections = entry.collections.filter((c: any) => c.id !== mutation.id);
          } else if (mutation.type === 'favorite') {
            entry.files = entry.files.map((file: any) => file.key === mutation.key ? { ...file, is_favorite: mutation.value } : file);
          }
        }
        return snapshotFor(ownerId);
      }
      if (command === 'cmd_playback_read') {
        return {
          ownerId: args.ownerId ?? '101',
          items: [
            {
              mediaId: '101:9:42',
              ownerId: args.ownerId ?? '101',
              folderId: 9,
              messageId: 42,
              name: 'Holiday folder video.mp4',
              size: 120 * 1024 * 1024,
              mimeType: 'video/mp4',
              encryptionState: 'plain',
              positionMs: 15_000,
              durationMs: 60_000,
              completed: false,
              volume: 1,
              speed: 1,
              updatedAt: now,
              bookmarks: [{ positionMs: 5_000, label: 'Intro' }],
            },
          ],
          queue: [],
          preferences: { volume: 1, speed: 1 },
        };
      }
      if (command === 'cmd_offline_packs_list') {
        return {
          ownerId: args.ownerId ?? '101',
          packs: [
            {
              id: 'pack-1',
              ownerId: args.ownerId ?? '101',
              name: 'Weekend Trip',
              wifiOnly: true,
              expiresAt: null,
              createdAt: now,
              updatedAt: now,
              status: 'ready',
              waitingReason: null,
              autoResume: false,
              activeRun: null,
              files: [
                {
                  file: workspaceFiles[1],
                  status: 'ready',
                  downloadedBytes: 2048,
                  error: null,
                },
              ],
            },
          ],
          freeBytes: 10 * 1024 ** 3,
          reserveBytes: 512 * 1024 ** 2,
          network: { known: true, connected: true, wifi: true },
        };
      }
      if (command === 'cmd_cleanup_list') {
        return [];
      }
      if (command === 'cmd_transfer_activity') {
        return {
          ownerId: args.ownerId ?? '101',
          jobs: [
            {
              id: 'act-1',
              ownerId: args.ownerId ?? '101',
              direction: 'download',
              kind: 'download',
              status: 'failed',
              filename: 'Holiday archive.zip',
              folderId: 9,
              messageId: 45,
              progress: 40,
              transferredBytes: 400,
              totalBytes: 1000,
              speedBytesPerSec: 0,
              queuePosition: 0,
              revision: 1,
              createdAt: now - 60_000,
              updatedAt: now - 10_000,
              error: 'Controlled connection reset',
              errorCategory: 'network',
            },
          ],
          legacy: [],
        };
      }
      if (command === 'cmd_storage_read') {
        return {
          ownerId: args.ownerId ?? '101',
          categories: [
            { id: 'kept', bytes: 2048, reclaimableBytes: 0, fileCount: 1, measured: true },
            { id: 'previews', bytes: 4096, reclaimableBytes: 4096, fileCount: 2, measured: true },
            { id: 'thumbnails', bytes: 1024, reclaimableBytes: 1024, fileCount: 1, measured: true },
            { id: 'converted', bytes: 0, reclaimableBytes: 0, fileCount: 0, measured: true },
            { id: 'downloads', bytes: 8192, reclaimableBytes: 0, fileCount: 1, measured: true },
            { id: 'staging', bytes: 0, reclaimableBytes: 0, fileCount: 0, measured: true },
          ],
          freeBytes: 12 * 1024 ** 3,
          limits: {
            previews: 512 * 1024 ** 2,
            thumbnails: 128 * 1024 ** 2,
            converted: 1024 * 1024 ** 3,
          },
        };
      }
      return origInvoke(command, args);
    };
  });
}

test('Command Palette lazy-loads on Control+k, filters and executes keyboard commands, and restores focus on close', async ({ page }) => {
  const paletteRequests: string[] = [];
  page.on('request', req => {
    if (PALETTE_CHUNK_RE.test(req.url())) {
      paletteRequests.push(req.url());
    }
  });

  await desktopFixture(page, { settings: { viewMode: 'list' } });
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  expect(paletteRequests, 'CommandPalette and cmdk must not load before Control+k').toEqual([]);

  const uploadBtn = page.getByRole('button', { name: 'Upload', exact: true });
  await uploadBtn.focus();
  await expect(uploadBtn).toBeFocused();

  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'File actions', exact: true });
  await expect(palette).toBeVisible({ timeout: 15_000 });
  await expect(palette).toHaveAttribute('aria-modal', 'true');
  expect(paletteRequests.length, 'CommandPalette chunk loads on first Control+k').toBeGreaterThan(0);

  const input = palette.getByPlaceholder('Find a category', { exact: true });
  await expect(input).toHaveAttribute('role', 'combobox');
  await expect(input).toBeFocused();

  // Escape closes palette and restores focus to opener
  await page.keyboard.press('Escape');
  await expect(palette).toHaveCount(0);
  await expect(uploadBtn).toBeFocused();

  // Control+k toggles palette closed and restores focus
  await page.keyboard.press('Control+k');
  await expect(palette).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(palette).toHaveCount(0);
  await expect(uploadBtn).toBeFocused();

  // Empty state and command filtering
  await page.keyboard.press('Control+k');
  await expect(palette).toBeVisible();
  await expect(palette.getByText('Settings', { exact: true })).toBeVisible();

  await input.fill('nonexistent-phase4-command');
  await expect(palette.getByText('No matching categories', { exact: true })).toBeVisible();
  await expect(palette.getByRole('option')).toHaveCount(0);

  await input.fill('Preferences');
  await expect(palette.getByRole('option', { name: /Preferences/ })).toBeVisible();

  // Execute Settings -> Themes via Enter
  await input.fill('Themes');
  await expect(palette.getByRole('option', { name: /Themes/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(palette).toHaveCount(0);
  const settingsDialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await expect(settingsDialog).toBeVisible();
  await expect(settingsDialog.locator('#settings-dialog-title + p')).toHaveText('Themes');
  await page.keyboard.press('Escape');
  await expect(settingsDialog).toHaveCount(0);

  // Switch folder to Photos via Enter
  await page.keyboard.press('Control+k');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');
  await input.fill('Photos');
  await expect(palette.getByRole('option', { name: /Photos/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(palette).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();

  // Switch smart view to Favorites via Enter
  await page.keyboard.press('Control+k');
  await input.fill('Favorites');
  await expect(palette.getByRole('option', { name: /Favorites/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(palette).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Favorites', exact: true })).toBeVisible();

  // Toggle view mode to Grid via Enter
  await page.keyboard.press('Control+k');
  await input.fill('Switch to Grid');
  await expect(palette.getByRole('option', { name: /Switch to Grid/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(palette).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Switch to Grid', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Toggle theme to Light Mode via Enter
  await page.keyboard.press('Control+k');
  await input.fill('Light Mode');
  await expect(palette.getByRole('option', { name: /Light Mode/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(palette).toHaveCount(0);
  await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);

  // Open WorkspaceHub ("Your library") via Enter
  await page.keyboard.press('Control+k');
  await input.fill('Your library');
  await expect(palette.getByRole('option', { name: /Your library/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(palette).toHaveCount(0);
  await expect(page.getByTestId('workspace-hub')).toBeVisible();
  await page.getByTestId('workspace-hub').getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByTestId('workspace-hub')).toHaveCount(0);
});

test('Command Palette guardrails block Control+k during open overlays, group editor, and IME composition', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  const palette = page.getByRole('dialog', { name: 'File actions', exact: true });

  // 1. SettingsModal open
  await openSettings(page);
  const settingsDialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await expect(settingsDialog).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(palette).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(settingsDialog).toHaveCount(0);

  // 2. WorkspaceHub open
  await page.getByRole('button', { name: 'Your library', exact: true }).click();
  const hub = page.getByTestId('workspace-hub');
  await expect(hub).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(palette).toHaveCount(0);
  await hub.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(hub).toHaveCount(0);

  // 3. HelpCenterDialog open
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: 'Help & FAQ', exact: true }).click();
  const helpDialog = page.getByRole('dialog', { name: 'Help & FAQ', exact: true });
  await expect(helpDialog).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(palette).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(helpDialog).toHaveCount(0);

  // 4. Sidebar [data-group-editor] open
  await page.getByRole('button', { name: 'Create Group', exact: true }).click();
  const groupEditor = page.locator('[data-group-editor]');
  await expect(groupEditor).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(palette).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(groupEditor).toHaveCount(0);

  // 5. IME composition keydown (isComposing: true)
  await page.evaluate(() => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'k',
        ctrlKey: true,
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(palette).toHaveCount(0);

  // Sanity: normal Control+k works once guardrails are clear
  await page.keyboard.press('Control+k');
  await expect(palette).toBeVisible();
});

for (const mode of [
  { label: 'dark', colorScheme: 'dark' as const, settings: {}, rtl: false },
  { label: 'light', colorScheme: 'light' as const, settings: {}, rtl: false },
  { label: 'rtl', colorScheme: 'dark' as const, settings: { language: 'ar' }, rtl: true },
]) {
  test(`Command Palette passes axe-core audit in ${mode.label} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode.colorScheme });
    await desktopFixture(page, { settings: mode.settings });
    if (mode.colorScheme === 'light') {
      await page.addInitScript(() => localStorage.setItem('theme-preference', 'light'));
    }
    await page.goto('/');
    await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

    if (mode.colorScheme === 'light') {
      await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
    } else {
      await expect(page.locator('html')).toHaveClass(/(^| )dark( |$)/);
    }
    if (mode.rtl) {
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    }

    await page.keyboard.press('Control+k');
    const dialog = page.locator('[role="dialog"][aria-modal="true"]');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[cmdk-item]').first()).toBeVisible();
    if (mode.rtl) {
      await expect(dialog).toHaveAttribute('dir', 'rtl');
    }

    expect(await audit(page, '[role="dialog"][aria-modal="true"]')).toEqual([]);
  });
}

test('SettingsModal (ui/Dialog) preserves nested transparency Escape stack and eliminates legacy telegram-* classes across R2 tabs', async ({ page }) => {
  await desktopFixture(page, {
    encryptionReady: true,
    vaultState: 'unlocked',
    networkEnabled: true,
    settings: {
      autoUpdate: false,
      proxyEnabled: true,
      vpnEnabled: true,
      bandwidth_schedule: true,
      vaultRecoveryDrillCompleted: true,
      vaultRecoveryDrillVaultId: 'fixture-vault',
    },
  });

  // 1. Nested Escape stack & focus restoration via explicit opener
  await page.goto('/?a11y-fixture=tv-control');
  const outsideOpener = page.getByRole('button', { name: 'Open settings', exact: true });
  await outsideOpener.click();

  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: 'Encryption', exact: true }).click();
  const encOpener = dialog.getByRole('button', { name: /Protection How it works/ });
  await encOpener.click();
  const encExplanation = page.getByRole('dialog', { name: 'How file protection works', exact: true });
  await expect(encExplanation).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(encExplanation).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(encOpener).toBeFocused();

  await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
  await dialog.getByRole('button', { name: /^WebDAV/ }).click();
  const davOpener = dialog.getByRole('button', { name: 'Understand WebDAV permissions', exact: true });
  await davOpener.click();
  const davExplanation = page.getByRole('dialog', { name: 'How WebDAV access works', exact: true });
  await expect(davExplanation).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(davExplanation).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(davOpener).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(outsideOpener).toBeFocused();

  // 2. Zero legacy telegram-* classes across SettingsModal and all R2 tabs on main dashboard
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await openSettings(page);
  await expect(dialog).toBeVisible();

  const findings: Array<{ tab: string; matches: unknown[] }> = [];
  for (const tab of [
    'General',
    'Themes',
    'Privacy',
    'Encryption',
    'Folder Sync',
    'Sharing',
    'Advanced',
    'Lifetime license purchased',
    'About',
  ]) {
    await dialog.getByRole('button', { name: tab, exact: true }).click();
    await expect(dialog.locator('#settings-dialog-title + p')).toHaveText(tab);
    const matches = await findLegacyTelegramClasses(page, '[aria-labelledby="settings-dialog-title"]');
    if (matches.length > 0) findings.push({ tab, matches });
  }

  for (const [card, expectedHeader] of [
    ['WebDAV', 'WebDAV'],
    ['Proxy', 'Proxy'],
    ['VPN & network', 'VPN'],
    ['REST API', 'General'],
  ] as const) {
    await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
    await dialog.getByRole('button', { name: new RegExp(`^${card}`) }).click();
    await expect(dialog.locator('#settings-dialog-title + p')).toHaveText(expectedHeader);
    const matches = await findLegacyTelegramClasses(page, '[aria-labelledby="settings-dialog-title"]');
    if (matches.length > 0) findings.push({ tab: card, matches });
  }

  expect(findings, 'R2 SettingsModal and tabs must not contain legacy telegram-* classes').toEqual([]);
});

test('WorkspaceHub and all workspace panels eliminate legacy telegram-* classes and pass axe-core audit', async ({ page }) => {
  await desktopFixture(page, { video: true, populatedTransfers: true });
  await installWorkspaceFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Your library', exact: true }).click();
  const hub = page.getByTestId('workspace-hub');
  await expect(hub).toBeVisible();

  const nav = hub.getByRole('navigation', { name: 'Library views', exact: true });
  const tabs = [
    {
      label: 'Collections & files',
      waitReady: async () => {
        await expect(hub.getByPlaceholder('Search files...', { exact: true })).toBeVisible();
        await expect(hub.getByRole('button', { name: 'Summer Trips', exact: true })).toBeVisible();
      },
    },
    {
      label: 'Photo timeline',
      waitReady: async () => {
        await expect(hub.getByLabel('Jump to month', { exact: true })).toBeVisible();
      },
    },
    {
      label: 'Continue watching & listening',
      waitReady: async () => {
        await expect(hub.getByRole('heading', { level: 2, name: 'Continue watching & listening', exact: true })).toBeVisible();
        await expect(hub.getByText('Loading playback history…', { exact: true })).toHaveCount(0);
      },
    },
    {
      label: 'Offline packs',
      waitReady: async () => {
        await expect(hub.getByRole('heading', { level: 2, name: 'Offline trip packs', exact: true })).toBeVisible();
        await expect(hub.getByText('Weekend Trip', { exact: true })).toBeVisible();
      },
    },
    {
      label: 'Cleanup',
      waitReady: async () => {
        await expect(hub.getByRole('heading', { level: 2, name: 'Review and clean up', exact: true })).toBeVisible();
      },
    },
    {
      label: 'Activity',
      waitReady: async () => {
        await expect(hub.getByRole('heading', { level: 2, name: 'Transfer activity', exact: true })).toBeVisible();
        await expect(hub.getByText('Loading activity…', { exact: true })).toHaveCount(0);
      },
    },
    {
      label: 'Device storage',
      waitReady: async () => {
        await expect(hub.getByRole('heading', { level: 2, name: 'Device storage', exact: true })).toBeVisible();
        await expect(hub.getByText('Loading...', { exact: true })).toHaveCount(0);
      },
    },
  ] as const;

  const legacyFindings: Array<{ tab: string; matches: unknown[] }> = [];
  const axeFindings: Array<{ tab: string; violations: unknown[] }> = [];

  for (const tab of tabs) {
    await nav.getByRole('button', { name: tab.label, exact: true }).click();
    await tab.waitReady();

    const matches = await findLegacyTelegramClasses(page, '[data-testid="workspace-hub"]');
    if (matches.length > 0) legacyFindings.push({ tab: tab.label, matches });

    const violations = await audit(page, '[data-testid="workspace-hub"]');
    if (violations.length > 0) axeFindings.push({ tab: tab.label, violations });
  }

  expect(legacyFindings, 'R3 WorkspaceHub and panels must not contain legacy telegram-* classes').toEqual([]);
  expect(axeFindings, 'R3 WorkspaceHub and panels must pass axe-core audit').toEqual([]);
});

const CUSTOM_THEME_FIXTURE = {
  id: 'phase4-nord-custom',
  name: 'Phase 4 Nord',
  isDark: true,
  palette: {
    bg: '#0d1117',
    surface: '#161b22',
    primary: '#2f81f7',
    secondary: '#58a6ff',
    text: '#f0f6fc',
    subtext: '#8b949e',
    border: '#30363d',
    hover: 'rgba(240, 246, 252, 0.08)',
  },
};

async function installCustomTheme(page: Page) {
  await page.addInitScript(theme => {
    localStorage.setItem('user-themes', JSON.stringify([theme]));
    localStorage.setItem('active-custom-theme-id', theme.id);
  }, CUSTOM_THEME_FIXTURE);
}

function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  return errors;
}

test('Command Palette ignores repeat and keyCode 229 IME events and stays open underneath a stacked AlertDialog', async ({ page }) => {
  await desktopFixture(page, { settings: { viewMode: 'list' } });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__holdSaveDialog = false;
    (window as any).__resolveSaveDialog = null;
    tauri.invoke = async (command: string, args: any = {}) => {
      if (command === 'plugin:dialog|save' && (window as any).__holdSaveDialog) {
        await new Promise<void>(resolve => {
          (window as any).__resolveSaveDialog = resolve;
        });
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  const palette = page.getByRole('dialog', { name: 'File actions', exact: true });
  const searchInput = page.locator('input[data-file-search]');

  // Repeat Ctrl+K and IME keyCode 229 must not open CommandPalette or fire shortcuts
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, repeat: true, bubbles: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, keyCode: 229, bubbles: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, keyCode: 229, bubbles: true, cancelable: true }));
  });
  await expect(palette).toHaveCount(0);
  await expect(searchInput).not.toBeFocused();

  // Hold Save dialog, start a download, open CommandPalette while Save is pending, then resolve Save to stack Confirm AlertDialog above CommandPalette
  await page.evaluate(() => { (window as any).__holdSaveDialog = true; });
  await page.getByRole('button', { name: 'Actions for Holiday folder photo.jpg', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder photo.jpg', exact: true }).getByRole('menuitem', { name: 'Download', exact: true }).click();

  await page.keyboard.press('Control+k');
  await expect(palette).toBeVisible();

  // Repeat Ctrl+K while CommandPalette is open must not toggle it closed
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, repeat: true, bubbles: true, cancelable: true }));
  });
  await expect(palette).toBeVisible();

  await page.evaluate(() => { (window as any).__resolveSaveDialog?.(); });
  const confirmDialog = page.getByRole('dialog', { name: 'Confirm download', exact: true });
  await expect(confirmDialog).toBeVisible();

  // Pressing Ctrl+K while higher Confirm AlertDialog is stacked over CommandPalette must not close CommandPalette underneath
  await page.keyboard.press('Control+k');
  await expect(confirmDialog).toBeVisible();
  await expect(page.locator('[data-command-palette]')).toBeVisible();

  await confirmDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(confirmDialog).toHaveCount(0);
  await expect(palette).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(palette).toHaveCount(0);
});

test('Command Palette search-focus command focuses file search, and palette passes keyboard nav and axe-core under performance-mode and custom theme', async ({ page }) => {
  await desktopFixture(page, { settings: { performanceMode: true } });
  await installCustomTheme(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  await expect(page.locator('body')).toHaveClass(/(^| )performance-mode( |$)/);
  await expect(page.locator('html')).toHaveClass(/(^| )custom-theme( |$)/);

  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'File actions', exact: true });
  await expect(palette).toBeVisible();

  const initialSelected = await palette.locator('[cmdk-item][data-selected="true"]').first().textContent();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const afterDownSelected = await palette.locator('[cmdk-item][data-selected="true"]').first().textContent();
  expect(afterDownSelected).not.toBe(initialSelected);
  await page.keyboard.press('ArrowUp');
  const afterUpSelected = await palette.locator('[cmdk-item][data-selected="true"]').first().textContent();
  expect(afterUpSelected).not.toBe(afterDownSelected);

  expect(await audit(page, '[role="dialog"][aria-modal="true"]')).toEqual([]);

  const input = palette.getByPlaceholder('Find a category', { exact: true });
  await input.fill('Search files...');
  await expect(palette.getByRole('option', { name: /Search files\.\.\./ })).toBeVisible();
  await page.keyboard.press('Enter');

  await expect(palette).toHaveCount(0);
  await expect(page.locator('input[data-file-search]')).toBeFocused();
});

test('telegram-drive-open-settings focuses supporter section on license, resets on general, keeps focus in #root, and ignores toast clicks and tab switches', async ({ page }) => {
  await desktopFixture(page, { supporterState: 'active' });
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  // 1. Opening with tab: 'license' focuses #desktop-supporter-section inside #root
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('telegram-drive-open-settings', { detail: { tab: 'license' } }));
  });
  const dialog = page.locator('#root [aria-labelledby="settings-dialog-title"]');
  await expect(dialog).toBeVisible();
  const supporterSection = dialog.locator('#desktop-supporter-section');
  await expect(supporterSection).toBeVisible();
  await expect(supporterSection).toBeFocused();

  // 2. Switching tabs to General and back to License must not re-steal focus onto #desktop-supporter-section
  const generalNav = dialog.getByRole('button', { name: 'General', exact: true });
  await generalNav.click();
  await expect(dialog.locator('#settings-dialog-title + p')).toHaveText('General');

  const licenseNav = dialog.getByRole('button', { name: 'Lifetime license purchased', exact: true });
  await licenseNav.click();
  await expect(supporterSection).toBeVisible();
  await expect(licenseNav).toBeFocused();
  await expect(supporterSection).not.toBeFocused();

  // Clicking a Sonner toast must not dismiss SettingsModal
  await generalNav.click();
  await dialog.getByRole('switch', { name: 'Linux Rendering Fix', exact: true }).click();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'Restart the app for this change to take effect' });
  await expect(toast).toBeVisible();
  await toast.click();
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // 3. Reopening with tab: 'general' resets focusSupporter and keeps focus inside #root
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('telegram-drive-open-settings', { detail: { tab: 'general' } }));
  });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#settings-dialog-title + p')).toHaveText('General');
  await licenseNav.click();
  await expect(supporterSection).toBeVisible();
  await expect(licenseNav).toBeFocused();

  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => Boolean(document.getElementById('root')?.contains(document.activeElement)))).toBe(true);
});

test('BandwidthSettings avoids NaN on cleared time input with separated quota controls, and SettingsSyncSection discards late downloads on disable or modal close', async ({ page }) => {
  const pageErrors = trackPageErrors(page);
  await desktopFixture(page, {
    settings: {
      viewMode: 'list',
      bandwidth_schedule: true,
      bandwidthWindows: [{ days: [0, 1, 2, 3, 4], start_minute: 480, end_minute: 1080, up_kbs: 0, down_kbs: 0, pause: false }],
    },
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__resolveSyncDownload = null;
    tauri.invoke = async (command: string, args: any = {}) => {
      if (command === 'cmd_download_settings_sync') {
        (window as any).__desktopTest.calls.push({ command, args });
        await new Promise<void>(resolve => {
          (window as any).__resolveSyncDownload = resolve;
        });
        return {
          available: true,
          updated_at: 1_790_000_002,
          device_id: 'other-fixture-device',
          settings: { viewMode: 'grid', videoFilenameCaption: false },
        };
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await openSettings(page);

  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await expect(dialog).toBeVisible();

  // 1. BandwidthSettings: separated quota Input + Save button, and clearing time input never produces NaN
  await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
  await dialog.getByRole('button', { name: /^VPN/ }).click();

  const quotaInput = dialog.getByRole('spinbutton', { name: 'Weekly quota (GiB)', exact: true });
  const saveQuotaBtn = dialog.getByRole('button', { name: 'Save', exact: true });
  await expect(quotaInput).toBeVisible();
  await expect(saveQuotaBtn).toBeVisible();
  const controlsSeparated = await page.evaluate(() => {
    const modal = document.querySelector('[aria-labelledby="settings-dialog-title"]')!;
    const label = Array.from(modal.querySelectorAll('label')).find(el => el.textContent?.trim() === 'Weekly quota (GiB)');
    const input = label?.htmlFor ? document.getElementById(label.htmlFor) : null;
    const saveBtn = Array.from(modal.querySelectorAll('button')).find(el => el.textContent?.trim() === 'Save');
    return Boolean(label && input && saveBtn && !label.contains(saveBtn));
  });
  expect(controlsSeparated).toBe(true);

  const startTime = dialog.getByLabel('Start time', { exact: true });
  await expect(startTime).toHaveValue('08:00');
  await startTime.fill('');
  await expect(startTime).toHaveValue('08:00');
  const savedWindow = await page.evaluate(() => (window as any).__desktopTest.stores['settings.json'].settings.bandwidthWindows[0]);
  expect(Number.isFinite(savedWindow.start_minute)).toBe(true);
  expect(savedWindow.start_minute).toBe(480);

  // 2. SettingsSyncSection: disabling Settings Sync while cmd_download_settings_sync is pending discards late response
  await dialog.getByRole('button', { name: 'Privacy', exact: true }).click();
  const syncSwitch = dialog.getByRole('switch', { name: 'Enable encrypted settings sync', exact: true });
  await syncSwitch.click();
  await dialog.getByLabel('Sync passphrase', { exact: true }).fill('correct horse battery staple');
  await dialog.getByRole('button', { name: 'Download and apply', exact: true }).click();
  await page.getByRole('dialog', { name: 'Apply settings from Telegram?', exact: true }).getByRole('button', { name: 'Apply settings', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_download_settings_sync')).length).toBe(1);

  await syncSwitch.click();
  await expect(syncSwitch).toHaveAttribute('aria-checked', 'false');
  await page.evaluate(() => { (window as any).__resolveSyncDownload?.(); });
  await page.waitForTimeout(50);
  expect(await page.evaluate(() => (window as any).__desktopTest.stores['settings.json'].settings.viewMode)).toBe('list');
  await expect(page.getByText('Encrypted settings downloaded and applied.', { exact: true })).toHaveCount(0);

  // 3. Closing SettingsModal while cmd_download_settings_sync is pending discards late response
  await syncSwitch.click();
  await dialog.getByLabel('Sync passphrase', { exact: true }).fill('correct horse battery staple');
  await dialog.getByRole('button', { name: 'Download and apply', exact: true }).click();
  await page.getByRole('dialog', { name: 'Apply settings from Telegram?', exact: true }).getByRole('button', { name: 'Apply settings', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_download_settings_sync')).length).toBe(2);

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => { (window as any).__resolveSyncDownload?.(); });
  await page.waitForTimeout(50);
  expect(await page.evaluate(() => (window as any).__desktopTest.stores['settings.json'].settings.viewMode)).toBe('list');
  await expect(page.getByText('Encrypted settings downloaded and applied.', { exact: true })).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('EncryptionSettingsSection handles lockVault failure and RecoveryDrillPanel clipboard feedback without unhandled rejections', async ({ page }) => {
  const pageErrors = trackPageErrors(page);
  await desktopFixture(page, {
    encryptionReady: true,
    vaultState: 'unlocked',
    settings: { vaultRecoveryDrillCompleted: false },
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__failClipboard = false;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          if ((window as any).__failClipboard) throw new Error('Clipboard denied');
        },
      },
    });
    tauri.invoke = async (command: string, args: any = {}) => {
      if (command === 'cmd_lock_vault') {
        throw new Error('Fixture lock failure');
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await openSettings(page);

  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await dialog.getByRole('button', { name: 'Encryption', exact: true }).click();

  await dialog.getByLabel('Recovery bundle passphrase', { exact: true }).fill('recovery-pass-123');
  await dialog.getByRole('button', { name: 'Create recovery bundle', exact: true }).click();
  await expect(dialog.getByLabel('Generated recovery bundle', { exact: true })).toHaveValue('controlled-recovery-bundle');

  const copyBtn = dialog.getByRole('button', { name: 'Copy Bundle to Clipboard', exact: true });
  await copyBtn.click();
  await expect(page.getByText('Bundle copied to clipboard', { exact: true })).toBeVisible();

  await page.evaluate(() => { (window as any).__failClipboard = true; });
  await copyBtn.click();
  await expect(page.getByText('Failed to copy', { exact: true })).toBeVisible();

  const lockBtn = dialog.getByRole('button', { name: 'Lock Vault Now', exact: true });
  await lockBtn.click();
  await expect(page.getByText('The operation could not be completed. Try again or review the related settings.', { exact: true })).toBeVisible();
  await expect(lockBtn).toBeEnabled();
  expect(pageErrors).toEqual([]);
});

test('UploadProtectionDialog (vaultOnly) opens encryption transparency dialog and closes cleanly on Escape', async ({ page }) => {
  await desktopFixture(page, {
    encryptionReady: true,
    vaultState: 'locked',
    settings: { uploadProtectionPreference: 'encrypted' },
  });
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  const uploadDialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Unlock Vault', exact: true }) });
  await expect(uploadDialog).toBeVisible();
  await expect(uploadDialog.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled();

  await uploadDialog.getByRole('button', { name: /Protection How it works/ }).click();
  const transparencyDialog = page.getByRole('dialog', { name: 'How file protection works', exact: true });
  await expect(transparencyDialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(transparencyDialog).toHaveCount(0);
  await expect(uploadDialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(uploadDialog).toHaveCount(0);
});

test('SupporterSettingsSection disables Refresh verification while busy and preserves $5 lifetime and recovery invariants', async ({ page }) => {
  await desktopFixture(page, { supporterState: 'active' });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__holdSupporterRefresh = false;
    (window as any).__resolveSupporterRefresh = null;
    (window as any).__refreshSupporterCalls = 0;
    tauri.invoke = async (command: string, args: any = {}) => {
      const overrideState = localStorage.getItem('test-supporter-state');
      if (overrideState) {
        (window as any).__desktopTest.supporterState = overrideState;
        (window as any).__desktopTest.supporterRefreshFails = false;
      }
      if (command === 'cmd_refresh_supporter' && (window as any).__holdSupporterRefresh) {
        (window as any).__refreshSupporterCalls += 1;
        await new Promise<void>(resolve => {
          (window as any).__resolveSupporterRefresh = resolve;
        });
      }
      return origInvoke(command, args);
    };
  });

  // 1. Active supporter: Refresh verification disables while busy and ignores duplicate clicks
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await openSettings(page);

  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await dialog.getByRole('button', { name: 'Lifetime license purchased', exact: true }).click();
  await dialog.getByText('License details and recovery', { exact: true }).click();

  await page.evaluate(() => { (window as any).__holdSupporterRefresh = true; });
  const refreshBtn = dialog.getByRole('button', { name: 'Refresh verification', exact: true });
  await refreshBtn.click();
  await expect(refreshBtn).toBeDisabled();
  expect(await page.evaluate(() => (window as any).__refreshSupporterCalls)).toBe(1);

  await page.evaluate(() => {
    (window as any).__holdSupporterRefresh = false;
    (window as any).__resolveSupporterRefresh?.();
  });
  await expect(page.getByText('Supporter verification refreshed.', { exact: true })).toBeVisible();
  await expect(refreshBtn).toBeEnabled();

  // 2. Inactive state: $5 lifetime price copy and terms-gated recovery restoration
  await page.evaluate(() => localStorage.setItem('test-supporter-state', 'inactive'));
  await page.reload();
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await openSettings(page);
  await dialog.getByRole('button', { name: 'Lifetime License', exact: true }).click();
  await expect(dialog.getByText('$5', { exact: false }).first()).toBeVisible();
  await expect(dialog.getByText('One payment. No subscription. No sponsor ads.', { exact: true })).toBeVisible();
  await dialog.getByText('Already supported? Restore with a recovery code', { exact: true }).click();
  await dialog.getByLabel('Recovery code', { exact: true }).fill('TEST-CODE-1234-5678');
  const restoreBtn = dialog.getByRole('button', { name: 'Restore purchase', exact: true });
  await expect(restoreBtn).toBeDisabled();
  await dialog.locator('#desktop-supporter-section input[type="checkbox"]').check();
  await expect(restoreBtn).toBeEnabled();
  await restoreBtn.click();
  await expect(page.getByText('Supporter purchase restored on this device.', { exact: true })).toBeVisible();

  // 3. Returning expired purchaser: refresh/restore shown without re-prompting purchase
  await page.evaluate(() => localStorage.setItem('test-supporter-state', 'expired'));
  await page.reload();
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await openSettings(page);
  await dialog.getByRole('button', { name: 'Lifetime License', exact: true }).click();
  await expect(dialog.getByText('Activation needs to be refreshed', { exact: true })).toBeVisible();
  await expect(dialog.getByText('You already have purchase history on this device. Refresh or restore below; do not pay again.', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Refresh verification', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Get lifetime ad-free/ })).toHaveCount(0);
});

test('SettingsModal Tab trap and outside-press dismissal remain active immediately after closing a nested dialog', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await desktopFixture(page, { encryptionReady: true, vaultState: 'unlocked', networkEnabled: true });
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  await openSettings(page);
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await dialog.getByRole('button', { name: 'Encryption', exact: true }).click();

  // Close EncryptionTransparencyDialog and immediately verify Tab wraps within SettingsModal
  await dialog.getByRole('button', { name: /Protection How it works/ }).click();
  const encExplanation = page.getByRole('dialog', { name: 'How file protection works', exact: true });
  await expect(encExplanation).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(encExplanation).toHaveCount(0);

  const focusedLast = await page.evaluate(() => {
    const modal = document.querySelector('[aria-labelledby="settings-dialog-title"]');
    if (!modal) return false;
    const focusables = Array.from(modal.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter(el => el.offsetParent !== null);
    const last = focusables[focusables.length - 1];
    last?.focus();
    return document.activeElement === last;
  });
  expect(focusedLast).toBe(true);
  await page.keyboard.press('Tab');
  const wrappedToFirst = await page.evaluate(() => {
    const modal = document.querySelector('[aria-labelledby="settings-dialog-title"]');
    if (!modal) return false;
    const focusables = Array.from(modal.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter(el => el.offsetParent !== null);
    return document.activeElement === focusables[0];
  });
  expect(wrappedToFirst).toBe(true);

  // Reopen nested dialog, close it, and immediately verify outside-press dismisses SettingsModal
  await dialog.getByRole('button', { name: /Protection How it works/ }).click();
  await expect(encExplanation).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(encExplanation).toHaveCount(0);
  await page.mouse.click(10, 10);
  await expect(dialog).toHaveCount(0);
});

test('MediaTimeline supports RTL ArrowLeft/ArrowRight navigation, logical end-2 video badge, and context menu focus restoration rules', async ({ page }) => {
  await desktopFixture(page, { video: true });
  await installWorkspaceFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Your library', exact: true }).click();
  const hub = page.getByTestId('workspace-hub');
  await hub.getByRole('navigation', { name: 'Library views', exact: true }).getByRole('button', { name: 'Photo timeline', exact: true }).click();
  await expect(hub.getByLabel('Jump to month', { exact: true })).toBeVisible();

  const videoOpen = hub.locator('[data-workspace-open="9:42"]');
  const photoOpen = hub.locator('[data-workspace-open="9:43"]');
  await expect(videoOpen).toBeVisible();
  await expect(photoOpen).toBeVisible();

  // LTR end-2 places video Play badge near the right edge
  const ltrNearRight = await videoOpen.evaluate(btn => {
    const badge = btn.querySelector('svg.lucide-play')!.getBoundingClientRect();
    const rect = btn.getBoundingClientRect();
    return rect.right - badge.right < badge.left - rect.left;
  });
  expect(ltrNearRight).toBe(true);

  // Switch to RTL: logical end-2 moves badge near the left edge, and ArrowLeft moves forward / ArrowRight backward
  await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
  const rtlNearLeft = await videoOpen.evaluate(btn => {
    const badge = btn.querySelector('svg.lucide-play')!.getBoundingClientRect();
    const rect = btn.getBoundingClientRect();
    return badge.left - rect.left < rect.right - badge.right;
  });
  expect(rtlNearLeft).toBe(true);

  await videoOpen.focus();
  await expect(videoOpen).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(photoOpen).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(videoOpen).toBeFocused();

  await page.evaluate(() => { document.documentElement.dir = 'ltr'; });

  // Context menu: Escape restores focus to trigger, pointer-outside click does not
  const trigger = hub.locator('article[data-file-key="9:42"] button[aria-haspopup="menu"]');
  const menu = hub.getByRole('menu', { name: 'Actions for Holiday folder video.mp4', exact: true });

  await trigger.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(menu).toBeVisible();
  await hub.getByRole('heading', { level: 1, name: 'Your library', exact: true }).click({ force: true });
  await expect(menu).toHaveCount(0);
  await expect(trigger).not.toBeFocused();
  await expect(hub).toBeVisible();
});

test('WorkspaceHub Escape stack closes nested confirmations and context menus without closing WorkspaceHub, yields to TransferCenter, and closes at top level', async ({ page }) => {
  await desktopFixture(page, { video: true, populatedTransfers: true });
  await installWorkspaceFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Your library', exact: true }).click();
  const hub = page.getByTestId('workspace-hub');
  const nav = hub.getByRole('navigation', { name: 'Library views', exact: true });
  await expect(hub).toBeVisible();

  // 1. OfflinePacksPanel inline remove confirmation (role="alertdialog", focus restored to Remove button)
  await nav.getByRole('button', { name: 'Offline packs', exact: true }).click();
  const removePackBtn = hub.getByRole('button', { name: 'Remove device pack', exact: true });
  await expect(removePackBtn).toBeVisible();
  await removePackBtn.click();
  const packConfirm = hub.getByRole('alertdialog', { name: 'Remove this device pack?', exact: true });
  await expect(packConfirm).toBeVisible();
  await expect(packConfirm).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(packConfirm).toHaveCount(0);
  await expect(removePackBtn).toBeFocused();
  await expect(hub).toBeVisible();

  // 2. StoragePanel inline confirmation (role="alertdialog", focus restored to Clear button)
  await nav.getByRole('button', { name: 'Device storage', exact: true }).click();
  const clearBtn = hub.getByRole('button', { name: 'Clear 4 KB', exact: true });
  await expect(clearBtn).toBeVisible();
  await clearBtn.click();
  const storageConfirm = hub.getByRole('alertdialog', { name: 'Clear Image and PDF previews?', exact: true });
  await expect(storageConfirm).toBeVisible();
  await expect(storageConfirm).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(storageConfirm).toHaveCount(0);
  await expect(clearBtn).toBeFocused();
  await expect(hub).toBeVisible();

  // 3. MediaTimeline context menu
  await nav.getByRole('button', { name: 'Photo timeline', exact: true }).click();
  await expect(hub.getByLabel('Jump to month', { exact: true })).toBeVisible();
  await hub.locator('article[data-file-key="9:42"] button[aria-haspopup="menu"]').click();
  const menu = hub.getByRole('menu', { name: 'Actions for Holiday folder video.mp4', exact: true });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(hub).toBeVisible();

  // 4. TransferCenter focus yields Escape without closing WorkspaceHub
  const transferBtn = page.getByTestId('transfer-center').getByRole('button').first();
  await transferBtn.focus();
  await expect(transferBtn).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(hub).toBeVisible();

  // 5. Top-level Escape closes WorkspaceHub
  await nav.getByRole('button', { name: 'Collections & files', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(hub).toHaveCount(0);
});

test('WorkspaceHub & CollectionsPanel trim tags, ignore stale mutations across owner switches, survive missing activeCollection, avoid nested <main>, and pass axe-core in light, dark, and custom themes', async ({ page }) => {
  const pageErrors = trackPageErrors(page);
  await desktopFixture(page, { video: true });
  await installWorkspaceFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Your library', exact: true }).click();
  const hub = page.getByTestId('workspace-hub');
  await expect(hub).toBeVisible();

  // Zero nested <main> elements
  expect(await page.evaluate(() => document.querySelectorAll('main main, [data-testid="workspace-hub"] main').length)).toBe(0);

  // Dark theme axe-core audit
  expect(await audit(page, '[data-testid="workspace-hub"]')).toEqual([]);

  // Adding and removing a trimmed tag clears the input
  await hub.getByRole('button', { name: 'Select Holiday folder video.mp4', exact: true }).click();
  const tagInput = hub.getByLabel('Tag name', { exact: true });
  await tagInput.fill('  roadtrip  ');
  await hub.getByRole('button', { name: 'Add tag', exact: true }).click();
  await expect(tagInput).toHaveValue('');
  await expect(hub.locator('article[data-file-key="9:42"]').getByText('roadtrip', { exact: true })).toBeVisible();

  await tagInput.fill('  roadtrip  ');
  await hub.getByRole('button', { name: 'Remove tag', exact: true }).click();
  await expect(tagInput).toHaveValue('');
  await expect(hub.locator('article[data-file-key="9:42"]').getByText('roadtrip', { exact: true })).toHaveCount(0);

  // Select Summer Trips, start a pending mutation, switch owner so activeCollection disappears, then reject stale mutation
  await hub.getByRole('button', { name: 'Summer Trips', exact: true }).click();
  await expect(hub.getByRole('heading', { level: 2, name: 'Summer Trips', exact: true })).toBeVisible();

  await page.evaluate(() => { (window as any).__workspaceFixture.holdMutate = true; });
  await hub.getByRole('button', { name: 'Edit Summer Trips', exact: true }).click();
  await hub.getByLabel('Name', { exact: true }).fill('Stale Collection Name');
  await hub.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__workspaceFixture.mutateCalls.length)).toBe(3);

  await page.evaluate(() => {
    (window as any).__desktopTest.owner = '202';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(hub.getByRole('button', { name: 'Summer Trips', exact: true })).toHaveCount(0);

  await page.evaluate(() => {
    (window as any).__workspaceFixture.holdMutate = false;
    (window as any).__workspaceFixture.rejectMutate?.(new Error('ACCOUNT_CHANGED'));
  });
  await page.waitForTimeout(50);
  await expect(hub.locator('[role="alert"]')).toHaveCount(0);
  await expect(hub).toBeVisible();
  expect(pageErrors).toEqual([]);

  // Switch back to owner 101 and audit WorkspaceHub in light and custom themes
  await page.evaluate(() => {
    localStorage.setItem('theme-preference', 'light');
    localStorage.removeItem('active-custom-theme-id');
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
  await page.getByRole('button', { name: 'Your library', exact: true }).click();
  await expect(hub).toBeVisible();
  expect(await audit(page, '[data-testid="workspace-hub"]')).toEqual([]);

  await page.evaluate(theme => {
    localStorage.setItem('user-themes', JSON.stringify([theme]));
    localStorage.setItem('active-custom-theme-id', theme.id);
  }, CUSTOM_THEME_FIXTURE);
  await page.reload();
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('html')).toHaveClass(/(^| )custom-theme( |$)/);
  await page.getByRole('button', { name: 'Your library', exact: true }).click();
  await expect(hub).toBeVisible();
  expect(await audit(page, '[data-testid="workspace-hub"]')).toEqual([]);
});
