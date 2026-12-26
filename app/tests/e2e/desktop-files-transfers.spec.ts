import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { desktopFixture, nativeCalls, openSettings } from './desktop-413-fixture';

// All journeys use the shipped App/provider tree. Only native/Tauri transport
// and Telegram responses are controlled; these are not real-transfer tests.
const transfer = (id: string, direction: 'upload' | 'download', status: string, extra: Record<string, unknown> = {}) => ({
  id, direction, kind: direction === 'upload' ? 'local_upload' : 'download', status,
  folderId: 9, messageId: 70, path: `/fixtures/${id}.zip`, filename: `${id}.zip`,
  progress: 0, transferredBytes: 0, totalBytes: 0, speedBytesPerSec: 0,
  queuePosition: 0, createdAt: 1, updatedAt: 1, ...extra,
});

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
}

test('desktop transfer sorting changes display order while preserving live transfers and file actions', async ({ page }) => {
  const picked = ['01', '02', '03', '04', '05'].map(n => `Batch ${n}.txt`);
  const dropped = ['08', '06', '10', '09', '07'].map(n => `Batch ${n}.txt`);
  await desktopFixture(page, { nativeDrag: true, pickedUploadPaths: picked.map(name => `/fixtures/${name}`),
    settings: { uploadProtectionPreference: 'standard' }, transfers: [
    transfer('upload-new', 'upload', 'uploading', { createdAt: 3000, updatedAt: 3000, progress: 25 }),
    transfer('upload-tie-b', 'upload', 'paused', { createdAt: 2000, queuePosition: 1 }),
    transfer('upload-old', 'upload', 'failed', { createdAt: 1000, updatedAt: 9000 }),
    transfer('upload-tie-a', 'upload', 'completed', { createdAt: 2000, queuePosition: 2 }),
    transfer('legacy-tie-z', 'upload', 'paused', { createdAt: 2000, queuePosition: undefined }),
    transfer('legacy-tie-a', 'upload', 'paused', { createdAt: 2000, queuePosition: undefined }),
    transfer('upload-legacy', 'upload', 'paused', { createdAt: undefined }),
    transfer('upload-invalid', 'upload', 'paused', { createdAt: -1 }),
    transfer('download-new', 'download', 'downloading', { createdAt: 4000 }),
    transfer('download-old', 'download', 'paused', { createdAt: 500 }),
  ] });
  await ready(page);
  const center = page.getByTestId('transfer-center');
  const sort = center.getByRole('combobox', { name: 'Sort transfers', exact: true });
  const uploads = center.getByRole('region', { name: 'Uploads', exact: true });
  const downloads = center.getByRole('region', { name: 'Downloads', exact: true });
  const uploadIds = () => uploads.locator('[data-testid^="transfer-row-"]').evaluateAll(rows => rows.map(row => row.getAttribute('data-testid')?.replace('transfer-row-', '')));
  const downloadIds = () => downloads.locator('[data-testid^="transfer-row-"]').evaluateAll(rows => rows.map(row => row.getAttribute('data-testid')?.replace('transfer-row-', '')));
  await expect(sort.locator('option:checked')).toHaveText('Oldest to newest');
  await expect.poll(uploadIds).toEqual(['upload-old', 'upload-tie-b', 'upload-tie-a', 'legacy-tie-a', 'legacy-tie-z', 'upload-new', 'upload-invalid', 'upload-legacy']);
  await expect.poll(downloadIds).toEqual(['download-old', 'download-new']);
  const queueBefore = await page.evaluate(() => (window as any).__desktopTest.transfers);
  const transferCallsBefore = await page.evaluate(() => (window as any).__desktopTest.calls.filter((call: any) => call.command.startsWith('cmd_transfer_')));
  await center.getByRole('button', { name: 'Close Transfers', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(sort).toBeFocused();
  // Native select type-ahead exercises keyboard selection without opening an OS popup.
  await page.keyboard.press('n');
  await expect(sort.locator('option:checked')).toHaveText('Newest to oldest');
  await expect.poll(uploadIds).toEqual(['upload-new', 'upload-tie-a', 'upload-tie-b', 'legacy-tie-a', 'legacy-tie-z', 'upload-old', 'upload-invalid', 'upload-legacy']);
  await expect.poll(downloadIds).toEqual(['download-new', 'download-old']);
  expect(await page.evaluate(() => (window as any).__desktopTest.transfers)).toEqual(queueBefore);
  expect(await page.evaluate(() => (window as any).__desktopTest.calls.filter((call: any) => call.command.startsWith('cmd_transfer_')))).toEqual(transferCallsBefore);

  await page.evaluate(() => (window as any).__desktopTest.upsertTransfer('upload-new', { progress: 70 }));
  await expect(page.getByTestId('transfer-row-upload-new').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '70');
  await page.getByTestId('transfer-row-upload-old').getByRole('button', { name: /Retry this file/ }).click();
  await expect(page.getByTestId('transfer-row-upload-old')).toContainText('Queued');
  expect((await nativeCalls(page, 'cmd_transfer_retry')).at(-1)?.args).toEqual({ id: 'upload-old', ownerId: '101' });
  await expect.poll(uploadIds).toEqual(['upload-new', 'upload-tie-a', 'upload-tie-b', 'legacy-tie-a', 'legacy-tie-z', 'upload-old', 'upload-invalid', 'upload-legacy']);
  await page.getByTestId('transfer-row-download-new').getByRole('button', { name: /^Cancel/ }).click();
  await expect(page.getByTestId('transfer-row-download-new')).toContainText('Cancelled');
  expect((await nativeCalls(page, 'cmd_transfer_cancel')).at(-1)?.args).toEqual({ id: 'download-new', ownerId: '101' });
  await page.evaluate(() => {
    const state = (window as any).__desktopTest;
    const job = { ...state.transfers.find((item: any) => item.id === 'upload-new'), id: 'upload-incoming', path: '/fixtures/upload-incoming.zip', filename: 'upload-incoming.zip', createdAt: 5000, updatedAt: 5000, revision: 1, status: 'paused' };
    state.transfers.push(job);
    state.emit('transfer-upserted', job);
  });
  await expect.poll(uploadIds).toEqual(['upload-incoming', 'upload-new', 'upload-tie-a', 'upload-tie-b', 'legacy-tie-a', 'legacy-tie-z', 'upload-old', 'upload-invalid', 'upload-legacy']);
  await center.getByRole('button', { name: 'Close Transfers', exact: true }).click();
  await center.getByRole('button', { name: 'Open Transfers', exact: true }).click();
  await expect(sort.locator('option:checked')).toHaveText('Newest to oldest');
  await sort.selectOption({ label: 'Oldest to newest' });
  await expect.poll(uploadIds).toEqual(['upload-old', 'upload-tie-b', 'upload-tie-a', 'legacy-tie-a', 'legacy-tie-z', 'upload-new', 'upload-incoming', 'upload-invalid', 'upload-legacy']);

  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  const batchRows = uploads.locator('p[title^="Batch "]');
  await expect(batchRows).toHaveText(picked);
  await page.evaluate(paths => (window as any).__desktopTest.emit('tauri://drag-drop', {
    paths, position: { x: 300, y: 300 },
  }), dropped.map(name => `/fixtures/${name}`));
  await expect(batchRows).toHaveText([...picked, ...dropped]);
  await sort.selectOption({ label: 'Newest to oldest' });
  await expect(batchRows).toHaveText([...picked, ...dropped].reverse());
  const batches = await nativeCalls(page, 'cmd_transfer_enqueue_many');
  expect(batches.map(call => call.args.requests.map((request: { filename: string }) => request.filename))).toEqual([picked, dropped]);
});

test('desktop verification with unknown progress shows its stage without a fabricated percentage', async ({ page }) => {
  await desktopFixture(page, { transfers: [transfer('verify-unknown', 'download', 'verifying', { progress: undefined })] });
  await ready(page);
  const row = page.getByTestId('transfer-row-verify-unknown');
  await expect(row).toContainText('Verifying file');
  await expect(row.getByRole('progressbar')).toHaveCount(0);
  await expect(row).not.toContainText(/\d+%/);
  await expect(row.locator('[style*="18%"]')).toHaveCount(0);
});

test('a failed or skipped transfer is not presented as completed work', async ({ page }) => {
  await desktopFixture(page, { transfers: [
    transfer('failed-upload', 'upload', 'failed', { error: 'Connection interrupted' }),
    transfer('kept-original', 'download', 'completed', { progress: 100, downloadOutcome: 'skipped' }),
  ] });
  await ready(page);
  const center = page.getByTestId('transfer-center');
  await expect(center.locator('header').first()).not.toContainText('Completed');
  await expect(center).toContainText('Needs attention');
  await expect(page.getByTestId('transfer-row-kept-original')).toContainText('Skipped — existing file kept');
});

test('a download waiting through cooldown can still be paused and resumed at queue level', async ({ page }) => {
  await desktopFixture(page, { transfers: [transfer('download-cooldown', 'download', 'cooldown')] });
  await ready(page);
  const center = page.getByTestId('transfer-center');
  const row = page.getByTestId('transfer-row-download-cooldown');
  await expect(center.getByRole('button', { name: 'Pause Downloads', exact: true })).toBeVisible();
  await center.getByRole('button', { name: 'Pause Downloads', exact: true }).click();
  await expect(row).toContainText('Paused');
  await center.getByRole('button', { name: 'Resume Downloads', exact: true }).click();
  await expect(row).toContainText('Queued');
});

test('desktop transfer controls preserve queue direction, per-file cancellation, retry and details', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await desktopFixture(page, { transfers: [
    transfer('active-upload', 'upload', 'uploading', { progress: 68, transferredBytes: 680, totalBytes: 1000, protectionMode: 'standard', speedBytesPerSec: 100 }),
    transfer('active-download', 'download', 'downloading', { progress: 45, transferredBytes: 450, totalBytes: 1000 }),
    transfer('failed-upload', 'upload', 'failed', { error: 'Connection interrupted' }),
  ] });
  await ready(page);
  const center = page.getByTestId('transfer-center');
  const upload = page.getByTestId('transfer-row-active-upload');
  const download = page.getByTestId('transfer-row-active-download');
  const failed = page.getByTestId('transfer-row-failed-upload');
  await expect(failed.getByRole('button', { name: /^Cancel/ })).toHaveCount(0);
  await expect(upload.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '68');
  await expect(upload.getByRole('button', { name: /^Pause/ })).toHaveCount(0);
  await upload.locator('summary').click();
  await expect(upload.locator('dl')).toContainText('Photos');
  await center.getByRole('button', { name: 'Pause Uploads', exact: true }).click();
  await expect(upload).toContainText('Paused');
  await expect(download).toContainText('Downloading');
  expect((await nativeCalls(page, 'cmd_transfer_pause_all')).at(-1)?.args).toEqual({ direction: 'upload', ownerId: '101' });
  expect(await nativeCalls(page, 'cmd_transfer_pause')).toHaveLength(0);
  await center.getByRole('button', { name: 'Resume Uploads', exact: true }).click();
  await expect(upload).toContainText('Queued');
  expect((await nativeCalls(page, 'cmd_transfer_resume_all')).at(-1)?.args).toEqual({ direction: 'upload', ownerId: '101' });
  await failed.getByRole('button', { name: /Retry this file/ }).focus();
  await page.keyboard.press('Enter');
  await expect(failed).toContainText('Queued');
  expect((await nativeCalls(page, 'cmd_transfer_retry')).at(-1)?.args).toEqual({ id: 'failed-upload', ownerId: '101' });
  await upload.getByRole('button', { name: /^Cancel/ }).click();
  await expect(upload).toContainText('Cancelled');
  await expect(upload.getByRole('progressbar')).toHaveCount(0);
  expect((await nativeCalls(page, 'cmd_transfer_cancel')).at(-1)?.args).toEqual({ id: 'active-upload', ownerId: '101' });
  await expect(download).toContainText('Downloading');
  await center.getByRole('button', { name: 'Close Transfers', exact: true }).click();
  await expect(upload).toHaveCount(0);
  await center.getByRole('button', { name: 'Open Transfers', exact: true }).click();
  await expect(upload).toContainText('Cancelled');
  await page.evaluate(() => (window as any).__desktopTest.emit('transfer-upserted', {
    ...(window as any).__desktopTest.transfers.find((job: any) => job.id === 'active-upload'),
    status: 'completed', revision: 1, progress: 100,
  }));
  await expect(upload).toContainText('Cancelled');
  await center.getByRole('region', { name: 'Uploads', exact: true }).getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(upload).toHaveCount(0);
  await expect(download).toBeVisible();
  expect((await nativeCalls(page, 'cmd_transfer_clear_terminal')).at(-1)?.args).toEqual({ direction: 'upload', includeFailedAndCancelled: true, ownerId: '101' });
});

test('the folder header grows only for visible selection actions and existing view, sort, search and picker actions work', async ({ page }) => {
  await desktopFixture(page, { pickedUploadPaths: ['/fixtures/New file.txt'] });
  await ready(page);
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();
  const file = page.getByText('Holiday folder photo.jpg', { exact: true });
  const header = page.getByRole('region', { name: 'Files', exact: true });
  const compact = (await header.boundingBox())!.height;
  const before = (await file.boundingBox())!.y;
  await file.click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();
  const expanded = (await header.boundingBox())!.height;
  expect(expanded).toBeGreaterThan(compact);
  expect((await file.boundingBox())!.y - before).toBeCloseTo(expanded - compact, 0);
  for (const name of ['Download', 'Move to...', 'Share', 'Clear', 'Delete']) {
    await expect(header.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeHidden();
  expect((await header.boundingBox())!.height).toBeCloseTo(compact, 0);
  expect((await file.boundingBox())!.y).toBeCloseTo(before, 0);
  await expect(page.getByRole('button', { name: 'Actions for Holiday folder photo.jpg', exact: true })).toBeVisible();
  await page.locator('[data-file-search]').fill('Holiday');
  await expect(file).toBeVisible();
  await page.getByRole('button', { name: 'Sort files', exact: true }).click();
  await page.getByRole('group', { name: 'Sort files', exact: true }).getByRole('button', { name: 'Date', exact: true }).click();
  await page.locator('[data-file-search]').click();
  await page.getByRole('button', { name: 'Switch to Grid', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Switch to List', exact: true }).click();
  await expect(file).toBeVisible();
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Store Upload normally/ }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_transfer_enqueue_many')).length).toBe(1);
  expect((await nativeCalls(page, 'cmd_transfer_enqueue_many'))[0].args.requests[0]).toMatchObject({ filename: 'New file.txt', ownerId: '101', folderId: 9, protectionMode: 'standard' });
});

test('file filter shortcuts toggle the existing filter panel and keep its outside dismissal', async ({ page }) => {
  await desktopFixture(page);
  await ready(page);
  const toolbar = page.getByRole('region', { name: 'Files', exact: true });
  const panel = page.getByRole('dialog', { name: 'Search filters', exact: true });
  for (const name of ['File type', 'Date']) {
    await toolbar.getByRole('button', { name, exact: true }).click();
    await expect(panel).toBeVisible();
    await toolbar.getByRole('button', { name, exact: true }).click();
    await expect(panel).toBeHidden();
  }
  await toolbar.getByRole('button', { name: 'File type', exact: true }).click();
  await page.locator('[data-file-search]').click();
  await expect(panel).toBeHidden();
});

test('focused toolbar controls handle Enter without opening the selected file', async ({ page }) => {
  const es = JSON.parse(readFileSync(new URL('../../src/i18n/locales/es.json', import.meta.url), 'utf8'));
  await desktopFixture(page, { settings: { language: 'es' } });
  await ready(page);
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  const fileActions = page.getByRole('button', { name: es.workspace.file_actions.replace('{{name}}', 'Holiday folder photo.jpg'), exact: true });
  await fileActions.focus();
  await page.keyboard.press('F2');
  const renameFile = page.getByRole('dialog', { name: es.files.rename_file, exact: true });
  const fileName = renameFile.getByRole('textbox', { name: es.files.file_name, exact: true });
  await expect(fileName).toBeFocused();
  await expect(fileName).toHaveValue('Holiday folder photo.jpg');
  await renameFile.getByRole('button', { name: es.common.close, exact: true }).click();
  await expect(renameFile).toHaveCount(0);
  await expect(fileActions).toBeFocused();
  expect(await nativeCalls(page, 'cmd_rename_file')).toHaveLength(0);
  await page.getByRole('button', { name: es.files.switch_grid, exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: es.viewer.close_preview, exact: true })).toHaveCount(0);
  const moveToButton = page.getByRole('button', { name: es.files.move_to, exact: true });
  await moveToButton.focus();
  await page.keyboard.press('Enter');
  const moveDialog = page.getByRole('dialog', {
    name: es.files.move_file_to_folder.replace('{{name}}', 'Holiday folder photo.jpg'),
    exact: true,
  });
  await expect(moveDialog).toBeVisible();
  await expect(page.getByRole('button', { name: es.viewer.close_preview, exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(moveDialog).toHaveCount(0);
  await expect(moveToButton).toBeFocused();

  await page.getByRole('button', { name: es.files.folder_settings, exact: true }).click();
  await page.getByRole('menuitem', { name: es.files.rename, exact: true }).click();
  const renameFolder = page.getByRole('dialog', { name: es.files.rename_folder, exact: true });
  await expect(renameFolder.getByRole('textbox', { name: es.files.folder_name, exact: true })).toBeFocused();
  await renameFolder.getByRole('button', { name: es.common.close, exact: true }).click();
  await expect(renameFolder).toHaveCount(0);
});

test('multi-select Share opens lazy BulkShareDialog, copies generated links, and dismisses with Escape', async ({ page }) => {
  await desktopFixture(page, {
    holdShares: true,
    files: [
      { id: 42, name: 'Holiday folder photo.jpg' },
      { id: 43, name: 'Trip notes.pdf', mime_type: 'application/pdf', file_ext: 'pdf', type: 'document' },
    ],
  });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await ready(page);

  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();

  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await page.getByText('Trip notes.pdf', { exact: true }).click({ modifiers: ['Shift'] });
  await expect(page.getByText('2 files selected', { exact: true })).toBeVisible();

  const header = page.getByRole('region', { name: 'Files', exact: true });
  await header.getByRole('button', { name: 'Share', exact: true }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(dialog.getByRole('heading', { name: 'Generating share links…', exact: true })).toBeVisible();
  await expect(dialog.getByRole('status')).toContainText('Generating share links…');

  await page.evaluate(() => (window as any).__desktopTest.releaseShares());

  await expect(dialog.getByRole('heading', { name: 'Share Link (2)', exact: true })).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'Share Link Holiday folder photo.jpg', exact: true }))
    .toHaveValue('http://127.0.0.1:14201/d/fixture-share-42');
  await expect(dialog.getByRole('textbox', { name: 'Share Link Trip notes.pdf', exact: true }))
    .toHaveValue('http://127.0.0.1:14201/d/fixture-share-43');
  await expect(page.getByText('2 files selected', { exact: true })).toHaveCount(0);

  const shareCalls = await nativeCalls(page, 'cmd_create_share');
  expect(shareCalls.map((call: any) => call.args.messageId)).toEqual([42, 43]);

  const copyButtons = dialog.getByRole('button', { name: 'Copy share link', exact: true });
  await expect(copyButtons).toHaveCount(2);
  await copyButtons.first().click();
  await expect(dialog.getByRole('button', { name: 'Link copied to clipboard', exact: true })).toHaveCount(1);
  await expect(copyButtons).toHaveCount(1);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('http://127.0.0.1:14201/d/fixture-share-42');

  await expect(dialog.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('file ContextMenu supports arrow navigation, shortcut guards, Escape/outside dismissal, and single right-click switching', async ({ page }) => {
  await desktopFixture(page, {
    pickedUploadFolder: '/synthetic/Downloads',
    files: [
      { id: 42, name: 'Holiday folder photo.jpg' },
      { id: 43, name: 'Trip notes.pdf', mime_type: 'application/pdf', file_ext: 'pdf', type: 'document' },
    ],
  });
  await ready(page);

  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();

  const rowA = page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true });
  const rowB = page.getByRole('group', { name: 'Trip notes.pdf', exact: true });
  await rowA.click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  await rowA.click({ button: 'right' });
  const menuA = page.getByRole('menu', { name: 'Actions for Holiday folder photo.jpg', exact: true });
  await expect(menuA).toBeVisible();
  await expect(menuA).toHaveAttribute('data-open', '');

  await page.keyboard.press('ArrowDown');
  await expect(menuA.getByRole('menuitem', { name: 'Preview', exact: true })).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('ArrowDown');
  await expect(menuA.getByRole('menuitem', { name: 'Download', exact: true })).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('ArrowUp');
  await expect(menuA.getByRole('menuitem', { name: 'Preview', exact: true })).toHaveAttribute('data-highlighted', '');

  await page.keyboard.press('Delete');
  await page.keyboard.press('F2');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(menuA).toBeVisible();
  expect(await nativeCalls(page, 'cmd_delete_file')).toHaveLength(0);
  expect(await nativeCalls(page, 'cmd_rename_file')).toHaveLength(0);

  await page.keyboard.press('Escape');
  await expect(page.locator('[role="menu"][data-open]')).toHaveCount(0);
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  await rowA.click({ button: 'right', position: { x: 80, y: 20 } });
  await expect(menuA).toBeVisible();
  await rowB.click({ button: 'right', position: { x: 420, y: 20 } });
  const menuB = page.getByRole('menu', { name: 'Actions for Trip notes.pdf', exact: true });
  await expect(menuB).toBeVisible();
  await expect(menuB).toContainText('Trip notes.pdf');
  await expect(page.getByRole('menu', { name: 'Actions for Holiday folder photo.jpg', exact: true })).toHaveCount(0);

  await page.getByRole('heading', { name: 'Photos', exact: true }).click();
  await expect(page.locator('[role="menu"][data-open]')).toHaveCount(0);
});

test('3-dot file actions support Enter/Space anchoring, warm toggle, Escape focus return, and overlay focus retention', async ({ page }) => {
  await desktopFixture(page, {
    pickedUploadFolder: '/synthetic/Downloads',
    files: [
      { id: 42, name: 'Holiday folder photo.jpg' },
    ],
  });
  await ready(page);

  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();

  const actionBtn = page.getByRole('button', { name: 'Actions for Holiday folder photo.jpg', exact: true });
  await expect(actionBtn).toHaveAttribute('aria-haspopup', 'menu');
  await expect(actionBtn).toHaveAttribute('aria-expanded', 'false');

  await actionBtn.focus();
  await page.keyboard.press('Enter');

  const openMenu = page.locator('[role="menu"][data-open]');
  await expect(openMenu).toBeVisible();
  await expect(actionBtn).toHaveAttribute('aria-expanded', 'true');

  const btnBox = (await actionBtn.boundingBox())!;
  const menuBox = (await openMenu.boundingBox())!;
  expect(menuBox.x).toBeGreaterThan(100);
  expect(Math.abs((menuBox.x + menuBox.width) - (btnBox.x + btnBox.width))).toBeLessThanOrEqual(80);
  expect(menuBox.y).toBeGreaterThanOrEqual(btnBox.y - menuBox.height - 16);
  expect(menuBox.y).toBeLessThanOrEqual(btnBox.y + btnBox.height + 16);

  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);
  await expect(actionBtn).toHaveAttribute('aria-expanded', 'false');
  await expect(actionBtn).toBeFocused();

  await page.keyboard.press('Space');
  await expect(openMenu).toBeVisible();
  const spaceMenuBox = (await openMenu.boundingBox())!;
  expect(spaceMenuBox.x).toBeGreaterThan(100);
  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);
  await expect(actionBtn).toBeFocused();

  // Warm second click on the same 3-dot button toggles the menu closed.
  await actionBtn.click();
  await expect(openMenu).toBeVisible();
  await actionBtn.click();
  await expect(openMenu).toHaveCount(0);

  // Rename overlay retains focus on the File name input.
  await actionBtn.focus();
  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  const renameItem = openMenu.getByRole('menuitem', { name: 'Rename', exact: true });
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('ArrowDown');
    if ((await renameItem.getAttribute('data-highlighted')) === '') break;
  }
  await expect(renameItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Enter');
  await expect(openMenu).toHaveCount(0);
  const renameDialog = page.getByRole('dialog', { name: 'Rename File', exact: true });
  await expect(renameDialog).toBeVisible();
  await expect(renameDialog.getByRole('textbox', { name: 'File name', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(renameDialog).toHaveCount(0);

  // Move to Folder dialog retains focus inside the dialog.
  await actionBtn.focus();
  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  const moveItem = openMenu.getByRole('menuitem', { name: 'Move to Folder', exact: true });
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('ArrowDown');
    if ((await moveItem.getAttribute('data-highlighted')) === '') break;
  }
  await expect(moveItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Enter');
  await expect(openMenu).toHaveCount(0);
  const moveDialog = page.getByRole('dialog', { name: 'Move "Holiday folder photo.jpg" to Folder', exact: true });
  await expect(moveDialog).toBeVisible();
  await expect.poll(() => moveDialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(moveDialog).toHaveCount(0);

  // Delete confirmation dialog retains focus inside the dialog and Cancel does not delete.
  await actionBtn.focus();
  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  const deleteItem = openMenu.getByRole('menuitem', { name: 'Delete', exact: true });
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('ArrowDown');
    if ((await deleteItem.getAttribute('data-highlighted')) === '') break;
  }
  await expect(deleteItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Enter');
  await expect(openMenu).toHaveCount(0);
  const deleteDialog = page.getByRole('dialog', { name: 'Delete File', exact: true });
  await expect(deleteDialog).toBeVisible();
  await expect.poll(() => deleteDialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await deleteDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(deleteDialog).toHaveCount(0);
  expect(await nativeCalls(page, 'cmd_delete_file')).toHaveLength(0);
});

test('file ContextMenu stays clamped within 1280x600 viewport bounds in grid and list views', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  const manyFiles = Array.from({ length: 24 }, (_, idx) => ({
    id: 100 + idx,
    name: `Edge file ${String(idx + 1).padStart(2, '0')}.jpg`,
  }));
  await desktopFixture(page, { files: manyFiles });
  await page.goto('/');
  await expect(page.getByText('Edge file 01.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();

  const assertClamped = async () => {
    const openMenu = page.locator('[role="menu"][data-open]');
    await expect(openMenu).toBeVisible();
    const box = (await openMenu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(8);
    expect(box.y).toBeGreaterThanOrEqual(8);
    expect(box.x + box.width).toBeLessThanOrEqual(1280 - 8);
    expect(box.y + box.height).toBeLessThanOrEqual(600 - 8);
  };

  const explorer = page.getByTestId('file-explorer');

  await page.getByRole('button', { name: 'Switch to Grid', exact: true }).click();
  await explorer.evaluate(el => { el.scrollTop = el.scrollHeight; });
  const lastGridCard = page.getByRole('group', { name: 'Edge file 24.jpg', exact: true });
  await expect(lastGridCard).toBeVisible();
  await lastGridCard.scrollIntoViewIfNeeded();
  const cardBox = (await lastGridCard.boundingBox())!;
  await lastGridCard.click({ button: 'right', position: { x: Math.max(4, cardBox.width - 12), y: Math.max(4, cardBox.height - 12) } });
  await assertClamped();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="menu"][data-open]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Switch to List', exact: true }).click();
  await explorer.evaluate(el => { el.scrollTop = el.scrollHeight; });
  const lastListRow = page.getByRole('group', { name: 'Edge file 24.jpg', exact: true });
  await expect(lastListRow).toBeVisible();
  await lastListRow.scrollIntoViewIfNeeded();
  const rowBox = (await lastListRow.boundingBox())!;
  await lastListRow.click({ button: 'right', position: { x: Math.max(4, rowBox.width - 24), y: rowBox.height / 2 } });
  await assertClamped();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="menu"][data-open]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Actions for Edge file 24.jpg', exact: true }).click();
  await assertClamped();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="menu"][data-open]')).toHaveCount(0);
});

test('grid columns and compact card layout stay responsive to ResizeObserver after loading and EmptyState transitions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const gridFiles = Array.from({ length: 14 }, (_, idx) => ({
    id: 200 + idx,
    name: `Grid file ${String(idx + 1).padStart(2, '0')}.jpg`,
  }));

  await desktopFixture(page, {
    holdFiles: true,
    settings: { viewMode: 'grid' },
    files: gridFiles,
  });

  await page.addInitScript(() => {
    const state = (window as any).__desktopTest;
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    let releaseActivity: (() => void) | undefined;
    const activityGate = new Promise<void>(resolve => { releaseActivity = resolve; });
    state.holdActivity = true;
    state.releaseActivity = () => {
      state.holdActivity = false;
      releaseActivity?.();
    };

    tauri.invoke = async (command: string, args: any = {}) => {
      if (command === 'cmd_touch_file_inventory') return true;
      if (command === 'cmd_get_enriched_folders' || command === 'cmd_scan_folders') {
        return [
          { id: 9, name: 'Photos', file_count: 14 },
          { id: 10, name: 'Empty Album', file_count: 0 },
        ];
      }
      if (command === 'cmd_get_file_activity') {
        if (state.holdActivity) await activityGate;
        return origInvoke(command, args);
      }
      if (command === 'cmd_get_files' && args?.folderId === 10) {
        return {
          ownerId: args.ownerId,
          folderId: 10,
          requestId: args.requestId,
          files: [],
          complete: true,
        };
      }
      return origInvoke(command, args);
    };
  });

  const setZoomPercent = async (percent: 50 | 75 | 100) => {
    await page.getByRole('button', { name: 'Sort files', exact: true }).click();
    const slider = page.getByRole('slider', { name: 'Thumbnail size', exact: true });
    await expect(slider).toBeVisible();
    await slider.focus();
    await slider.press('Home');
    if (percent >= 75) {
      await slider.press('ArrowRight');
    }
    if (percent === 100) {
      await slider.press('ArrowRight');
    }
    await expect(slider.locator('..').getByText(`${percent}%`, { exact: true })).toBeVisible();
    await page.locator('[data-file-search]').click();
    await expect(slider).toBeHidden();
  };

  const readGridMetrics = () =>
    page.getByTestId('file-explorer').evaluate(explorer => {
      const firstGridRow = explorer.querySelector('.grid') as HTMLElement | null;
      const firstCard = explorer.querySelector('.file-card-container') as HTMLElement | null;
      const metadata = firstCard?.querySelector('.file-card-metadata') as HTMLElement | null;
      const info = firstCard?.querySelector('.file-card-info') as HTMLElement | null;
      if (!firstGridRow || !firstCard || !metadata || !info) return null;

      const gridCols = getComputedStyle(firstGridRow).gridTemplateColumns.trim();
      const colCount = gridCols ? gridCols.split(/\s+/).length : 0;
      const cardWidth = firstCard.getBoundingClientRect().width;
      const metaDisplay = getComputedStyle(metadata).display;
      const infoMinHeight = getComputedStyle(info).minHeight;
      return { colCount, cardWidth, metaDisplay, infoMinHeight };
    });

  const assertCompact50At1280 = async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => {
      const m = await readGridMetrics();
      return m ? {
        colCount: m.colCount,
        compactWidth: m.cardWidth <= 139,
        metaDisplay: m.metaDisplay,
        infoMinHeight: m.infoMinHeight,
      } : null;
    }).toEqual({
      colCount: 7,
      compactWidth: true,
      metaDisplay: 'none',
      infoMinHeight: '36px',
    });
  };

  const assert50At1920 = async () => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect.poll(async () => {
      const m = await readGridMetrics();
      return m ? { colCount: m.colCount, compactWidth: m.cardWidth <= 139 } : null;
    }).toEqual({
      colCount: 12,
      compactWidth: true,
    });
  };

  const assertMinCompact50At784 = async () => {
    await page.setViewportSize({ width: 784, height: 800 });
    await expect.poll(async () => {
      const m = await readGridMetrics();
      return m ? {
        colCount: m.colCount,
        nearMinWidth: m.cardWidth >= 120 && m.cardWidth <= 125,
        metaDisplay: m.metaDisplay,
      } : null;
    }).toEqual({
      colCount: 4,
      nearMinWidth: true,
      metaDisplay: 'none',
    });
  };

  const assertMediumCompact50At900 = async () => {
    await page.setViewportSize({ width: 900, height: 800 });
    await expect.poll(async () => {
      const m = await readGridMetrics();
      return m ? {
        colCount: m.colCount,
        midCompactWidth: m.cardWidth > 139 && m.cardWidth <= 169,
        metaDisplay: m.metaDisplay,
      } : null;
    }).toEqual({
      colCount: 4,
      midCompactWidth: true,
      metaDisplay: 'flex',
    });
  };

  const assertCompactQuickActions = async (fileName: string) => {
    const card = page.getByRole('group', { name: fileName, exact: true });
    await expect(card).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await card.hover();

    const pill = card.locator('.file-card-actions');
    await expect.poll(() => pill.evaluate(el => getComputedStyle(el).opacity)).toBe('1');

    const metrics = await card.evaluate((cardEl, targetFileName) => {
      const pillEl = cardEl.querySelector('.file-card-actions') as HTMLElement;
      const checkBtn = cardEl.querySelector(`button[aria-label="Select ${targetFileName}"], button[aria-label="Deselect ${targetFileName}"]`) as HTMLElement;
      const pillRect = pillEl.getBoundingClientRect();
      const checkRect = checkBtn.getBoundingClientRect();
      const style = getComputedStyle(pillEl);
      const clipLeft = pillRect.left + parseFloat(style.borderLeftWidth);
      const clipTop = pillRect.top + parseFloat(style.borderTopWidth);
      const clipRight = pillRect.right - parseFloat(style.borderRightWidth);
      const clipBottom = pillRect.bottom - parseFloat(style.borderBottomWidth);

      const buttons = Array.from(pillEl.querySelectorAll('button')).map(btn => {
        const btnRect = btn.getBoundingClientRect();
        const visibleWidth = Math.max(0, Math.min(btnRect.right, clipRight) - Math.max(btnRect.left, clipLeft));
        const visibleHeight = Math.max(0, Math.min(btnRect.bottom, clipBottom) - Math.max(btnRect.top, clipTop));
        const cx = btnRect.left + btnRect.width / 2;
        const cy = btnRect.top + btnRect.height / 2;
        const hitEl = document.elementFromPoint(cx, cy);
        return {
          label: btn.getAttribute('aria-label'),
          width: btnRect.width,
          height: btnRect.height,
          visibleWidth,
          visibleHeight,
          hitMatchesButton: Boolean(hitEl && btn.contains(hitEl)),
        };
      });

      return {
        scrollWidth: pillEl.scrollWidth,
        clientWidth: pillEl.clientWidth,
        checkmarkGap: pillRect.left - checkRect.right,
        labels: buttons.map(b => b.label),
        expectedLabels: [
          `Preview ${targetFileName}`,
          `Download ${targetFileName}`,
          `Share ${targetFileName}`,
          `Delete ${targetFileName}`,
        ],
        buttons,
      };
    }, fileName);

    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.checkmarkGap).toBeGreaterThanOrEqual(2);
    expect(metrics.labels).toEqual(metrics.expectedLabels);
    for (const btn of metrics.buttons) {
      expect(btn.width, `${btn.label} width`).toBeGreaterThan(0);
      expect(btn.visibleWidth, `${btn.label} visibleWidth`).toBeCloseTo(btn.width, 1);
      expect(btn.visibleHeight, `${btn.label} visibleHeight`).toBeCloseTo(btn.height, 1);
      expect(btn.hitMatchesButton, `${btn.label} hitMatchesButton`).toBe(true);
    }

    await card.getByRole('button', { name: `Delete ${fileName}`, exact: true }).click();
    const deleteDialog = page.getByRole('dialog', { name: 'Delete File', exact: true });
    await expect(deleteDialog).toBeVisible();
    await expect(deleteDialog.locator('#confirm-dialog-title')).toHaveText('Delete File');
    await deleteDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(deleteDialog).toHaveCount(0);
    expect(await nativeCalls(page, 'cmd_delete_file')).toHaveLength(0);
  };

  const assertSubpixelCompact100At978 = async () => {
    await page.setViewportSize({ width: 977, height: 800 });
    await expect.poll(async () => {
      const m = await readGridMetrics();
      return m ? {
        colCount: m.colCount,
        subpixelWidth: m.cardWidth > 169 && m.cardWidth <= 170,
        metaDisplay: m.metaDisplay,
      } : null;
    }).toEqual({
      colCount: 4,
      subpixelWidth: true,
      metaDisplay: 'flex',
    });
  };

  const assert100At1920 = async () => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect.poll(async () => {
      const m = await readGridMetrics();
      return m ? { colCount: m.colCount, metaDisplay: m.metaDisplay } : null;
    }).toEqual({
      colCount: 6,
      metaDisplay: 'flex',
    });
  };

  const assert100At550 = async () => {
    await page.setViewportSize({ width: 550, height: 800 });
    await expect.poll(async () => {
      const m = await readGridMetrics();
      return m ? { colCount: m.colCount, minCardWidthOk: m.cardWidth >= 120 } : null;
    }).toEqual({
      colCount: 2,
      minCardWidthOk: true,
    });
  };

  // 1. Initial boot loading -> populated transition in grid mode.
  await page.goto('/');
  await expect(page.locator('[aria-label="Loading..."]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('file-explorer')).toHaveCount(0);
  await page.evaluate(() => (window as any).__desktopTest.releaseActivity());
  await expect(page.getByRole('group', { name: 'Grid file 01.jpg', exact: true })).toBeVisible({ timeout: 30_000 });

  await setZoomPercent(50);
  await assertCompact50At1280();
  await assertCompactQuickActions('Grid file 01.jpg');
  await assert50At1920();
  await assertCompactQuickActions('Grid file 01.jpg');
  await assertMinCompact50At784();
  await assertCompactQuickActions('Grid file 01.jpg');
  await assertMediumCompact50At900();
  await assertCompactQuickActions('Grid file 01.jpg');

  await setZoomPercent(75);
  await assertSubpixelCompact100At978();
  await assertCompactQuickActions('Grid file 01.jpg');

  await setZoomPercent(100);
  await assert100At1920();
  await assert100At550();

  // Verify grid virtualizer remeasures synchronously before paint (zero vertical row overlap on immediate frame).
  await page.evaluate(() => {
    const explorer = document.querySelector('[data-testid="file-explorer"]') as HTMLElement | null;
    if (!explorer) return;
    (window as any).__gridOverlapDetected = false;
    const check = () => {
      const rows = Array.from(explorer.querySelectorAll('.grid')) as HTMLElement[];
      if (rows.length < 2) return;
      const rects = rows
        .map(row => row.getBoundingClientRect())
        .sort((a, b) => a.top - b.top);
      for (let i = 0; i < rects.length - 1; i++) {
        if (rects[i + 1].top < rects[i].bottom - 0.5) {
          (window as any).__gridOverlapDetected = {
            rowIndex: i,
            bottom: rects[i].bottom,
            nextTop: rects[i + 1].top,
          };
          break;
        }
      }
    };
    const observer = new MutationObserver(() => {
      check();
    });
    observer.observe(explorer, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
    (window as any).__stopOverlapObserver = () => observer.disconnect();
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(async () => (await readGridMetrics())?.colCount).toBe(4);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(async () => (await readGridMetrics())?.colCount).toBe(6);
  await page.setViewportSize({ width: 550, height: 800 });
  await expect.poll(async () => (await readGridMetrics())?.colCount).toBe(2);
  const overlapError = await page.evaluate(() => {
    (window as any).__stopOverlapObserver?.();
    return (window as any).__gridOverlapDetected;
  });
  expect(overlapError).toBe(false);
  await page.setViewportSize({ width: 1280, height: 800 });

  // 2. Folder loading -> populated transition, then EmptyState -> populated transition in grid mode.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();
  await expect(page.locator('[aria-label="Loading..."]')).toBeVisible();
  await expect(page.getByTestId('file-explorer')).toHaveCount(0);
  await page.evaluate(() => (window as any).__desktopTest.releaseFiles());
  await expect(page.getByRole('group', { name: 'Grid file 01.jpg', exact: true })).toBeVisible();

  await page.getByRole('group', { name: 'Empty Album', exact: true }).getByText('Empty Album', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'This folder is empty', exact: true })).toBeVisible();
  await expect(page.getByTestId('file-explorer')).toHaveCount(0);

  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('group', { name: 'Grid file 01.jpg', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'This folder is empty', exact: true })).toHaveCount(0);

  // Verify ResizeObserver remains attached after EmptyState -> populated remount.
  await assert100At550();
  await assert100At1920();
  await setZoomPercent(50);
  await assert50At1920();
  await assertCompactQuickActions('Grid file 01.jpg');
  await assertCompact50At1280();
  await assertCompactQuickActions('Grid file 01.jpg');
});

test('TransferCenter disclosure details, header aria-controls, and verifying status badge preserve accessibility contracts', async ({ page }) => {
  await desktopFixture(page, {
    transfers: [
      transfer('upload-details', 'upload', 'uploading', { progress: 50, totalBytes: 1000, transferredBytes: 500, protectionMode: 'standard' }),
      transfer('verify-active', 'download', 'verifying', { progress: undefined }),
    ],
  });
  await ready(page);

  const center = page.getByTestId('transfer-center');
  const sort = center.getByRole('combobox', { name: 'Sort transfers', exact: true });
  expect(await sort.evaluate(el => el.tagName)).toBe('SELECT');

  // Upload row <details>/<summary> keyboard toggle and <dl> metadata
  const uploadRow = page.getByTestId('transfer-row-upload-details');
  const details = uploadRow.locator('details');
  const summary = details.locator('summary');
  await expect(details).not.toHaveAttribute('open', '');
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(details).toHaveAttribute('open', '');
  await expect(uploadRow.locator('dl')).toContainText('Photos');
  await expect(uploadRow.locator('dl')).toContainText('Standard');
  await summary.click();
  await expect(details).not.toHaveAttribute('open', '');

  // Verifying download row shows status badge + Progress unknown without progressbar
  const verifyRow = page.getByTestId('transfer-row-verify-active');
  await expect(verifyRow.locator('span.rounded-full').first()).toHaveText('Verifying file');
  await expect(verifyRow.getByRole('status')).toHaveText('Progress unknown');
  await expect(verifyRow.getByRole('progressbar')).toHaveCount(0);

  // Header collapse/expand toggle preserves aria-expanded and aria-controls
  const toggleBtn = center.getByRole('button', { name: 'Close Transfers', exact: true });
  await expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  await expect(toggleBtn).toHaveAttribute('aria-controls', 'desktop-transfer-details');
  await expect(center.locator('#desktop-transfer-details')).toBeVisible();
  await toggleBtn.click();
  const reopenBtn = center.getByRole('button', { name: 'Open Transfers', exact: true });
  await expect(reopenBtn).toHaveAttribute('aria-expanded', 'false');
  await expect(reopenBtn).not.toHaveAttribute('aria-controls', /.+/);
  await expect(center.locator('#desktop-transfer-details')).toHaveCount(0);
});

async function readTransferButtonMetrics(button: Locator) {
  return button.evaluate(async (element) => {
    await Promise.allSettled(
      document.getAnimations()
        .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map((animation) => animation.finished),
    );
    const ctx = document.createElement('canvas').getContext('2d')!;
    const toRgba = (color: string): [number, number, number, number] => {
      const srgbMatch = color
        .trim()
        .match(/^color\(\s*srgb\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(?:\s*\/\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?%?))?\s*\)$/i);
      if (srgbMatch) {
        const alphaRaw = srgbMatch[4];
        const alpha = alphaRaw === undefined
          ? 1
          : alphaRaw.endsWith('%')
            ? Number.parseFloat(alphaRaw) / 100
            : Number.parseFloat(alphaRaw);
        return [
          Math.min(1, Math.max(0, Number.parseFloat(srgbMatch[1]))),
          Math.min(1, Math.max(0, Number.parseFloat(srgbMatch[2]))),
          Math.min(1, Math.max(0, Number.parseFloat(srgbMatch[3]))),
          Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1)),
        ];
      }
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000000';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r / 255, g / 255, b / 255, a / 255];
    };
    const compositeOver = (
      layer: [number, number, number, number],
      under: [number, number, number, number],
    ): [number, number, number, number] => [
      layer[0] * layer[3] + under[0] * (1 - layer[3]),
      layer[1] * layer[3] + under[1] * (1 - layer[3]),
      layer[2] * layer[3] + under[2] * (1 - layer[3]),
      1,
    ];
    const parseLinearGradientStops = (backgroundImage: string): string[] => {
      if (!backgroundImage || backgroundImage === 'none') return [];
      const stops: string[] = [];
      const prefix = 'linear-gradient(';
      const lower = backgroundImage.toLowerCase();
      let searchFrom = 0;
      while (true) {
        const start = lower.indexOf(prefix, searchFrom);
        if (start === -1) break;
        let depth = 1;
        let i = start + prefix.length;
        while (i < backgroundImage.length && depth > 0) {
          if (backgroundImage[i] === '(') depth++;
          else if (backgroundImage[i] === ')') depth--;
          i++;
        }
        if (depth !== 0) break;
        const inner = backgroundImage.slice(start + prefix.length, i - 1);
        searchFrom = i;

        const args: string[] = [];
        let argStart = 0;
        let argDepth = 0;
        for (let j = 0; j < inner.length; j++) {
          if (inner[j] === '(') argDepth++;
          else if (inner[j] === ')') argDepth--;
          else if (inner[j] === ',' && argDepth === 0) {
            args.push(inner.slice(argStart, j).trim());
            argStart = j + 1;
          }
        }
        args.push(inner.slice(argStart).trim());

        const first = args[0] ?? '';
        const hasDirection = /^(?:to\s+|in\s+|[-+]?(?:[\d.]+|\.\d+)(?:deg|rad|grad|turn)\b|0(?:\s|$))/i.test(first);
        const stopArgs = hasDirection ? args.slice(1) : args;
        for (const rawStop of stopArgs) {
          const trimmed = rawStop.trim();
          if (!trimmed || /^[\d.]+(?:%|px|rem|em)?$/i.test(trimmed)) continue;
          const fnOpen = trimmed.indexOf('(');
          if (fnOpen > 0 && !trimmed.slice(0, fnOpen).includes(' ')) {
            let fnDepth = 0;
            let k = fnOpen;
            while (k < trimmed.length) {
              if (trimmed[k] === '(') fnDepth++;
              else if (trimmed[k] === ')') {
                fnDepth--;
                if (fnDepth === 0) {
                  k++;
                  break;
                }
              }
              k++;
            }
            stops.push(trimmed.slice(0, k));
          } else {
            stops.push(trimmed.split(/\s+/)[0]);
          }
        }
      }
      return stops;
    };

    const rootStyle = getComputedStyle(document.documentElement);
    const tokenRgba = (name: string) => toRgba(rootStyle.getPropertyValue(name).trim());
    const fg = toRgba(getComputedStyle(element).color);

    let bg: [number, number, number, number] = [0, 0, 0, 1];
    const parents: Element[] = [];
    for (let current: Element | null = element; current; current = current.parentElement) {
      parents.unshift(current);
    }
    for (const parent of parents) {
      bg = compositeOver(toRgba(getComputedStyle(parent).backgroundColor), bg);
    }

    const luminance = (c: number[]) =>
      c.slice(0, 3)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

    const gradientStops = parseLinearGradientStops(getComputedStyle(element).backgroundImage);
    const candidateBackgrounds = gradientStops.length > 0
      ? gradientStops.map((stop) => compositeOver(toRgba(stop), bg))
      : [bg];
    const contrast = Math.min(
      ...candidateBackgrounds.map((candidateBg) => {
        const effectiveFg = fg[3] < 1 ? compositeOver(fg, candidateBg) : fg;
        const l1 = luminance(effectiveFg);
        const l2 = luminance(candidateBg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      }),
    );

    const matches = (a: number[], b: number[]) =>
      a.every((v, i) => Math.abs(Math.round(v * 255) - Math.round(b[i] * 255)) <= 1);

    return {
      isDanger: matches(fg, tokenRgba('--color-app-danger')),
      isText: matches(fg, tokenRgba('--color-app-text')),
      isTextSecondary: matches(fg, tokenRgba('--color-app-text-secondary')),
      contrast,
    };
  });
}

function contrastTransfers() {
  return [
    transfer('up-active', 'upload', 'uploading', { progress: 40, totalBytes: 1000, transferredBytes: 400, speedBytesPerSec: 128 }),
    transfer('up-paused', 'upload', 'paused'),
    transfer('up-queued', 'upload', 'pending'),
    transfer('up-failed', 'upload', 'failed', { error: 'Controlled transport failure' }),
    transfer('up-done', 'upload', 'completed', { progress: 100 }),
    transfer('dl-active', 'download', 'downloading', { progress: 40, totalBytes: 1000, transferredBytes: 400, speedBytesPerSec: 128 }),
    transfer('dl-verifying', 'download', 'verifying', { progress: undefined }),
    transfer('dl-waiting', 'download', 'waiting_for_network'),
    transfer('dl-skipped', 'download', 'completed', { progress: 100, downloadOutcome: 'skipped' }),
  ];
}

const contrastRowIds = [
  'up-active',
  'up-paused',
  'up-queued',
  'up-failed',
  'up-done',
  'dl-active',
  'dl-verifying',
  'dl-waiting',
  'dl-skipped',
] as const;

async function assertTransferContrastForTheme(
  page: Page,
  center: Locator,
  themeLabel: string,
  options: { checkClear?: boolean } = {},
) {
  const uploadsRegion = center.getByRole('region', { name: 'Uploads', exact: true });
  const downloadsRegion = center.getByRole('region', { name: 'Downloads', exact: true });
  const cancelButtons = [
    { label: 'Cancel Uploads', locator: uploadsRegion.getByRole('button', { name: 'Cancel Uploads', exact: true }) },
    { label: 'Cancel Downloads', locator: downloadsRegion.getByRole('button', { name: 'Cancel Downloads', exact: true }) },
  ];

  for (const { label, locator } of cancelButtons) {
    await expect(locator).toBeEnabled();
    await locator.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    await expect.poll(async () => {
      const m = await readTransferButtonMetrics(locator);
      return { isDanger: m.isDanger, contrastOk: m.contrast >= 4.5 };
    }, { message: `${themeLabel} ${label} rest` }).toEqual({ isDanger: true, contrastOk: true });

    await locator.hover();
    await expect.poll(async () => {
      const m = await readTransferButtonMetrics(locator);
      return { isDanger: m.isDanger, contrastOk: m.contrast >= 4.5 };
    }, { message: `${themeLabel} ${label} hover` }).toEqual({ isDanger: true, contrastOk: true });
  }

  const logoutButton = page.locator('aside .sidebar-logout-action');
  await expect(logoutButton).toBeVisible();
  await expect(logoutButton).toHaveAccessibleName('Log Out');
  await logoutButton.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await expect.poll(async () => {
    const m = await readTransferButtonMetrics(logoutButton);
    return {
      isDanger: m.isDanger,
      contrast: m.contrast >= 4.5 ? '>=4.5' : `${m.contrast.toFixed(3)} (<4.5)`,
    };
  }, { message: `${themeLabel} .sidebar-logout-action rest` }).toEqual({
    isDanger: true,
    contrast: '>=4.5',
  });

  await logoutButton.hover();
  await expect.poll(async () => {
    const m = await readTransferButtonMetrics(logoutButton);
    return {
      isDanger: m.isDanger,
      contrast: m.contrast >= 4.5 ? '>=4.5' : `${m.contrast.toFixed(3)} (<4.5)`,
    };
  }, { message: `${themeLabel} .sidebar-logout-action hover` }).toEqual({
    isDanger: true,
    contrast: '>=4.5',
  });

  if (options.checkClear) {
    const clearButtons = [
      { label: 'Clear Uploads', locator: uploadsRegion.getByRole('button', { name: 'Clear', exact: true }) },
      { label: 'Clear Downloads', locator: downloadsRegion.getByRole('button', { name: 'Clear', exact: true }) },
    ];
    for (const { label, locator } of clearButtons) {
      await expect(locator).toBeEnabled();
      await locator.scrollIntoViewIfNeeded();
      await page.mouse.move(0, 0);
      await expect.poll(async () => {
        const m = await readTransferButtonMetrics(locator);
        return { isTextSecondary: m.isTextSecondary, isDanger: m.isDanger, contrastOk: m.contrast >= 4.5 };
      }, { message: `${themeLabel} ${label} rest` }).toEqual({
        isTextSecondary: true,
        isDanger: false,
        contrastOk: true,
      });

      await locator.hover();
      await expect.poll(async () => {
        const m = await readTransferButtonMetrics(locator);
        return { isText: m.isText, isDanger: m.isDanger, contrastOk: m.contrast >= 4.5 };
      }, { message: `${themeLabel} ${label} hover` }).toEqual({
        isText: true,
        isDanger: false,
        contrastOk: true,
      });
    }
  }

  for (const [rowId, buttonLabel] of [
    ['up-active', 'Cancel up-active.zip'],
    ['dl-active', 'Cancel dl-active.zip'],
  ] as const) {
    const row = page.getByTestId(`transfer-row-${rowId}`);
    await row.scrollIntoViewIfNeeded();
    const deleteIcon = row.getByRole('button', { name: buttonLabel, exact: true });
    await deleteIcon.hover();
    await expect.poll(async () => {
      const m = await readTransferButtonMetrics(deleteIcon);
      return { isDanger: m.isDanger, contrastOk: m.contrast >= 4.5 };
    }, { message: `${themeLabel} ${rowId} TransferRow delete IconButton hover` }).toEqual({
      isDanger: true,
      contrastOk: true,
    });
  }

  const sectionBadges = center.locator('section > header span.rounded-full:not([aria-hidden="true"])');
  const sectionCount = await sectionBadges.count();
  await page.mouse.move(0, 0);
  for (let i = 0; i < sectionCount; i++) {
    const badge = sectionBadges.nth(i);
    await badge.scrollIntoViewIfNeeded();
    await expect.poll(async () => (await readTransferButtonMetrics(badge)).contrast >= 4.5, {
      message: `${themeLabel} section badge[${i}] rest`,
    }).toBe(true);
  }

  for (const rowId of contrastRowIds) {
    const row = page.getByTestId(`transfer-row-${rowId}`);
    await row.scrollIntoViewIfNeeded();
    const badge = row.locator('span.rounded-full:not([aria-hidden="true"])').first();
    await page.mouse.move(0, 0);
    await expect.poll(async () => (await readTransferButtonMetrics(badge)).contrast >= 4.5, {
      message: `${themeLabel} ${rowId} badge rest`,
    }).toBe(true);

    await row.hover({ position: { x: 8, y: 8 } });
    await expect.poll(async () => (await readTransferButtonMetrics(badge)).contrast >= 4.5, {
      message: `${themeLabel} ${rowId} badge on TransferRow:hover`,
    }).toBe(true);
  }

  const activeUploadRow = page.getByTestId('transfer-row-up-active');
  await activeUploadRow.scrollIntoViewIfNeeded();
  await activeUploadRow.hover({ position: { x: 8, y: 8 } });
  const speedText = activeUploadRow.getByText('/s', { exact: false });
  await expect.poll(async () => (await readTransferButtonMetrics(speedText)).contrast >= 4.5, {
    message: `${themeLabel} TransferRow secondary speed text on hover`,
  }).toBe(true);
  const summaryText = activeUploadRow.locator('summary');
  await expect.poll(async () => (await readTransferButtonMetrics(summaryText)).contrast >= 4.5, {
    message: `${themeLabel} TransferRow secondary summary text on hover`,
  }).toBe(true);
}

test('TransferCenter Cancel, Clear, row Delete hover, Badges, and row secondary text preserve tokens and >= 4.5:1 contrast in dark and light themes', async ({ page }) => {
  test.setTimeout(60_000);
  await desktopFixture(page, { transfers: contrastTransfers() });
  await ready(page);

  const center = page.getByTestId('transfer-center');
  for (const theme of ['dark', 'light'] as const) {
    if (theme === 'light') {
      await page.getByRole('button', { name: 'Preferences', exact: true }).click();
      await page.getByRole('menu').getByRole('menuitem', { name: 'Light Mode', exact: true }).click();
    }
    await expect(page.locator('html')).toHaveClass(new RegExp(`(^| )${theme}( |$)`));
    await assertTransferContrastForTheme(page, center, theme, { checkClear: true });
  }
});

test('TransferCenter Cancel, row Delete hover, Badges, row secondary text, and Sidebar Log Out keep >= 4.5:1 contrast across all 15 built-in presets', async ({ page }) => {
  test.setTimeout(300_000);
  await desktopFixture(page, { transfers: contrastTransfers() });
  await ready(page);

  const center = page.getByTestId('transfer-center');
  const presetNames = [
    'Default Dark',
    'Charcoal',
    'Nord',
    'Monokai',
    'Cyber Teal',
    'Default Light',
    'Solarized Light',
    'AMOLED',
    'Ocean',
    'Forest',
    'Plum',
    'Paper',
    'Rose',
    'Mint',
    'Sky',
  ] as const;

  for (const presetName of presetNames) {
    await openSettings(page);
    const settingsDialog = page.getByRole('dialog', { name: 'Settings', exact: true });
    await settingsDialog.getByRole('button', { name: 'Themes', exact: true }).click();
    await expect(settingsDialog.getByRole('button', { name: 'Create New Theme', exact: true })).toBeVisible();
    await settingsDialog.getByRole('button', { name: presetName, exact: true }).click();
    await settingsDialog.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(settingsDialog).toHaveCount(0);

    await assertTransferContrastForTheme(page, center, presetName);
  }
});

test('1280x720 expanded TransferCenter does not overlap selection Clear button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await desktopFixture(page, {
    transfers: [
      transfer('up-1', 'upload', 'uploading', { progress: 40, totalBytes: 1000, transferredBytes: 400 }),
      transfer('up-2', 'upload', 'paused'),
      transfer('up-3', 'upload', 'pending'),
      transfer('up-4', 'upload', 'completed', { progress: 100 }),
      transfer('dl-1', 'download', 'downloading', { progress: 50, totalBytes: 1000, transferredBytes: 500 }),
      transfer('dl-2', 'download', 'paused'),
      transfer('dl-3', 'download', 'pending'),
      transfer('dl-4', 'download', 'completed', { progress: 100 }),
    ],
  });
  await ready(page);

  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();

  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  const filesRegion = page.getByRole('region', { name: 'Files', exact: true });
  const clearBtn = filesRegion.getByRole('button', { name: 'Clear', exact: true });
  const center = page.getByTestId('transfer-center');
  await expect(clearBtn).toBeVisible();
  await expect(center).toBeVisible();

  const clearBox = (await clearBtn.boundingBox())!;
  const transferBox = (await center.boundingBox())!;
  expect(transferBox.y).toBeGreaterThanOrEqual(clearBox.y + clearBox.height);

  await clearBtn.click();
  await expect(page.getByText('1 file selected', { exact: true })).toHaveCount(0);
  await expect(clearBtn).toHaveCount(0);
});

test('Custom Tokyo Dark and Custom Gruvbox Dark keep >= 4.5:1 TransferRow:hover secondary text contrast', async ({ page }) => {
  test.setTimeout(90_000);
  await desktopFixture(page, { transfers: contrastTransfers() });
  await ready(page);

  const center = page.getByTestId('transfer-center');
  const customThemes = [
    {
      name: 'Custom Tokyo Dark',
      bg: '#1a1b26',
      surface: '#24283b',
      primary: '#7aa2f7',
      secondary: '#bb9af7',
      text: '#c0caf5',
      subtext: '#9aa5ce',
      hover: 'rgba(255, 255, 255, 0.06)',
    },
    {
      name: 'Custom Gruvbox Dark',
      bg: '#282828',
      surface: '#3c3836',
      primary: '#83a598',
      secondary: '#d3869b',
      text: '#ebdbb2',
      subtext: '#bdae93',
      hover: 'rgba(255, 255, 255, 0.06)',
    },
  ] as const;

  for (const theme of customThemes) {
    await openSettings(page);
    const settingsDialog = page.getByRole('dialog', { name: 'Settings', exact: true });
    await settingsDialog.getByRole('button', { name: 'Themes', exact: true }).click();
    await settingsDialog.getByRole('button', { name: 'Create New Theme', exact: true }).click();
    await settingsDialog.getByRole('textbox', { name: 'Name', exact: true }).fill(theme.name);
    await settingsDialog.getByRole('group', { name: 'Base', exact: true }).getByRole('button', { name: 'Dark Mode', exact: true }).click();

    const textInput = (label: string) =>
      settingsDialog.locator('input[type=text]').and(settingsDialog.getByRole('textbox', { name: label, exact: true }));
    await textInput('Background').fill(theme.bg);
    await textInput('Surface').fill(theme.surface);
    await textInput('Primary').fill(theme.primary);
    await textInput('Secondary').fill(theme.secondary);
    await textInput('Text').fill(theme.text);
    await textInput('Subtext').fill(theme.subtext);
    await textInput('Hover').fill(theme.hover);

    await settingsDialog.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(settingsDialog).toHaveCount(0);

    const activeUploadRow = center.getByTestId('transfer-row-up-active');
    await activeUploadRow.scrollIntoViewIfNeeded();
    await activeUploadRow.hover({ position: { x: 8, y: 8 } });
    const speedText = activeUploadRow.getByText('/s', { exact: false });
    await expect.poll(async () => (await readTransferButtonMetrics(speedText)).contrast, {
      message: `${theme.name} TransferRow:hover secondary speed text contrast >= 4.5`,
    }).toBeGreaterThanOrEqual(4.5);

    const summaryText = activeUploadRow.locator('summary');
    await expect.poll(async () => (await readTransferButtonMetrics(summaryText)).contrast, {
      message: `${theme.name} TransferRow:hover secondary summary text contrast >= 4.5`,
    }).toBeGreaterThanOrEqual(4.5);
  }
});

test('list-mode drag-and-drop drops onto subfolder and Saved Messages without mis-dropping over whitespace', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await desktopFixture(page, {
    settings: { viewMode: 'list' },
    files: [
      { id: 42, name: 'Drag file 01.jpg' },
      { id: 99, name: 'Subalbum', type: 'folder', mime_type: 'inode/directory', file_ext: '' },
    ],
  });

  await page.goto('/');
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible({ timeout: 30_000 });
  const dragRow = page.getByRole('group', { name: 'Drag file 01.jpg', exact: true });
  const subalbumRow = page.getByRole('group', { name: 'Subalbum', exact: true });
  await expect(dragRow).toBeVisible({ timeout: 30_000 });
  await expect(subalbumRow).toBeVisible();

  const dragBox = (await dragRow.boundingBox())!;
  const subalbumBox = (await subalbumRow.boundingBox())!;

  // 1. Drag from file row center onto Subalbum row center (x ~ 760, wide list row).
  const srcX = dragBox.x + dragBox.width / 2;
  const srcY = dragBox.y + dragBox.height / 2;
  const dstX = subalbumBox.x + subalbumBox.width / 2;
  const dstY = subalbumBox.y + subalbumBox.height / 2;

  await page.mouse.move(srcX, srcY);
  await page.mouse.down();
  await page.mouse.move(srcX + 12, srcY, { steps: 3 });
  await page.mouse.move(dstX, dstY, { steps: 10 });
  await expect(subalbumRow).toHaveClass(/ring-app-accent/);
  await page.mouse.up();

  await expect.poll(async () => (await nativeCalls(page, 'cmd_move_files')).length).toBe(1);
  expect((await nativeCalls(page, 'cmd_move_files'))[0].args).toMatchObject({
    messageIds: [42],
    targetFolderId: 99,
  });

  // 2. Drag onto empty whitespace below file rows — must NOT mis-drop into Saved Messages.
  const explorerBox = (await page.getByTestId('file-explorer').boundingBox())!;
  const whitespaceX = explorerBox.x + explorerBox.width / 2;
  const whitespaceY = Math.min(explorerBox.y + explorerBox.height - 20, Math.max(dragBox.y, subalbumBox.y) + 180);
  await page.mouse.move(srcX, srcY);
  await page.mouse.down();
  await page.mouse.move(srcX + 12, srcY, { steps: 3 });
  await page.mouse.move(whitespaceX, whitespaceY, { steps: 10 });
  await page.mouse.up();

  await page.waitForTimeout(150);
  expect(await nativeCalls(page, 'cmd_move_files')).toHaveLength(1);

  // 3. Drag onto Sidebar Saved Messages — must move with targetFolderId: null.
  const savedMessages = page.locator('aside [aria-label="Saved Messages"]');
  await expect(savedMessages).toBeVisible();
  const savedBox = (await savedMessages.boundingBox())!;
  await page.mouse.move(srcX, srcY);
  await page.mouse.down();
  await page.mouse.move(srcX + 12, srcY, { steps: 3 });
  await page.mouse.move(savedBox.x + savedBox.width / 2, savedBox.y + savedBox.height / 2, { steps: 10 });
  await page.mouse.up();

  await expect.poll(async () => (await nativeCalls(page, 'cmd_move_files')).length).toBe(2);
  expect((await nativeCalls(page, 'cmd_move_files'))[1].args).toMatchObject({
    messageIds: [42],
    targetFolderId: null,
  });
});

test('TransferCenter handles waiting_for_unlock, openRequest auto-expand, and RetryFailedUploadsButton busy state', async ({ page }) => {
  await desktopFixture(page, {
    holdRetry: true,
    transfers: [
      transfer('unlock-dl', 'download', 'waiting_for_unlock', { filename: 'Locked file.bin' }),
      transfer('err-up', 'upload', 'failed', { filename: 'Retry fail.bin', error: 'Temporary failure' }),
    ],
  });
  await ready(page);

  const center = page.getByTestId('transfer-center');
  await expect(center).toBeVisible();

  // Collapse TransferCenter, then trigger desktop-navigation-request -> openRequest auto-expands it
  await center.getByRole('button', { name: 'Close Transfers', exact: true }).click();
  await expect(page.getByTestId('transfer-row-unlock-dl')).toHaveCount(0);
  await page.evaluate(() => {
    (window as any).__desktopTest.emit('desktop-navigation-request', { target: 'transfers' });
  });
  await expect(page.getByTestId('transfer-row-unlock-dl')).toBeVisible();

  // waiting_for_unlock Provide encryption credentials triggers cmd_transfer_retry
  await page.getByTestId('transfer-row-unlock-dl').getByRole('button', { name: /Provide encryption credentials/ }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_transfer_retry')).length).toBe(1);

  // RetryFailedUploadsButton shows aria-busy="true" and disabled while held
  const retryAllBtn = center.getByRole('button', { name: /Retry all failed/ });
  await retryAllBtn.click();
  await expect(retryAllBtn).toHaveAttribute('aria-busy', 'true');
  await expect(retryAllBtn).toBeDisabled();
  await page.evaluate(() => (window as any).__desktopTest.releaseRetry());
  await expect(retryAllBtn).toHaveCount(0);
});

test('SidebarItem and GroupTab Enter never leak to PreviewModal, useKeyboardShortcuts handles Ctrl+A/CapsLock/Ctrl+D/Ctrl+Shift+S/Backspace/?/Enter, and filtered-selection drag/move works', async ({ page }) => {
  await desktopFixture(page, {
    pickedUploadFolder: '/synthetic/Downloads',
    files: [
      { id: 42, name: 'Holiday folder photo.jpg' },
      { id: 43, name: 'Trip notes.pdf', mime_type: 'application/pdf', file_ext: 'pdf', type: 'document' },
      { id: 99, name: 'Subalbum', type: 'folder', mime_type: 'inode/directory', file_ext: '' },
    ],
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_enriched_folders' || command === 'cmd_scan_folders') {
        return [
          { id: 9, name: 'Photos', file_count: 3, group_id: 1, is_public: true, username: 'photos_pub' },
          { id: 10, name: 'Archive', file_count: 0, group_id: null },
        ];
      }
      if (command === 'cmd_get_groups') {
        return [{ id: 1, name: 'Work', color_hex: '#2aabee' }];
      }
      return origInvoke(command, args);
    };
  });
  await ready(page);

  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();

  // 1. Select file, focus SidebarItem (Photos) and GroupTab (Work) -> Enter must NOT open PreviewModal
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  const photosSidebar = page.locator('aside').getByRole('group', { name: 'Photos', exact: true });
  await photosSidebar.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  await expect(page.locator('.viewer-overlay')).toHaveCount(0);

  const workTab = page.locator('aside').getByRole('button', { name: 'Work', exact: true });
  await workTab.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(80);
  await expect(page.locator('.viewer-overlay')).toHaveCount(0);
  await page.locator('aside').getByRole('button', { name: 'All', exact: true }).click();

  // 2. CapsLock Ctrl+A (key: 'A') selects all 3 items; Enter on focused FileListItem opens PreviewModal; ? opens KeyboardShortcutsDialog
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.evaluate(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'A', ctrlKey: true, bubbles: true }));
  });
  await expect(page.getByText('3 files selected', { exact: true })).toBeVisible();

  // Backspace opens Delete Files confirmation (then cancel)
  await page.keyboard.press('Backspace');
  const deleteDialog = page.getByRole('dialog', { name: 'Delete Files', exact: true });
  await expect(deleteDialog).toBeVisible();
  await deleteDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(deleteDialog).toHaveCount(0);

  // ? opens KeyboardShortcutsDialog
  await page.keyboard.press('?');
  const shortcutsDialog = page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true });
  await expect(shortcutsDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(shortcutsDialog).toHaveCount(0);

  // 3. Select 2 files, filter so 1 is hidden -> drag visible file onto Archive & Move to... must NOT silently abort
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await page.getByText('Trip notes.pdf', { exact: true }).click({ modifiers: ['Control'] });
  await expect(page.getByText('2 files selected', { exact: true })).toBeVisible();

  await page.locator('[data-file-search]').fill('Holiday');
  await expect(page.getByText('Trip notes.pdf', { exact: true })).toHaveCount(0);

  // Move to... opens MoveToFolderModal for the visible selected file
  await page.getByRole('region', { name: 'Files', exact: true }).getByRole('button', { name: 'Move to...', exact: true }).click();
  const moveDialog = page.getByRole('dialog', { name: /Move/ });
  await expect(moveDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(moveDialog).toHaveCount(0);

  // Dragging visible file onto Archive sidebar folder calls cmd_move_files
  const dragRow = page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true });
  const archiveRow = page.locator('aside').getByRole('group', { name: 'Archive', exact: true });
  const dragBox = (await dragRow.boundingBox())!;
  const archiveBox = (await archiveRow.boundingBox())!;
  await page.mouse.move(dragBox.x + dragBox.width / 2, dragBox.y + dragBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(dragBox.x + 15, dragBox.y, { steps: 3 });
  await page.mouse.move(archiveBox.x + archiveBox.width / 2, archiveBox.y + archiveBox.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_move_files')).length).toBe(1);
  expect((await nativeCalls(page, 'cmd_move_files'))[0].args).toMatchObject({ messageIds: [42], targetFolderId: 10 });

  await page.locator('[data-file-search]').fill('');
  await expect(page.getByText('Trip notes.pdf', { exact: true })).toBeVisible();

  // Ctrl+D opens Confirm download dialog; Ctrl+Shift+S shares selected file
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await page.keyboard.press('Control+d');
  const downloadConfirm = page.getByRole('dialog', { name: 'Confirm download', exact: true });
  await expect(downloadConfirm).toBeVisible();
  await downloadConfirm.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(downloadConfirm).toHaveCount(0);
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await page.keyboard.press('Control+Shift+S');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  // Focused FileListItem Enter opens PreviewModal without activating DragOverlay
  const photoRow = page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true });
  await photoRow.click();
  await photoRow.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toBeVisible();
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toHaveCount(0);
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toHaveCount(1);
  await page.getByTestId('file-explorer').getByText('Holiday folder photo.jpg', { exact: true }).click({ timeout: 5_000 });

  // Focused FileCard (Grid mode) Enter opens PreviewModal without activating DragOverlay
  await page.getByRole('button', { name: 'Switch to Grid', exact: true }).click();
  const photoCard = page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true });
  await photoCard.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toBeVisible();
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toHaveCount(0);
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toHaveCount(1);
  await page.getByTestId('file-explorer').getByText('Holiday folder photo.jpg', { exact: true }).click({ timeout: 5_000 });

  // Cross-folder Recents Ctrl+A shows safety toast
  await page.locator('aside').getByRole('button', { name: 'Recents', exact: true }).click();
  await page.keyboard.press('Control+a');
  await expect(page.getByText('Open a folder to select multiple files safely.', { exact: true })).toBeVisible();
});

test('Grid-mode DnD onto Subalbum/sidebar-folder with DragOverlay badge, List sort headers, and ContextMenu Copy Telegram Link / Organize File / Pin / folder actions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await desktopFixture(page, {
    settings: { viewMode: 'list' },
    files: [
      { id: 42, name: 'Alpha photo.jpg', size: 2048, created_at: '2026-09-07T12:00:00Z' },
      { id: 43, name: 'Beta doc.pdf', size: 512, created_at: '2026-09-08T12:00:00Z', mime_type: 'application/pdf', file_ext: 'pdf', type: 'document' },
      { id: 99, name: 'Subalbum', type: 'folder', mime_type: 'inode/directory', file_ext: '' },
    ],
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__folderIsPublic = true;
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_enriched_folders' || command === 'cmd_scan_folders') {
        return [
          {
            id: 9,
            name: 'Photos',
            file_count: 3,
            is_public: (window as any).__folderIsPublic,
            username: (window as any).__folderIsPublic ? 'photos_pub' : null,
          },
          { id: 10, name: 'Archive', file_count: 0 },
        ];
      }
      return origInvoke(command, args);
    };
  });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await expect(page.getByText('Alpha photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();

  // 1. List sort column headers (Name, Size, Date)
  const explorer = page.getByTestId('file-explorer');
  await explorer.getByRole('button', { name: 'Size', exact: true }).click();
  await explorer.getByRole('button', { name: 'Date', exact: true }).click();
  await explorer.getByRole('button', { name: 'Name', exact: true }).click();

  // 2. ContextMenu Copy Telegram Link (enabled when public), keyboard Enter focus-return, Pin/Unpin, Organize File, and folder Open/Download
  const alphaActionsBtn = page.getByRole('button', { name: 'Actions for Alpha photo.jpg', exact: true });
  await alphaActionsBtn.click();
  const openMenu = page.locator('[role="menu"][data-open]');
  await expect(openMenu).toBeVisible();
  const copyLinkItem = openMenu.getByRole('menuitem', { name: 'Copy Telegram Link', exact: true });
  await expect(copyLinkItem).toBeEnabled();
  await copyLinkItem.click();
  await expect(page.getByText('Telegram link copied', { exact: true })).toBeVisible();

  // Keyboard Enter on non-overlay ContextMenu items (Add to Favorites & Copy Telegram Link) returns focus to trigger
  await alphaActionsBtn.focus();
  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  const addFavItem = openMenu.getByRole('menuitem', { name: 'Add to Favorites', exact: true });
  for (let i = 0; i < 8; i++) {
    if ((await addFavItem.getAttribute('data-highlighted')) !== null) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(addFavItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Enter');
  await expect(openMenu).toHaveCount(0);
  await expect(alphaActionsBtn).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  for (let i = 0; i < 8; i++) {
    if ((await copyLinkItem.getAttribute('data-highlighted')) !== null) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(copyLinkItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Enter');
  await expect(openMenu).toHaveCount(0);
  await expect(alphaActionsBtn).toBeFocused();

  await alphaActionsBtn.click();
  await openMenu.getByRole('menuitem', { name: 'Pin', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_set_file_activity_flag')).length).toBe(2);

  await alphaActionsBtn.click();
  await openMenu.getByRole('menuitem', { name: 'Collections & tags', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your library', exact: true })).toBeVisible();
  await page.getByTestId('workspace-hub').getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByTestId('workspace-hub')).toHaveCount(0);

  await page.getByRole('button', { name: 'Actions for Subalbum', exact: true }).click();
  await expect(openMenu.getByRole('menuitem', { name: 'Open', exact: true })).toBeVisible();
  await expect(openMenu.getByRole('menuitem', { name: 'Download', exact: true })).toBeVisible();
  await expect(openMenu.getByRole('menuitem', { name: 'Delete', exact: true })).toBeVisible();
  // Clicking "Open" on a folder item in a normal folder view must navigate into that folder (id 99)
  const getFilesBeforeSubalbum = (await nativeCalls(page, 'cmd_get_files')).length;
  await openMenu.getByRole('menuitem', { name: 'Open', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_get_files')).slice(getFilesBeforeSubalbum).some((c: any) => c.args.folderId === 99)).toBe(true);
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Photos');
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();

  // Switch folder to private -> Copy Telegram Link disabled
  await page.evaluate(() => { (window as any).__folderIsPublic = false; });
  await page.getByRole('button', { name: 'Sync', exact: true }).click();
  await page.getByRole('button', { name: 'Actions for Alpha photo.jpg', exact: true }).click();
  await expect(openMenu.getByRole('menuitem', { name: 'Copy Telegram Link', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);

  // 2b. @dnd-kit keyboard DnD (Space -> Arrow -> Space/Enter) on FileListItem (List mode) onto Subalbum
  const alphaRow = page.getByRole('group', { name: 'Alpha photo.jpg', exact: true });
  await alphaRow.focus();
  await page.keyboard.press('Space');
  await page.evaluate(() => new Promise(r => setTimeout(r, 20)));
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[role="status"]', { hasText: /moved over droppable area content-folder-99/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await nativeCalls(page, 'cmd_move_files')).length).toBe(1);
  expect((await nativeCalls(page, 'cmd_move_files'))[0].args).toMatchObject({ messageIds: [42], targetFolderId: 99 });
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toHaveCount(0);

  // 3. Grid-mode multi-select DragOverlay badge & drop onto Subalbum + sidebar-folder + keyboard DnD on FileCard
  await page.getByRole('button', { name: 'Switch to Grid', exact: true }).click();
  const alphaCard = page.getByRole('group', { name: 'Alpha photo.jpg', exact: true });
  const betaCard = page.getByRole('group', { name: 'Beta doc.pdf', exact: true });
  const subalbumCard = page.getByRole('group', { name: 'Subalbum', exact: true });
  await betaCard.focus();
  await page.keyboard.press('Space');
  await page.evaluate(() => new Promise(r => setTimeout(r, 20)));
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[role="status"]', { hasText: /moved over droppable area content-folder-99/ })).toBeVisible();
  await page.keyboard.press('Space');
  await expect.poll(async () => (await nativeCalls(page, 'cmd_move_files')).length).toBe(2);
  expect((await nativeCalls(page, 'cmd_move_files'))[1].args).toMatchObject({ messageIds: [43], targetFolderId: 99 });
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toHaveCount(0);

  await alphaCard.click();
  await betaCard.click({ modifiers: ['Control'] });
  await expect(page.getByText('2 files selected', { exact: true })).toBeVisible();

  const alphaBox = (await alphaCard.boundingBox())!;
  const subalbumBox = (await subalbumCard.boundingBox())!;
  await page.mouse.move(alphaBox.x + alphaBox.width / 2, alphaBox.y + alphaBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(alphaBox.x + alphaBox.width / 2 + 14, alphaBox.y + alphaBox.height / 2, { steps: 3 });
  await page.mouse.move(subalbumBox.x + subalbumBox.width / 2, subalbumBox.y + subalbumBox.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_move_files')).length).toBe(3);
  expect((await nativeCalls(page, 'cmd_move_files'))[2].args).toMatchObject({ messageIds: [42, 43], targetFolderId: 99 });

  const betaBox = (await betaCard.boundingBox())!;
  const archiveRow = page.locator('aside').getByRole('group', { name: 'Archive', exact: true });
  const archiveBox = (await archiveRow.boundingBox())!;
  await page.mouse.move(betaBox.x + betaBox.width / 2, betaBox.y + betaBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(betaBox.x + betaBox.width / 2 + 14, betaBox.y + betaBox.height / 2, { steps: 3 });
  await page.mouse.move(archiveBox.x + archiveBox.width / 2, archiveBox.y + archiveBox.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_move_files')).length).toBe(4);
  expect((await nativeCalls(page, 'cmd_move_files'))[3].args).toMatchObject({ messageIds: [43], targetFolderId: 10 });
});

test('selected FileListItem and FileCard @dnd-kit keyboard drop (Space -> Arrow -> Enter) under async IPC latency and rapid drops does not leak Enter to PreviewModal', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await desktopFixture(page, {
    settings: { viewMode: 'list' },
    files: [
      { id: 42, name: 'Alpha photo.jpg', size: 2048, created_at: '2026-09-07T12:00:00Z' },
      { id: 43, name: 'Beta doc.pdf', size: 512, created_at: '2026-09-08T12:00:00Z', mime_type: 'application/pdf', file_ext: 'pdf', type: 'document' },
      { id: 99, name: 'Subalbum', type: 'folder', mime_type: 'inode/directory', file_ext: '' },
      { id: 44, name: 'Zeta note.txt', size: 256, created_at: '2026-09-09T12:00:00Z', mime_type: 'text/plain', file_ext: 'txt', type: 'document' },
    ],
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_move_files') {
        await new Promise(resolve => setTimeout(resolve, 35));
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await expect(page.getByText('Alpha photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();

  // 1. Selected FileListItem (List mode): Alpha photo.jpg -> ArrowDown -> Enter with 35ms async cmd_move_files
  const alphaRow = page.getByRole('group', { name: 'Alpha photo.jpg', exact: true });
  await alphaRow.click();
  await alphaRow.focus();
  await page.keyboard.press('Space');
  await page.evaluate(() => new Promise(r => setTimeout(r, 25)));
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[role="status"]', { hasText: /moved over droppable area (content-folder-99|saved-messages)/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await nativeCalls(page, 'cmd_move_files')).length).toBe(1);
  expect((await nativeCalls(page, 'cmd_move_files'))[0].args.messageIds).toEqual([42]);
  expect(await nativeCalls(page, 'cmd_record_file_opened')).toHaveLength(0);
  await expect(page.locator('.viewer-overlay')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toHaveCount(0);

  // 2. Selected FileCard (Grid mode): Beta doc.pdf -> ArrowRight -> Enter onto Subalbum with 35ms async cmd_move_files
  await page.getByRole('button', { name: 'Switch to Grid', exact: true }).click();
  const betaCard = page.getByRole('group', { name: 'Beta doc.pdf', exact: true });
  await betaCard.click();
  await betaCard.focus();
  await page.keyboard.press('Space');
  await page.evaluate(() => new Promise(r => setTimeout(r, 25)));
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[role="status"]', { hasText: /moved over droppable area content-folder-99/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await nativeCalls(page, 'cmd_move_files')).length).toBe(2);
  expect((await nativeCalls(page, 'cmd_move_files'))[1].args).toMatchObject({ messageIds: [43], targetFolderId: 99 });
  expect(await nativeCalls(page, 'cmd_record_file_opened')).toHaveLength(0);
  await expect(page.locator('.viewer-overlay')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toHaveCount(0);

  // 3. Rapid selected FileListItem Space -> ArrowDown -> Enter (no post-Space wait before KeyboardSensor attaches)
  await page.getByRole('button', { name: 'Switch to List', exact: true }).click();
  const zetaRow = page.getByRole('group', { name: 'Zeta note.txt', exact: true });
  await zetaRow.click();
  await zetaRow.focus();
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    expect(await nativeCalls(page, 'cmd_record_file_opened')).toHaveLength(0);
    await expect(page.locator('.viewer-overlay')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    if (await zetaRow.count()) {
      await zetaRow.click();
      await zetaRow.focus();
    } else {
      break;
    }
  }
});

test('FileCard hides and clears cached thumbnails on vault-locked, localizes select_file, and omits aria-pressed on role="group" during drag', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await desktopFixture(page, {
    settings: { viewMode: 'grid', language: 'de' },
    encryptionReady: true,
    vaultState: 'unlocked',
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__locked = false;
    (window as any).__thumbCalls = 0;
    const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"><rect width="120" height="90" fill="#284b63"/></svg>')}`;
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_files') {
        const files = [{
          id: 42,
          folder_id: args.folderId,
          ownerId: args.ownerId,
          name: 'Secret photo.jpg',
          size: 1024,
          mime_type: 'image/jpeg',
          file_ext: 'jpg',
          created_at: '2026-09-07T12:00:00Z',
          folderName: 'Photos',
          encryption_state: (window as any).__locked ? 'encrypted_locked' : 'encrypted_unlocked',
          is_favorite: false,
          type: 'image',
        }];
        const result = { ownerId: args.ownerId, folderId: args.folderId, requestId: args.requestId, files };
        (window as any).__desktopTest.emit('folder-load-chunk', result);
        return { ...result, complete: true };
      }
      if (command === 'cmd_get_thumbnail') {
        (window as any).__thumbCalls += 1;
        return image;
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  const photosFolder = page.locator('aside').getByRole('group', { name: 'Photos', exact: true });
  await expect(photosFolder).toBeVisible({ timeout: 30_000 });
  await photosFolder.getByText('Photos', { exact: true }).click();

  const card = page.getByRole('group', { name: 'Secret photo.jpg', exact: true });
  await expect(card).toBeVisible();
  await expect(card.locator('img[alt="Secret photo.jpg"]')).toBeVisible();
  const thumbCallsUnlocked = await page.evaluate(() => (window as any).__thumbCalls);
  expect(thumbCallsUnlocked).toBeGreaterThanOrEqual(1);

  // A-05: Selection button uses localized German workspace.select_file
  const selectBtn = card.getByRole('button', { name: 'Secret photo.jpg auswählen', exact: true });
  await expect(selectBtn).toBeEnabled();

  // A-06: Keyboard drag on FileCard and SidebarItem keeps aria-pressed unset on role="group"
  await card.focus();
  await page.keyboard.press('Space');
  await expect(card).not.toHaveAttribute('aria-pressed', 'true');
  expect(await card.getAttribute('aria-pressed')).toBeNull();
  await page.keyboard.press('Escape');

  await photosFolder.focus();
  await page.keyboard.press('Space');
  await expect(photosFolder).not.toHaveAttribute('aria-pressed', 'true');
  expect(await photosFolder.getAttribute('aria-pressed')).toBeNull();
  await page.keyboard.press('Escape');

  // A-01: Emitting vault-locked clears cached unlocked thumbnails and prevents cmd_get_thumbnail on locked state
  await page.evaluate(() => {
    (window as any).__locked = true;
    (window as any).__desktopTest.vaultLocked = true;
    (window as any).__desktopTest.emit('vault-locked', {});
  });
  await expect(card.locator('img[alt="Secret photo.jpg"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__thumbCalls)).toBe(thumbCallsUnlocked);
  await expect(card.getByRole('button', { name: /Explain file protection|Schutz|Verschlüsselt/i })).toBeVisible();

  // A-05: Cross-folder Recents disables FileCard selection toggle
  await page.locator('aside').getByRole('button', { name: 'Zuletzt verwendet', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true }).getByRole('button', { name: 'Holiday folder photo.jpg auswählen', exact: true })).toBeDisabled();
});
