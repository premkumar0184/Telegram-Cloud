import { expect, test } from '@playwright/test';
import { desktopFixture, nativeCalls, openSettings } from './desktop-fixture';

// The native planner and scanner are covered by the native journeys. This
// journey covers the controls: what they send, and that they show what is
// stored.
test('Folder Sync settings offer fast scanning and adopting files that are already in both places', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await openSettings(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Folder Sync', exact: true }).click();

  // The scanner is one setting for every mapping, off until chosen.
  const fastScan = page.getByRole('checkbox', { name: 'Skip unchanged files when scanning' });
  await expect(fastScan).not.toBeChecked();
  await expect(page.getByText('Every file is still verified every 6 hours.', { exact: false })).toBeVisible();
  // The control shows the stored value, so it changes once the setting is saved.
  await fastScan.click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_set_sync_scanner')).map(call => call.args)).toEqual([{ scanner: 'incremental', ownerId: '101' }]);
  await expect(fastScan).toBeChecked();
  await fastScan.click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_set_sync_scanner')).at(-1)?.args.scanner).toBe('full');
  await expect(fastScan).not.toBeChecked();

  // Adoption is chosen per mapping, is part of what is previewed, and is
  // saved with the mapping.
  await page.getByRole('button', { name: 'Select a local folder' }).click();
  await page.getByLabel('Select Telegram channel').selectOption({ label: 'Photos' });
  const adopt = page.getByRole('checkbox', { name: 'Treat same-size files already in both places as synced' });
  await expect(adopt).not.toBeChecked();
  await page.getByRole('button', { name: 'Preview changes' }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_preview_sync_pair')).length).toBe(1);
  expect((await nativeCalls(page, 'cmd_preview_sync_pair'))[0].args.request.preferences.adoptMatchingFiles).toBe(false);
  const save = page.getByRole('button', { name: 'Save paused mapping' });
  await expect(save).toBeEnabled();

  // Changing the choice invalidates the reviewed plan.
  await adopt.check();
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Preview changes' }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_preview_sync_pair')).length).toBe(2);
  expect((await nativeCalls(page, 'cmd_preview_sync_pair'))[1].args.request.preferences).toMatchObject({ adoptMatchingFiles: true, pauseOnConflicts: true, propagateDeletions: false });
  await save.click();
  await expect(page.getByText('Folder mapping saved')).toBeVisible();
  const saved = (await nativeCalls(page, 'cmd_add_sync_pair'))[0].args;
  expect(saved).toMatchObject({ localPath: '/synthetic/Library', channelId: 9, previewToken: 'fixture-review-token', isActive: false });
  expect(saved.preferences.adoptMatchingFiles).toBe(true);

  // Editing the saved mapping shows the stored choice.
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(adopt).toBeChecked();
});

test('SyncPlanPreview supports pagination, category filter chips, empty-filter state, and resets on new preview', async ({ page }) => {
  await desktopFixture(page, {
    syncPairs: [{
      id: 1, localPath: '/synthetic/Library', channelId: 9, folderKey: '9', label: 'Photos',
      syncDirection: 'bidirectional', isActive: true, createdAt: 1_790_000_000, accountOwner: '101',
      preferences: { ignorePatterns: [], propagateDeletions: false, pauseOnConflicts: true, adoptMatchingFiles: false },
    }],
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_preview_sync_pair') {
        return {
          request: args.request,
          generatedAt: 1_790_000_000,
          reviewToken: 'fixture-review-token',
          accountOwner: args.ownerId,
          localFiles: 44,
          remoteFiles: 44,
          counts: { uploads: 1, downloads: 1, deleteLocal: 1, deleteRemote: 0, conflicts: 1, skipped: 40 },
          operations: [
            { action: 'conflict', relativePath: 'conflict-note.txt', detail: 'Modified in both' },
            { action: 'delete_local', relativePath: 'removed-remote.txt', detail: 'Deleted on Telegram' },
            { action: 'upload', relativePath: 'new-local.txt', detail: 'Will upload' },
            { action: 'download', relativePath: 'new-remote.txt', detail: 'Will download' },
            ...Array.from({ length: 40 }, (_, index) => ({
              action: 'skip',
              relativePath: `unchanged-${index + 1}.txt`,
              detail: 'Already matches Telegram copy',
            })),
          ],
          pauseReasons: [],
          warnings: [],
        };
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await openSettings(page);
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await dialog.getByRole('button', { name: 'Folder Sync', exact: true }).click();
  await dialog.getByRole('button', { name: 'Review and edit', exact: true }).click();
  await dialog.getByRole('button', { name: 'Preview changes', exact: true }).click();

  const previewSection = dialog.locator('section[aria-labelledby="sync-preview-title"]');
  await expect(previewSection.getByText('Page 1 of 2', { exact: true })).toBeVisible();
  await expect(previewSection.getByText('conflict-note.txt', { exact: true })).toBeVisible();
  await expect(previewSection.getByText('unchanged-40.txt', { exact: true })).toHaveCount(0);

  const nextBtn = previewSection.getByRole('button', { name: 'Next page', exact: true });
  const prevBtn = previewSection.getByRole('button', { name: 'Previous page', exact: true });
  await expect(prevBtn).toBeDisabled();
  await nextBtn.click();
  await expect(previewSection.getByText('Page 2 of 2', { exact: true })).toBeVisible();
  await expect(previewSection.getByText('unchanged-40.txt', { exact: true })).toBeVisible();
  await expect(nextBtn).toBeDisabled();
  await expect(prevBtn).toBeEnabled();

  const conflictsChip = previewSection.getByRole('button', { name: 'Conflicts (1)', exact: true });
  await conflictsChip.click();
  await expect(conflictsChip).toHaveAttribute('aria-pressed', 'true');
  await expect(previewSection.getByText('conflict-note.txt', { exact: true })).toBeVisible();
  await expect(previewSection.getByText('unchanged-40.txt', { exact: true })).toHaveCount(0);
  await expect(previewSection.getByText(/Page \d+ of \d+/)).toHaveCount(0);

  const emptyChip = previewSection.getByRole('button', { name: 'Telegram deletions (0)', exact: true });
  await emptyChip.click();
  await expect(emptyChip).toHaveAttribute('aria-pressed', 'true');
  await expect(previewSection.getByText('No files match this view.', { exact: true })).toBeVisible();

  await dialog.getByRole('button', { name: 'Preview changes', exact: true }).click();
  await expect(previewSection.getByRole('button', { name: 'All changes (44)', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(previewSection.getByText('Page 1 of 2', { exact: true })).toBeVisible();
});
