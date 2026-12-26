import { expect, test } from '@playwright/test';
import { desktopFixture, nativeCalls } from './desktop-413-fixture';

test('Extract All shares a download, continues after a damaged entry, and releases late output on close', async ({ page }) => {
  await desktopFixture(page, { files: [{ name: 'Research.zip', file_ext: 'zip', mime_type: 'application/zip', type: 'archive' }] });
  await page.goto('/');
  await page.getByText('Research.zip', { exact: true }).dblclick();
  const viewer = page.getByRole('dialog', { name: 'Archive contents: Research.zip' });
  const extract = viewer.getByRole('button', { name: /Extract All \(3\)/i });
  await page.evaluate(() => { (window as any).__desktopTest.archiveFailIndex = 1; });
  await extract.click();
  await expect.poll(async () => (await nativeCalls(page, 'initiate_upload')).length).toBe(2);
  await expect(extract).toBeVisible();
  const sourceReads = [...await nativeCalls(page, 'cmd_extract_archive_entry'), ...await nativeCalls(page, 'cmd_open_archive_batch')];
  expect(sourceReads).toHaveLength(1);
  expect(sourceReads[0].args).toMatchObject({ messageId: 42, folderId: 9 });
  const entries = await nativeCalls(page, 'cmd_extract_archive_batch_entry');
  const batchId = entries[0].args.batchId;
  expect(entries.map(({ args }) => [args.batchId, args.entryIndex])).toEqual([[batchId, 0], [batchId, 1], [batchId, 2]]);
  const uploads = await nativeCalls(page, 'initiate_upload');
  expect(uploads.map(({ args }) => [args.path.split('/').pop(), args.folderId])).toEqual([['one.txt', 9], ['three.txt', 9]]);
  expect((await nativeCalls(page, 'cmd_delete_temp_zip')).map(({ args }) => args.path)).toEqual(uploads.map(({ args }) => args.path));
  expect((await nativeCalls(page, 'cmd_close_archive_batch')).map(({ args }) => args.batchId)).toEqual([batchId]);

  await page.evaluate(() => { (window as any).__desktopTest.archiveHoldIndex = 0; });
  await extract.click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_extract_archive_batch_entry')).length).toBe(4);
  // Reload a real browser document while the old IPC request is suspended.
  // The companion native process journey exercises late source publication
  // through the same resource cleanup used by the native page-start hook.
  await page.reload();
  await page.getByText('Research.zip', { exact: true }).dblclick();
  await page.evaluate(() => { (window as any).__desktopTest.archiveHoldIndex = 0; });
  await extract.click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_extract_archive_batch_entry')).length).toBe(1);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await page.evaluate(() => { (window as any).__desktopTest.releaseArchive(); });
  await expect.poll(async () => (await nativeCalls(page, 'cmd_close_archive_batch')).length).toBe(1);
  expect(await nativeCalls(page, 'cmd_delete_temp_zip')).toHaveLength(1);
  expect(await nativeCalls(page, 'initiate_upload')).toHaveLength(0);
});

test('ArchiveViewerModal folder dropdowns Escape/focus/anchoring, single-entry extract & sanitized error, parentDisabled, and LTR/RTL arrow navigation', async ({ page }) => {
  await desktopFixture(page, {
    files: [
      { id: 42, name: 'One.zip', file_ext: 'zip', mime_type: 'application/zip', type: 'archive' },
      { id: 43, name: 'Two.zip', file_ext: 'zip', mime_type: 'application/zip', type: 'archive' },
    ],
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__failSingleExtract = false;
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_enriched_folders' || command === 'cmd_scan_folders') {
        return [
          { id: 9, name: 'Photos', file_count: 2 },
          { id: 10, name: 'Archive', file_count: 0 },
        ];
      }
      if (command === 'cmd_extract_archive_entry' && (window as any).__failSingleExtract) {
        throw new Error('ENOENT: /home/user/private/secret.zip');
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await page.getByText('One.zip', { exact: true }).dblclick();
  const viewer = page.getByRole('dialog', { name: 'Archive contents: One.zip', exact: true });
  await expect(viewer).toBeVisible();
  await expect(viewer.getByText('one.txt', { exact: true })).toBeVisible();

  // E-01: Extract All folder dropdown closes on Escape, restores focus to trigger, and keeps modal open
  const bulkTargetBtn = viewer.locator('button[aria-haspopup="menu"][title^="Bulk target:"]');
  await bulkTargetBtn.click();
  await expect(bulkTargetBtn).toHaveAttribute('aria-expanded', 'true');
  await expect(viewer.locator('[data-archive-folder-menu]')).toBeVisible();

  // E-02: ArrowRight while folder dropdown is open must NOT switch to Two.zip
  await page.keyboard.press('ArrowRight');
  await expect(viewer).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Archive contents: Two.zip', exact: true })).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(viewer.locator('[data-archive-folder-menu]')).toHaveCount(0);
  await expect(bulkTargetBtn).toHaveAttribute('aria-expanded', 'false');
  await expect(bulkTargetBtn).toBeFocused();
  await expect(viewer).toBeVisible();

  // E-01 & E-03: Row folder dropdown anchors inside modal, closes on Escape with focus restore, and supports target selection + single-entry Extract
  const firstRow = viewer.locator('[data-archive-entry], .group', { hasText: 'one.txt' }).first();
  await firstRow.hover();
  const rowTargetBtn = firstRow.locator('button[aria-haspopup="menu"][title^="Target:"]');
  const rowExtractBtn = firstRow.getByRole('button', { name: 'Extract', exact: true });
  await rowTargetBtn.click();
  const rowMenu = viewer.locator('[data-archive-folder-menu]');
  await expect(rowMenu).toBeVisible();

  const viewerBox = (await viewer.boundingBox())!;
  const menuBox = (await rowMenu.boundingBox())!;
  expect(menuBox.x).toBeGreaterThanOrEqual(viewerBox.x);
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewerBox.x + viewerBox.width);

  await page.keyboard.press('Escape');
  await expect(rowMenu).toHaveCount(0);
  await expect(rowTargetBtn).toBeFocused();
  await expect(viewer).toBeVisible();

  await rowTargetBtn.click();
  await rowMenu.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(rowTargetBtn).toHaveAttribute('title', 'Target: Archive');
  await rowExtractBtn.click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_extract_archive_entry')).length).toBe(1);
  await expect.poll(async () => (await nativeCalls(page, 'initiate_upload')).length).toBe(1);
  expect((await nativeCalls(page, 'initiate_upload'))[0].args.folderId).toBe(10);

  // E-04: Single-entry extract failure must sanitize raw paths via userFacingError
  await page.evaluate(() => { (window as any).__failSingleExtract = true; });
  await rowExtractBtn.click();
  await expect(page.getByText('The operation could not be completed. Try again or review the related settings.', { exact: true })).toBeVisible();
  await expect(page.getByText('/home/user/private/secret.zip')).toHaveCount(0);
  await page.evaluate(() => { (window as any).__failSingleExtract = false; });

  // E-03: While Extract All is busy, row Extract and folder target buttons are disabled
  await page.evaluate(() => { (window as any).__desktopTest.archiveHoldIndex = 0; });
  await viewer.getByRole('button', { name: /Extract All \(3\)/i }).click();
  await expect(rowExtractBtn).toBeDisabled();
  await expect(rowTargetBtn).toBeDisabled();
  await viewer.getByRole('button', { name: /Cancel/i }).click();
  await page.evaluate(() => {
    (window as any).__desktopTest.archiveHoldIndex = -1;
    (window as any).__desktopTest.releaseArchive();
  });
  await expect(viewer.getByRole('button', { name: /Extract All \(3\)/i })).toBeVisible();

  // E-02: Alt+ArrowRight is ignored; plain ArrowRight/ArrowLeft navigate in LTR; RTL mirrors navigation & chevrons
  await page.keyboard.press('Alt+ArrowRight');
  await expect(page.getByRole('dialog', { name: 'Archive contents: One.zip', exact: true })).toBeVisible();

  await page.keyboard.press('ArrowRight');
  const viewerTwo = page.getByRole('dialog', { name: 'Archive contents: Two.zip', exact: true });
  await expect(viewerTwo).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(viewer).toBeVisible();

  await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
  await page.keyboard.press('ArrowLeft');
  await expect(viewerTwo).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous file', exact: true }).locator('svg')).toHaveClass(/rtl:rotate-180/);
  await page.keyboard.press('ArrowRight');
  await expect(viewer).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
});
