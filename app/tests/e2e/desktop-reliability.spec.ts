import { expect, test } from '@playwright/test';
import { desktopFixture, nativeCalls, openSettings } from './desktop-fixture';

test('disconnected folder changes preserve the list and can be retried after reconnection', async ({ page }) => {
  await desktopFixture(page, { exerciseFolderMutations: true });
  await page.goto('/');
  const folder = (name: string, includeHidden?: boolean) => page.getByRole('group', { name, exact: true, includeHidden });
  const connect = (online: boolean) => page.evaluate(online => { (window as any).__desktopTest.folderServiceOnline = online; }, online);
  const error = page.getByText('Telegram is unavailable. Reconnect and retry; your saved organization is safe.', { exact: true }).last();
  await expect(folder('Photos')).toBeVisible();
  const guide = page.locator('details').filter({ has: page.locator('summary', { hasText: 'Use an existing Telegram channel' }) });
  const summary = guide.locator('summary');
  const example = guide.getByText('Photos [TD]', { exact: true });
  await expect(summary).toBeVisible();
  await expect(example).not.toBeVisible();
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(example).toBeVisible();
  await expect(guide).toContainText('same account');
  await expect(guide).toContainText('Sync in the sidebar');
  await page.keyboard.press('Space');
  await expect(example).not.toBeVisible();
  await expect(summary).toBeFocused();

  const tipSwitch = page.getByRole('switch', { name: 'Show tip for adding an existing folder', exact: true });
  const closeSettings = page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true });
  await openSettings(page);
  await expect(tipSwitch).toBeChecked();
  await tipSwitch.focus();
  await page.keyboard.press('Space');
  await expect(tipSwitch).not.toBeChecked();
  await closeSettings.click();
  await expect(guide).toHaveCount(0);

  await page.getByRole('button', { name: 'Create Folder', exact: true }).first().click();
  const create = page.getByRole('dialog', { name: 'Create Folder' });
  await create.getByRole('textbox').fill('Drafts');
  await create.getByRole('button', { name: /create/i }).click();
  await expect(error).toBeVisible();
  await expect(create.getByRole('textbox')).toHaveValue('Drafts');
  await expect(folder('Drafts', true)).toHaveCount(0);
  await connect(true);
  await create.getByRole('button', { name: /create/i }).click();
  await expect(folder('Drafts')).toBeVisible();

  // The Telegram fixture returns the display name after discovery removes the title marker.
  await page.evaluate(() => {
    const key = 'fixture-telegram-folders-101';
    const remote = JSON.parse(sessionStorage.getItem(key)!);
    sessionStorage.setItem(key, JSON.stringify([...remote, { id: 11, name: 'Archive' }]));
  });
  const scans = (await nativeCalls(page, 'cmd_scan_folders')).length;
  await page.getByRole('button', { name: 'Sync', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_scan_folders')).length).toBeGreaterThan(scans);
  await expect(folder('Archive')).toBeVisible();

  await connect(false);
  await folder('Drafts').getByRole('button', { name: 'Folder settings' }).click();
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
  const rename = page.getByRole('dialog', { name: 'Rename Folder', exact: true });
  const nameField = rename.getByRole('textbox', { name: 'Folder name', exact: true });
  await expect(rename.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
  await expect(nameField).toBeFocused();
  await nameField.press('Escape');
  await expect(rename).toHaveCount(0);
  await folder('Drafts').getByRole('button', { name: 'Folder settings' }).click();
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
  await expect(nameField).toBeFocused();
  await nameField.fill('Documents');
  await rename.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_rename_folder')).length).toBe(1);
  await expect(nameField).toBeEnabled();
  await expect(folder('Drafts', true)).toBeVisible();
  await expect(folder('Documents', true)).toHaveCount(0);
  await connect(true);
  await nameField.press('Enter');
  await expect(folder('Documents')).toBeVisible();
  await connect(false);
  const remove = async () => {
    await folder('Documents').getByRole('button', { name: 'Folder settings' }).click();
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
    await page.getByRole('dialog', { name: 'Delete Folder' }).getByRole('button', { name: 'Delete', exact: true }).click();
  };
  await remove();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_delete_folder')).length).toBe(1);
  await expect(folder('Documents')).toBeVisible();
  await page.reload();
  await expect(folder('Documents')).toBeVisible();
  await expect(guide).toHaveCount(0);
  await openSettings(page);
  await expect(tipSwitch).not.toBeChecked();
  await tipSwitch.click();
  await closeSettings.click();
  await expect(summary).toBeVisible();
  await expect(example).not.toBeVisible();
  await connect(true);
  await remove();
  await expect(folder('Documents')).toHaveCount(0);
  await page.clock.install();
  await page.reload();
  await expect(folder('Photos')).toBeVisible();
  await expect(folder('Documents')).toHaveCount(0);
  await expect(page.getByText('Disconnected from Telegram', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.setItem('fixture-telegram-folders-101', JSON.stringify([{ id: 9, name: 'Photos from another device' }]));
    (window as any).__desktopTest.folderServiceOnline = true;
  });
  await page.clock.fastForward(10_001);
  await expect(folder('Photos from another device')).toBeVisible();
  await expect(folder('Photos')).toHaveCount(0);
});

test('sidebar folder menu supports ArrowDown navigation, Escape focus return, virtual anchor, modal=false switching, and shortcut guard', async ({ page }) => {
  await desktopFixture(page, { exerciseFolderMutations: true });
  await page.addInitScript(() => {
    sessionStorage.setItem('fixture-telegram-folders-101', JSON.stringify([
      { id: 9, name: 'Photos' },
      { id: 10, name: 'Archive' },
    ]));
  });
  await page.goto('/');

  const photosRow = page.getByRole('group', { name: 'Photos', exact: true });
  const archiveRow = page.getByRole('group', { name: 'Archive', exact: true });
  await expect(photosRow).toBeVisible();
  await expect(archiveRow).toBeVisible();

  // Navigate to Photos and select a file so we can verify global keyboard shortcuts are guarded while the folder menu is open.
  await photosRow.getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  const openMenu = page.locator('[role="menu"][data-open]');

  // 1. Trigger button open -> ArrowDown navigation -> Delete/F2 guarded -> Escape closes menu without clearing selection and focuses trigger
  const trigger = photosRow.getByRole('button', { name: 'Folder settings', exact: true });
  await trigger.click();
  const menu = page.getByRole('menu', { name: 'Folder settings', exact: true });
  await expect(openMenu).toBeVisible();

  const renameItem = openMenu.getByRole('menuitem', { name: 'Rename', exact: true });
  const visibilityItem = openMenu.getByRole('menuitem', { name: 'Make Public', exact: true });
  await page.keyboard.press('ArrowDown');
  await expect(renameItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('ArrowDown');
  await expect(visibilityItem).toHaveAttribute('data-highlighted', '');

  await page.keyboard.press('Delete');
  await page.keyboard.press('F2');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await nativeCalls(page, 'cmd_delete_files')).toHaveLength(0);

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  // 2. Right-click virtual anchor opening near click coordinates -> ArrowDown -> direct right-click switch to Photos (modal={false}) -> Escape returns focus to Photos row
  const archiveBox = (await archiveRow.boundingBox())!;
  const archiveTrigger = archiveRow.getByRole('button', { name: 'Folder settings', exact: true });
  const archiveTriggerBox = (await archiveTrigger.boundingBox())!;
  const clickY = archiveBox.y + archiveBox.height / 2;
  await archiveRow.click({ button: 'right', position: { x: 28, y: archiveBox.height / 2 } });
  await expect(openMenu).toBeVisible();

  const menuBox = (await openMenu.boundingBox())!;
  expect(menuBox.x).toBeGreaterThanOrEqual(0);
  expect(menuBox.x).toBeLessThan(archiveTriggerBox.x);
  expect(menuBox.y).toBeGreaterThanOrEqual(clickY - 12);
  expect(menuBox.y).toBeLessThanOrEqual(clickY + 40);

  await page.keyboard.press('ArrowDown');
  await expect(renameItem).toHaveAttribute('data-highlighted', '');

  const rowBox = (await photosRow.boundingBox())!;
  await photosRow.click({ button: 'right', position: { x: 28, y: rowBox.height / 2 } });
  await expect(openMenu).toHaveCount(1);
  await expect(openMenu).toContainText('Photos');

  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);
  await expect(photosRow).toBeFocused();

  // 3. With menu open (modal={false}), left-clicking another sidebar item dismisses the menu and selects that item in one click
  await photosRow.click({ button: 'right', position: { x: 28, y: rowBox.height / 2 } });
  await expect(openMenu).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect(openMenu).toHaveCount(0);
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
});

test('sidebar folder menu handles second-click toggle, cold-chunk Escape race, and Make Private keyboard focus', async ({ page }) => {
  let delayedMenuChunk = false;
  await page.route('**/assets/SidebarFolderMenu-*.js', async (route) => {
    if (!delayedMenuChunk) {
      delayedMenuChunk = true;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    await route.continue();
  });

  await desktopFixture(page, { exerciseFolderMutations: true });
  await page.addInitScript(() => {
    sessionStorage.setItem('fixture-telegram-folders-101', JSON.stringify([
      { id: 9, name: 'Photos', is_public: true, username: 'photos_pub' },
      { id: 10, name: 'Archive' },
    ]));
  });
  await page.goto('/');

  const photosRow = page.getByRole('group', { name: 'Photos', exact: true });
  await expect(photosRow).toBeVisible();
  await photosRow.getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  const trigger = photosRow.getByRole('button', { name: 'Folder settings', exact: true });
  const openMenu = page.locator('[role="menu"][data-open]');

  // Cold-chunk Enter -> immediate Escape cancels pending mount, keeps focus on trigger, and preserves selection
  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(160);
  await expect(openMenu).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  // Warm second-click trigger toggle (open -> close -> reopen)
  await trigger.click();
  await expect(openMenu).toHaveCount(1);
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await trigger.click();
  await expect(openMenu).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  await expect(openMenu).toHaveCount(1);

  // Aborted pointerdown drag-off closes menu, and next click still reopens cleanly
  const triggerBox = (await trigger.boundingBox())!;
  await page.mouse.move(triggerBox.x + triggerBox.width / 2, triggerBox.y + triggerBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(triggerBox.x + 120, triggerBox.y + 80);
  await page.mouse.up();
  await expect(openMenu).toHaveCount(0);
  await trigger.click();
  await expect(openMenu).toHaveCount(1);

  // Activating Make Private via keyboard opens confirmation dialog and keeps focus inside the dialog
  const makePrivateItem = openMenu.getByRole('menuitem', { name: 'Make Private', exact: true });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(makePrivateItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Enter');

  const confirmDialog = page.getByRole('dialog', { name: 'Make Private', exact: true });
  await expect(confirmDialog).toBeVisible();
  await expect(openMenu).toHaveCount(0);
  await expect.poll(async () => {
    return page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && document.activeElement && dialog.contains(document.activeElement));
    });
  }).toBe(true);
  await confirmDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(confirmDialog).toHaveCount(0);
});

test('sidebar folder menu virtual anchor clamps within 1280x600 viewport edges', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await desktopFixture(page, { exerciseFolderMutations: true });
  await page.addInitScript(() => {
    const folders = Array.from({ length: 16 }, (_, idx) => ({
      id: 9 + idx,
      name: idx === 0 ? 'Photos' : `Folder ${idx + 1}`,
      is_public: true,
      username: `folder_${idx + 1}`,
    }));
    sessionStorage.setItem('fixture-telegram-folders-101', JSON.stringify(folders));

    const internals = (window as any).__TAURI_INTERNALS__;
    const origInvoke = internals.invoke;
    internals.invoke = async (command: string, args: any) => {
      if (command === 'cmd_get_groups') {
        return [
          { id: 1, name: 'Work', color_hex: '#2aabee' },
          { id: 2, name: 'Personal', color_hex: '#45c486' },
        ];
      }
      return origInvoke(command, args);
    };
  });
  await page.goto('/');

  const openMenu = page.locator('[role="menu"][data-open]');
  const middleRow = page.getByRole('group', { name: 'Folder 7', exact: true });
  await expect(middleRow).toBeVisible();
  await middleRow.scrollIntoViewIfNeeded();
  const middleBox = (await middleRow.boundingBox())!;

  await middleRow.click({ button: 'right', position: { x: 28, y: middleBox.height / 2 } });
  await expect(openMenu).toBeVisible();
  const rightClickBox = (await openMenu.boundingBox())!;
  expect(rightClickBox.y).toBeGreaterThanOrEqual(8);
  expect(rightClickBox.y + rightClickBox.height).toBeLessThanOrEqual(600 - 8);
  expect(rightClickBox.x).toBeGreaterThanOrEqual(8);
  expect(rightClickBox.x + rightClickBox.width).toBeLessThanOrEqual(1280 - 8);

  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);

  const middleTrigger = middleRow.getByRole('button', { name: 'Folder settings', exact: true });
  await middleTrigger.click();
  await expect(openMenu).toBeVisible();
  const triggerMenuBox = (await openMenu.boundingBox())!;
  expect(triggerMenuBox.y).toBeGreaterThanOrEqual(8);
  expect(triggerMenuBox.y + triggerMenuBox.height).toBeLessThanOrEqual(600 - 8);
  expect(triggerMenuBox.x).toBeGreaterThanOrEqual(8);
  expect(triggerMenuBox.x + triggerMenuBox.width).toBeLessThanOrEqual(1280 - 8);

  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);

  const bottomRow = page.getByRole('group', { name: 'Folder 16', exact: true });
  await bottomRow.scrollIntoViewIfNeeded();
  const bottomBox = (await bottomRow.boundingBox())!;
  await bottomRow.click({ button: 'right', position: { x: 28, y: bottomBox.height / 2 } });
  await expect(openMenu).toBeVisible();
  const bottomMenuBox = (await openMenu.boundingBox())!;
  expect(bottomMenuBox.y).toBeGreaterThanOrEqual(8);
  expect(bottomMenuBox.y + bottomMenuBox.height).toBeLessThanOrEqual(600 - 8);
  expect(bottomMenuBox.x).toBeGreaterThanOrEqual(8);
  expect(bottomMenuBox.x + bottomMenuBox.width).toBeLessThanOrEqual(1280 - 8);
});

test('a busy account read retries, and an empty cache stays loading until its folder completes', async ({ page }) => {
  await desktopFixture(page, { accountFailures: 100, holdFiles: true });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Log Out', exact: true })).toBeVisible();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_workspace_account')).length).toBeGreaterThan(0);
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toHaveCount(0);
  await page.evaluate(() => { (window as any).__desktopTest.accountFailures = 0; });
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
  expect((await nativeCalls(page, 'cmd_workspace_account')).length).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect(page.getByLabel('Loading...', { exact: true })).toBeVisible();
  await expect(page.getByText('No files yet', { exact: true })).toHaveCount(0);
  await page.evaluate(() => (window as any).__desktopTest.releaseFiles());
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toHaveCount(0);
});

test('a delayed old-account folder result cannot replace the new account files', async ({ page }) => {
  await desktopFixture(page, { holdFiles: true });
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_get_files')).length).toBe(1);
  await page.evaluate(() => { (window as any).__desktopTest.owner = '202'; document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(async () => (await nativeCalls(page, 'cmd_get_files')).length).toBe(2);
  await expect(page.getByText('Work saved photo.jpg', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__desktopTest.completedFileRequests.map((request: any) => request.ownerId))).toEqual(['202']);
  await page.evaluate(() => (window as any).__desktopTest.releaseFiles());
  await expect.poll(() => page.evaluate(() => (window as any).__desktopTest.completedFileRequests.map((request: any) => request.ownerId))).toEqual(['202', '101']);
  // Let the completed old response and streamed event reach React and paint
  // before checking that neither restored the previous account's content.
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(page.getByText('Work saved photo.jpg', { exact: true })).toBeVisible();
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toHaveCount(0);
});

test('sign-out cancellation and failure preserve files; successful retry clears only Telegram credentials', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  const file = page.getByText('Holiday folder photo.jpg', { exact: true });
  await expect(file).toBeVisible({ timeout: 30_000 });
  const logout = page.getByRole('button', { name: 'Log Out', exact: true });
  await logout.click();
  await page.getByRole('dialog', { name: 'Sign Out' }).getByRole('button', { name: 'Cancel' }).click();
  expect(await nativeCalls(page, 'cmd_logout')).toHaveLength(0);
  await expect(file).toBeVisible();
  await page.evaluate(() => { (window as any).__desktopTest.logoutFails = true; });
  await logout.click();
  await page.getByRole('dialog', { name: 'Sign Out' }).getByRole('button', { name: 'Sign Out', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_logout')).length).toBe(1);
  await expect(page.getByRole('dialog', { name: 'Sign Out' })).toHaveCount(0);
  await expect(page.getByText('The operation could not be completed. Try again or review the related settings.', { exact: true })).toBeVisible();
  await expect(file).toBeVisible();
  expect(await nativeCalls(page, 'cmd_clear_api_hash')).toHaveLength(0);
  expect(await page.evaluate(() => (window as any).__desktopTest.stores['config.json'].api_id)).toBe('12345');
  await expect(page.getByText('Private native diagnostic', { exact: true })).toHaveCount(0);
  await page.evaluate(() => { (window as any).__desktopTest.logoutFails = false; });
  await logout.click();
  await page.getByRole('dialog', { name: 'Sign Out' }).getByRole('button', { name: 'Sign Out', exact: true }).click();
  await expect(file).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'QR-first secure sign in', exact: true })).toBeVisible();
  const stores = await page.evaluate(() => (window as any).__desktopTest.stores);
  expect(stores['config.json'].api_id).toBeUndefined();
  expect(stores['settings.json'].supporter_activation).toBe('preserve-existing-license');
});

test('sign-out tells the user when Telegram did not confirm that the session ended', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => { (window as any).__desktopTest.remoteSignOutUnconfirmed = true; });
  await page.getByRole('button', { name: 'Log Out', exact: true }).click();
  await page.getByRole('dialog', { name: 'Sign Out' }).getByRole('button', { name: 'Sign Out', exact: true }).click();
  // Local sign-out still completes; the warning explains how to end the session remotely.
  await expect(page.getByRole('heading', { name: 'QR-first secure sign in', exact: true })).toBeVisible();
  await expect(page.getByText('Signed out on this device, but Telegram did not confirm that the session was ended. Open Telegram → Settings → Devices and end it there.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__desktopTest.stores['config.json'].api_id)).toBeUndefined();
});

test('a confirmed sign-out shows no remote-session warning', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Log Out', exact: true }).click();
  await page.getByRole('dialog', { name: 'Sign Out' }).getByRole('button', { name: 'Sign Out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'QR-first secure sign in', exact: true })).toBeVisible();
  await expect(page.getByText(/Telegram did not confirm that the session was ended/)).toHaveCount(0);
});

test('settings persist across restart and a failed save can be retried from the application', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await openSettings(page);
  const ordered = page.getByRole('switch', { name: 'Strict upload order' });
  await expect(ordered).not.toBeChecked();
  await ordered.click();
  await expect(page.getByRole('group', { name: 'Concurrent Uploads', exact: true })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Concurrent Downloads', exact: true })).toBeVisible();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_transfer_set_limits')).at(-1)?.args.strictUploadOrder).toBe(true);
  const setting = page.getByRole('combobox', { name: 'Default video upload', exact: true });
  await setting.selectOption('media');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('desktop-e2e-stores')!)['settings.json'].settings.videoUploadMode)).toBe('media');
  await page.reload();
  await openSettings(page);
  await expect(setting).toHaveValue('media');
  await expect(ordered).toBeChecked();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_transfer_set_limits')).at(-1)?.args.strictUploadOrder).toBe(true);
  await ordered.click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_transfer_set_limits')).at(-1)?.args.strictUploadOrder).toBe(false);
  await expect(page.getByRole('group', { name: 'Concurrent Uploads', exact: true })).toBeVisible();
  await page.evaluate(() => { (window as any).__desktopTest.saveFails = true; });
  await setting.selectOption('file');
  await expect(page.getByRole('alert').getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
  await page.evaluate(() => { (window as any).__desktopTest.saveFails = false; });
  await page.getByRole('alert').getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByRole('alert').getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0);
  await page.reload();
  await openSettings(page);
  await expect(setting).toHaveValue('file');
});

test('keyboard folder navigation and grid image controls remain usable when dragging is disabled', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  const saved = page.getByRole('button', { name: 'Saved Messages', exact: true });
  await expect(saved).toBeEnabled();
  await saved.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Recents', exact: true }).click();
  await page.getByRole('button', { name: 'Switch to Grid', exact: true }).click();
  const card = page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true });
  await expect(card).toBeEnabled();
  await card.dblclick();
  await expect(page.getByRole('img', { name: 'Holiday folder photo.jpg', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(page.getByRole('button', { name: /Current zoom: 125%/ })).toBeVisible();
  await page.getByRole('button', { name: 'Fit image', exact: true }).click();
  await expect(page.getByRole('button', { name: /Current zoom: 100%/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toHaveCount(0);
});

test('current-account inventory updates refresh the open folder and foreign updates are ignored', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  const before = (await nativeCalls(page, 'cmd_get_files')).length;
  await page.evaluate(() => {
    const state = (window as any).__desktopTest;
    state.inventoryName = 'Edited in Telegram.jpg';
    state.emit('file-inventory-changed', { ownerId: '202', folderId: null });
  });
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  expect((await nativeCalls(page, 'cmd_get_files')).length).toBe(before);
  await page.evaluate(() => (window as any).__desktopTest.emit('file-inventory-changed', { ownerId: '101', folderId: null }));
  await expect(page.getByText('Edited in Telegram.jpg', { exact: true })).toBeVisible();
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toHaveCount(0);
  expect((await nativeCalls(page, 'cmd_get_files')).at(-1)?.args.forcePoll).toBe(true);
});

test('an expired inventory verification failure is shown instead of certifying cached rows', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const state = (window as any).__desktopTest;
    state.inventoryFailure = true;
    state.emit('file-inventory-changed', { ownerId: '101', folderId: null });
  });
  await expect(page.getByText('Error loading files', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    const state = (window as any).__desktopTest;
    state.inventoryFailure = false;
    state.emit('file-inventory-changed', { ownerId: '101', folderId: null });
  });
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
});

test('an open folder keeps its inventory observed without reloading files and follows account changes', async ({ page }) => {
  await page.clock.install();
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  const reads = (await nativeCalls(page, 'cmd_get_files')).length;
  await expect.poll(async () => (await nativeCalls(page, 'cmd_touch_file_inventory')).length).toBeGreaterThan(0);
  const before = (await nativeCalls(page, 'cmd_touch_file_inventory')).length;
  await page.clock.fastForward(61_000);
  await expect.poll(async () => (await nativeCalls(page, 'cmd_touch_file_inventory')).length).toBeGreaterThan(before);
  expect((await nativeCalls(page, 'cmd_get_files')).length).toBe(reads);
  await page.evaluate(() => { (window as any).__desktopTest.owner = '202'; document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.getByText('Work saved photo.jpg', { exact: true })).toBeVisible();
  const switched = (await nativeCalls(page, 'cmd_touch_file_inventory')).length;
  await page.clock.fastForward(61_000);
  await expect.poll(async () => (await nativeCalls(page, 'cmd_touch_file_inventory')).length).toBeGreaterThan(switched);
  const recent = (await nativeCalls(page, 'cmd_touch_file_inventory')).slice(switched);
  expect(recent.every(call => call.args.ownerId === '202' && call.args.folderId === null)).toBe(true);
});


test('a continuing inventory build retains rows and retries the same request until the snapshot completes', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  const before = (await nativeCalls(page, 'cmd_get_files')).length;
  await page.evaluate(() => {
    const state = (window as any).__desktopTest;
    state.inventoryName = 'Completed large inventory.jpg';
    state.inventoryBuilding = 1;
    state.emit('file-inventory-changed', { ownerId: '101', folderId: null });
  });
  await expect.poll(async () => (await nativeCalls(page, 'cmd_get_files')).length).toBeGreaterThan(before);
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  await expect(page.getByText('Error loading files', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Completed large inventory.jpg', { exact: true })).toBeVisible({ timeout: 10_000 });
  const calls = (await nativeCalls(page, 'cmd_get_files')).slice(before);
  expect(calls).toHaveLength(2);
  expect(calls[1].args.requestId).toBe(calls[0].args.requestId);
});


test('a visible folder renews observation after its inventory is evicted', async ({ page }) => {
  await page.clock.install();
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  const reads = (await nativeCalls(page, 'cmd_get_files')).length;
  await page.evaluate(() => {
    const state = (window as any).__desktopTest;
    state.inventoryPresent = false;
    state.inventoryName = 'Renamed after inventory eviction.jpg';
  });
  await page.clock.fastForward(61_000);
  await expect.poll(async () => (await nativeCalls(page, 'cmd_get_files')).length).toBeGreaterThan(reads);
  await expect(page.getByText('Renamed after inventory eviction.jpg', { exact: true })).toBeVisible();
});


test('vault locking withdraws decrypted partial rows and a rejected completion cannot restore them', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const state = (window as any).__desktopTest;
    state.protectedInterrupted = true;
    state.emit('file-inventory-changed', { ownerId: '101', folderId: null });
  });
  await expect(page.getByText('Private decrypted inventory name.pdf', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const state = (window as any).__desktopTest;
    state.vaultLocked = true;
    state.emit('vault-locked', {});
    state.releaseFiles();
  });
  await expect(page.getByText('Private decrypted inventory name.pdf', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(page.getByText('Private decrypted inventory name.pdf', { exact: true })).toHaveCount(0);
});


test('video cards request and display the shared thumbnail pipeline', async ({ page }) => {
  await desktopFixture(page, { video: true, settings: { viewMode: 'grid' } });
  await page.goto('/');
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect(page.getByText('Holiday saved video.mp4', { exact: true })).toBeVisible();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_get_thumbnail')).length).toBeGreaterThan(0);
  await expect(page.getByRole('img', { name: 'Holiday saved video.mp4', exact: true })).toBeVisible();
});


test('an account change discards a pending thumbnail from the previous account', async ({ page }) => {
  await desktopFixture(page, { video: true, holdThumbnails: true, settings: { viewMode: 'grid' } });
  await page.goto('/');
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_get_thumbnail')).length).toBeGreaterThan(0);
  await page.evaluate(() => { (window as any).__desktopTest.owner = '202'; document.dispatchEvent(new Event('visibilitychange')); });
  const image = page.getByRole('img', { name: 'Work saved video.mp4', exact: true });
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('src', /994488/);
  await page.evaluate(() => (window as any).__desktopTest.releaseThumbnails());
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(image).toHaveAttribute('src', /994488/);
  await expect(page.getByRole('img', { name: 'Holiday saved video.mp4', exact: true })).toHaveCount(0);
});

test('source replacement clears pending thumbnails even when the file name and size stay the same', async ({ page }) => {
  await desktopFixture(page, { video: true, holdThumbnails: true, settings: { viewMode: 'grid' } });
  await page.goto('/');
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_get_thumbnail')).length).toBeGreaterThan(0);
  await page.evaluate(() => {
    const state = (window as any).__desktopTest;
    state.holdThumbnails = false; state.thumbnailVersion = 1;
    state.emit('file-inventory-changed', { ownerId: '101', folderId: null });
  });
  const image = page.getByRole('img', { name: 'Holiday saved video.mp4', exact: true });
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('src', /bb8844/);
  await page.evaluate(() => (window as any).__desktopTest.releaseThumbnails());
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(image).toHaveAttribute('src', /bb8844/);
});

test('switching accounts closes an already displayed preview from the previous account', async ({ page }) => {
  await desktopFixture(page, { settings: { viewMode: 'grid' } });
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  await page.getByRole('group', { name: 'Holiday saved photo.jpg', exact: true }).hover();
  await page.getByRole('button', { name: 'Preview Holiday saved photo.jpg', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toBeVisible();
  await page.evaluate(() => { (window as any).__desktopTest.owner = '202'; document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.getByText('Work saved photo.jpg', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toHaveCount(0);
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toHaveCount(0);
});

test('global Drive search collects pages and shows offline index coverage and errors', async ({ page }) => {
  await desktopFixture(page); await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => { (window as any).__desktopTest.searchPageSize = 1; });
  await page.getByPlaceholder('Search files...').fill('Holiday');
  await page.getByRole('button', { name: 'Search filters', exact: true }).click();
  await page.getByLabel('Search scope').selectOption('all');
  await page.getByLabel('Protection', { exact: true }).selectOption('plain');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Show more files', exact: true }).click();
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'partial inventory' })).toContainText('Offline');
  expect((await nativeCalls(page, 'cmd_search_local')).some(call => call.args.query.offset === 1 && call.args.query.indexId === 'search-101')).toBe(true);
  expect(await nativeCalls(page, 'cmd_search_global')).toHaveLength(0);
  await page.evaluate(() => { const state=(window as any).__desktopTest;state.searchFails=true;state.emit('file-inventory-changed',{ownerId:'101'}); });
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toHaveCount(0);
  await expect(page.getByText('This operation could not finish. Refresh your library and retry.', { exact: true })).toBeVisible();
});

test('vault invalidation withdraws a pending global search result', async ({ page }) => {
  await desktopFixture(page); await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
  await page.evaluate(() => { (window as any).__desktopTest.searchHold = true; });
  await page.getByPlaceholder('Search files...').fill('Holiday');
  await page.getByRole('button', { name: 'Search filters', exact: true }).click();
  await page.getByLabel('Search scope').selectOption('all');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page,'cmd_search_local')).length).toBeGreaterThan(0);
  await page.evaluate(() => {const state=(window as any).__desktopTest;state.searchFails=true;state.emit('vault-locked',{});state.releaseSearch();});
  await expect(page.getByText('Holiday saved photo.jpg', { exact: true })).toHaveCount(0);
  await expect(page.getByText('This operation could not finish. Refresh your library and retry.', { exact: true })).toBeVisible();
});

test('facet-only Drive search waits for continuing inventory builds and refreshes on vault unlock', async ({ page }) => {
  await desktopFixture(page);await page.goto('/');await expect(page.getByText('Holiday folder photo.jpg',{exact:true})).toBeVisible();
  await page.evaluate(()=>{(window as any).__desktopTest.searchBuilding=1;});
  await page.getByRole('button',{name:'Search filters',exact:true}).click();await page.getByLabel('Search scope').selectOption('all');await page.getByLabel('File type').selectOption('image');await page.getByRole('button',{name:'Close',exact:true}).click();
  await expect(page.getByText('Holiday saved photo.jpg',{exact:true})).toBeVisible();
  expect((await nativeCalls(page,'cmd_search_local')).filter(call=>call.args.query.query==='').length).toBeGreaterThan(1);
  await page.evaluate(()=>{const state=(window as any).__desktopTest;state.searchFails=true;state.emit('vault-locked',{});});
  await expect(page.getByRole('alert').filter({hasText:'This operation could not finish'})).toBeVisible();
  await page.evaluate(()=>{const state=(window as any).__desktopTest;state.searchFails=false;state.emit('vault-unlocked',{});});
  await expect(page.getByText('Holiday saved photo.jpg',{exact:true})).toBeVisible();
});

test('duplicate message IDs in global search cannot enter ambiguous bulk selection', async ({ page }) => {
  await desktopFixture(page,{settings:{viewMode:'grid'}});await page.goto('/');await expect(page.getByText('Holiday folder photo.jpg',{exact:true})).toBeVisible();
  await page.evaluate(()=>{(window as any).__desktopTest.searchDuplicateIds=true;});
  await page.getByRole('button',{name:'Search filters',exact:true}).click();await page.getByLabel('Search scope').selectOption('all');await page.getByRole('button',{name:'Close',exact:true}).click();
  await expect(page.getByText('Holiday saved photo.jpg',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Select Holiday saved photo.jpg',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Select Holiday folder photo.jpg',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Delete Holiday saved photo.jpg',exact:true}).click();
  await page.getByRole('dialog',{name:'Delete File',exact:true}).getByRole('button',{name:'Delete',exact:true}).click();
  await expect.poll(async()=>(await nativeCalls(page,'cmd_delete_file')).length).toBe(1);
  expect((await nativeCalls(page,'cmd_delete_file'))[0].args).toMatchObject({messageId:42,folderId:null,ownerId:'101'});
});


test('changing the vault passphrase sends the current passphrase and clears both secrets', async ({ page }) => {
  await desktopFixture(page, { encryptionReady: true, vaultState: 'unlocked' });
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
  await openSettings(page);
  await page.getByRole('button', { name: 'Encryption', exact: true }).click();
  await page.locator('summary').filter({ hasText: 'Change Vault Passphrase' }).click();
  await page.getByPlaceholder('Current vault passphrase', { exact: true }).fill('synthetic current passphrase');
  await page.getByPlaceholder('New vault passphrase', { exact: true }).fill('synthetic replacement passphrase');
  await page.getByPlaceholder('Confirm passphrase', { exact: true }).fill('synthetic replacement passphrase');
  await page.getByRole('button', { name: 'Change Vault Passphrase', exact: true }).click();
  await expect.poll(() => nativeCalls(page, 'cmd_change_vault_passphrase')).toHaveLength(1);
  expect((await nativeCalls(page, 'cmd_change_vault_passphrase'))[0].args).toEqual({ currentPassphrase: 'synthetic current passphrase', newPassphrase: 'synthetic replacement passphrase' });
  await expect(page.getByPlaceholder('Current vault passphrase', { exact: true })).toHaveValue('');
  await expect(page.getByPlaceholder('New vault passphrase', { exact: true })).toHaveValue('');
});

test('SidebarItem cold-chunk shortcut/pointerdown guards, Group Editor CRUD/Escape/focus-return, folder-to-group drag, collapsed sidebar, BandwidthWidget, SyncStatusBadge, thumbnail fallback, and Smart Views', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  let releaseFolderMenuChunk!: () => void;
  const folderMenuGate = new Promise<void>(resolve => { releaseFolderMenuChunk = resolve; });
  let heldOnce = false;
  await page.route(/SidebarFolderMenu(\.tsx|-.*\.js)/, async (route) => {
    if (!heldOnce) {
      heldOnce = true;
      await folderMenuGate;
    }
    await route.continue();
  });

  await desktopFixture(page, {
    exerciseFolderMutations: true,
    syncStatus: { enabled: true, running: true, activePairs: 1, pendingOps: 2, conflicts: 0, lastError: null, pairs: [] },
    settings: { viewMode: 'grid' },
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('fixture-telegram-folders-101', JSON.stringify([
      { id: 9, name: 'Photos', group_id: 1 },
      { id: 10, name: 'Archive', group_id: null },
    ]));
    const groupsState = [{ id: 1, name: 'Work', color_hex: '#2aabee' }];
    let nextGroupId = 2;
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_groups') return [...groupsState];
      if (command === 'cmd_create_group') {
        const g = { id: nextGroupId++, name: args.name, color_hex: args.colorHex };
        groupsState.push(g);
        return g.id;
      }
      if (command === 'cmd_update_group') {
        const idx = groupsState.findIndex(g => g.id === args.groupId);
        if (idx !== -1) groupsState[idx] = { ...groupsState[idx], name: args.name, color_hex: args.colorHex };
        return true;
      }
      if (command === 'cmd_delete_group') {
        const idx = groupsState.findIndex(g => g.id === args.groupId);
        if (idx !== -1) groupsState.splice(idx, 1);
        return true;
      }
      if (command === 'cmd_assign_folder_to_group') {
        const key = 'fixture-telegram-folders-101';
        const remote = JSON.parse(sessionStorage.getItem(key) || '[]');
        sessionStorage.setItem(key, JSON.stringify(remote.map((f: any) => f.id === args.channelId ? { ...f, group_id: args.groupId } : f)));
        await origInvoke(command, args);
        return true;
      }
      if (command === 'cmd_toggle_folder_visibility') {
        await origInvoke(command, args);
        return { id: args.folderId, name: 'Photos', is_public: args.makePublic, username: args.makePublic ? 'photos_pub' : null };
      }
      if (command === 'cmd_export_folder_invite') {
        await origInvoke(command, args);
        return { link: 'https://t.me/+fixture_invite', is_public: true };
      }
      if (command === 'cmd_get_offline_files') return [];
      if (command === 'cmd_get_file_activity') {
        if (args.view === 'recents') {
          return Array.from({ length: 40 }, (_, i) => ({
            id: 200 + i,
            folder_id: 9,
            ownerId: '101',
            name: `Recent item ${i + 1}.txt`,
            size: 1024,
            mime_type: 'text/plain',
            file_ext: 'txt',
            created_at: '2026-09-07T12:00:00Z',
            encryption_state: 'plain',
          }));
        }
        if (args.view === 'favorites') {
          await new Promise(resolve => setTimeout(resolve, 25));
          return Array.from({ length: 25 }, (_, i) => ({
            id: 301 + i,
            folder_id: 9,
            ownerId: '101',
            name: `Fav_${String(i + 1).padStart(2, '0')}.jpg`,
            size: 1024,
            mime_type: 'image/jpeg',
            file_ext: 'jpg',
            created_at: '2026-09-07T12:00:00Z',
            encryption_state: 'plain',
          }));
        }
        return [];
      }
      if (command === 'cmd_get_thumbnail') {
        return 'data:image/png;base64,not-a-valid-image';
      }
      return origInvoke(command, args);
    };
  });
  await page.goto('/');

  const photosRow = page.locator('aside').getByRole('group', { name: 'Photos', exact: true });
  await expect(photosRow).toBeVisible({ timeout: 30_000 });
  await photosRow.getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();
  await page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  // 1. Cold-chunk SidebarItem Delete/F2 guard & outside pointerdown dismissal
  const folderTrigger = photosRow.getByRole('button', { name: 'Folder settings', exact: true });
  await folderTrigger.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Delete');
  await page.keyboard.press('F2');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Click outside while chunk is still pending -> cancels pending open
  await page.locator('[data-file-search]').click();
  releaseFolderMenuChunk();
  await page.waitForTimeout(100);
  await expect(page.locator('[role="menu"][data-open]')).toHaveCount(0);

  // 2. Group Editor Escape from color swatch and from input preserves file selection & restores focus; CRUD create/edit/delete
  const createGroupBtn = page.getByRole('button', { name: 'Create Group', exact: true });
  await createGroupBtn.click();
  const groupInput = page.getByRole('textbox', { name: 'New Group Name', exact: true });
  await expect(groupInput).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(groupInput).toHaveCount(0);
  await expect(createGroupBtn).toBeFocused();

  await createGroupBtn.click();
  const swatch = page.getByRole('button', { name: 'Theme Color: #10B981', exact: true });
  await swatch.focus();
  await page.keyboard.press('Escape');
  await expect(swatch).toHaveCount(0);
  await expect(createGroupBtn).toBeFocused();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  await createGroupBtn.click();
  await page.getByLabel('New Group Name', { exact: true }).fill('Media');
  await page.getByRole('button', { name: 'Theme Color: #10B981', exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const mediaTab = page.locator('aside').getByRole('button', { name: 'Media', exact: true });
  await expect(mediaTab).toBeVisible();

  await mediaTab.click();
  await page.getByRole('button', { name: 'Edit Group Name', exact: true }).click();
  await page.getByRole('textbox', { name: 'Edit Group Name', exact: true }).fill('Media 2');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('aside').getByRole('group', { name: 'Media 2', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit Group Name', exact: true }).click();
  await page.getByRole('button', { name: 'Delete Group', exact: true }).click();
  await expect(page.locator('aside').getByRole('group', { name: 'Media 2', exact: true })).toHaveCount(0);
  await expect(createGroupBtn).toBeFocused();
  await page.locator('aside').getByRole('button', { name: 'All', exact: true }).click();

  // 2b. Hide Groups -> Show Groups closes and clears stale Group Editor draft
  await createGroupBtn.click();
  await page.getByLabel('New Group Name', { exact: true }).fill('StaleDraft');
  await page.getByRole('button', { name: 'Hide Groups', exact: true }).click();
  await page.getByRole('button', { name: 'Show Groups', exact: true }).click();
  await expect(page.locator('[data-group-editor]')).toHaveCount(0);
  await createGroupBtn.click();
  await expect(page.getByRole('textbox', { name: 'New Group Name', exact: true })).toHaveValue('');
  await page.keyboard.press('Escape');

  // 2c. @dnd-kit keyboard DnD for GroupTab (Space -> ArrowRight -> Space) & SidebarItem (Space -> ArrowDown -> Space)
  await createGroupBtn.click();
  await page.getByLabel('New Group Name', { exact: true }).fill('Personal');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const personalTab = page.locator('aside').getByRole('button', { name: 'Personal', exact: true });
  await expect(personalTab).toBeVisible();
  const workGroupTab = page.locator('aside').getByRole('button', { name: 'Work', exact: true });
  await workGroupTab.focus();
  await page.keyboard.press('Space');
  await page.evaluate(() => new Promise(r => setTimeout(r, 20)));
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[role="status"]', { hasText: /moved over droppable area group-tab-(?!1\.)/ })).toBeVisible();
  await page.keyboard.press('Space');
  await expect.poll(async () => (await nativeCalls(page, 'cmd_update_group_order')).length).toBeGreaterThanOrEqual(1);
  // Clean up extra group before continuing
  await personalTab.click();
  await page.getByRole('button', { name: 'Edit Group Name', exact: true }).click();
  await page.getByRole('button', { name: 'Delete Group', exact: true }).click();
  await page.locator('aside').getByRole('button', { name: 'All', exact: true }).click();

  await photosRow.focus();
  await page.keyboard.press('Space');
  await page.evaluate(() => new Promise(r => setTimeout(r, 20)));
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[role="status"]', { hasText: /moved over droppable area folder-10/ })).toBeVisible();
  await page.keyboard.press('Space');
  await expect.poll(async () => (await nativeCalls(page, 'cmd_update_folder_order')).length).toBeGreaterThanOrEqual(1);

  // 3. Dragging Photos onto "All" tab is a no-op; dragging onto "Unassigned" and "Work" invokes cmd_assign_folder_to_group
  const photosBox = (await photosRow.boundingBox())!;
  const allTab = page.locator('aside').getByRole('button', { name: 'All', exact: true });
  const unassignedTab = page.locator('aside').getByRole('button', { name: 'Unassigned', exact: true });
  const workTab = page.locator('aside').getByRole('button', { name: 'Work', exact: true });
  const dragTo = async (target: ReturnType<typeof page.locator>) => {
    const box = (await target.boundingBox())!;
    await page.mouse.move(photosBox.x + 30, photosBox.y + photosBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(photosBox.x + 30, photosBox.y + photosBox.height / 2 - 14, { steps: 3 });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 });
    await page.mouse.up();
  };
  await dragTo(allTab);
  await page.waitForTimeout(120);
  expect(await nativeCalls(page, 'cmd_assign_folder_to_group')).toHaveLength(0);

  await dragTo(unassignedTab);
  await expect.poll(async () => (await nativeCalls(page, 'cmd_assign_folder_to_group')).length).toBe(1);
  expect((await nativeCalls(page, 'cmd_assign_folder_to_group'))[0].args).toEqual({ channelId: 9, groupId: null });

  await dragTo(workTab);
  await expect.poll(async () => (await nativeCalls(page, 'cmd_assign_folder_to_group')).length).toBe(2);
  expect((await nativeCalls(page, 'cmd_assign_folder_to_group'))[1].args).toEqual({ channelId: 9, groupId: 1 });

  // 3b. SidebarFolderMenu Move to group (Unassigned & Work), Make Public (keyboard Enter focus return), Copy Link, and GroupTab filtering
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await folderTrigger.focus();
  await page.keyboard.press('Enter');
  const folderMenu = page.locator('[role="menu"][data-open]');
  await expect(folderMenu).toBeVisible();
  const makePublicItem = folderMenu.getByRole('menuitem', { name: 'Make Public', exact: true });
  for (let i = 0; i < 6; i++) {
    if ((await makePublicItem.getAttribute('data-highlighted')) !== null) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(makePublicItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await nativeCalls(page, 'cmd_toggle_folder_visibility')).length).toBe(1);
  await expect(folderMenu).toHaveCount(0);
  await expect(folderTrigger).toBeFocused();

  // 3c. Keyboard contextmenu (0, 0) in expanded mode must anchor near SidebarItem, not top-left (0, 0)
  const expandedPhotosBox = (await photosRow.boundingBox())!;
  await photosRow.dispatchEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 });
  await expect(folderMenu).toBeVisible();
  const expandedCtxMenuBox = (await folderMenu.boundingBox())!;
  expect(expandedCtxMenuBox.x).toBeGreaterThanOrEqual(expandedPhotosBox.x + 16);
  expect(
    expandedCtxMenuBox.y >= expandedPhotosBox.y - 40
    || Math.abs(expandedCtxMenuBox.y + expandedCtxMenuBox.height - (expandedPhotosBox.y + expandedPhotosBox.height / 2)) <= 24,
  ).toBe(true);
  await page.keyboard.press('Escape');
  await expect(folderMenu).toHaveCount(0);

  await folderTrigger.click();
  await expect(folderMenu).toBeVisible();
  await folderMenu.getByRole('menuitem', { name: 'Copy Invite Link', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_export_folder_invite')).length).toBe(1);

  await folderTrigger.click();
  await expect(folderMenu).toBeVisible();
  await folderMenu.getByRole('menuitem', { name: 'Unassigned', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_assign_folder_to_group')).length).toBe(3);

  await folderTrigger.click();
  await expect(folderMenu).toBeVisible();
  await folderMenu.getByRole('menuitem', { name: 'Work', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'cmd_assign_folder_to_group')).length).toBe(4);

  // GroupTab filtering: Work shows Photos, hides Archive; All shows both
  await workTab.click();
  await expect(photosRow).toBeVisible();
  await expect(page.locator('aside').getByRole('group', { name: 'Archive', exact: true })).toHaveCount(0);
  await allTab.click();
  await expect(page.locator('aside').getByRole('group', { name: 'Archive', exact: true })).toBeVisible();

  // 4. BandwidthWidget & SyncStatusBadge 'syncing'
  await expect(page.getByText('Used this week:', { exact: false })).toBeVisible();
  const syncBadge = page.getByRole('button', { name: 'Folder Sync running', exact: true });
  await expect(syncBadge).toBeVisible();
  await expect(syncBadge.locator('svg.animate-spin')).toHaveCount(1);

  // 5. Collapse Sidebar / Expand Sidebar & collapsed right-click + keyboard contextmenu (0, 0) SidebarFolderMenu
  await page.getByRole('button', { name: 'Collapse Sidebar', exact: true }).click();
  await expect(page.locator('aside').first()).toHaveCSS('width', '52px');
  const collapsedPhotos = page.locator('aside').getByRole('button', { name: 'Photos', exact: true });
  const collapsedPhotosBox = (await collapsedPhotos.boundingBox())!;
  await collapsedPhotos.dispatchEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 });
  await expect(page.locator('[role="menu"][data-open]')).toBeVisible();
  const collapsedCtxMenuBox = (await page.locator('[role="menu"][data-open]').boundingBox())!;
  expect(collapsedCtxMenuBox.y).toBeGreaterThanOrEqual(collapsedPhotosBox.y - 40);
  await page.keyboard.press('Escape');
  await collapsedPhotos.click({ button: 'right' });
  await expect(page.locator('[role="menu"][data-open]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Expand Sidebar', exact: true }).click();
  await expect(page.locator('aside').first()).toHaveCSS('width', '240px');

  // 6. Smart Views: Recents scroll -> Favorites resets scrollTop & exercises broken thumbnail onError fallback;
  //    Offline files empty state avoids "This folder is empty" / "Upload File"; Duplicates shows partial insightSummary
  await page.locator('aside').getByRole('button', { name: 'Recents', exact: true }).click();
  const explorer = page.getByTestId('file-explorer');
  await expect(page.getByText('Recent item 1.txt', { exact: true })).toBeVisible();
  await explorer.evaluate(el => { el.scrollTop = 500; });
  await expect.poll(() => explorer.evaluate(el => el.scrollTop)).toBe(500);

  await page.locator('aside').getByRole('button', { name: 'Favorites', exact: true }).click();
  await expect(page.getByText('Fav_01.jpg', { exact: true })).toBeVisible();
  await expect.poll(() => explorer.evaluate(el => el.scrollTop)).toBe(0);
  await expect(page.locator('img[alt="Fav_01.jpg"]')).toHaveCount(0);

  await page.locator('aside').getByRole('button', { name: 'Offline files', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'This folder is empty', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Upload File', exact: true })).toHaveCount(0);

  for (const insightName of ['Pinned', 'Large files', 'Old files', 'Duplicates'] as const) {
    await page.locator('aside').getByRole('button', { name: insightName, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: insightName, exact: true })).toBeVisible();
  }
  await expect(page.getByText(/partial inventory/)).toBeVisible();
});

test('SidebarFolderMenu reopen restores focus, Sidebar rotates chevrons in RTL, and orphaned activeGroupId resets on sync', async ({ page }) => {
  await desktopFixture(page, { exerciseFolderMutations: true });
  await page.addInitScript(() => {
    sessionStorage.setItem('fixture-telegram-folders-101', JSON.stringify([
      { id: 9, name: 'Photos', group_id: 1 },
      { id: 10, name: 'Archive', group_id: null },
    ]));
    (window as any).__groupsList = [{ id: 1, name: 'Work', color_hex: '#2aabee' }];
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_groups') return (window as any).__groupsList;
      return origInvoke(command, args);
    };
  });
  await page.goto('/');

  const photosRow = page.locator('aside').getByRole('group', { name: 'Photos', exact: true });
  await expect(photosRow).toBeVisible();
  const trigger = photosRow.getByRole('button', { name: 'Folder settings', exact: true });
  const openMenu = page.locator('[role="menu"][data-open]');

  // A-02: outside-press dismiss -> reopen via keyboard -> Escape restores focus to 3-dot trigger
  await trigger.click();
  await expect(openMenu).toBeVisible();
  await page.locator('[data-file-search]').click();
  await expect(openMenu).toHaveCount(0);

  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // A-02: Rename -> Cancel -> reopen via Enter -> Escape restores focus to 3-dot trigger
  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  await openMenu.getByRole('menuitem', { name: 'Rename', exact: true }).click();
  const renameDialog = page.getByRole('dialog', { name: 'Rename Folder', exact: true });
  await expect(renameDialog).toBeVisible();
  await renameDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(renameDialog).toHaveCount(0);
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // A-04: Select Work group tab -> remove Work group -> Sync resets activeGroupId to All with folders visible
  const workTab = page.locator('aside').getByRole('button', { name: 'Work', exact: true });
  await workTab.click();
  await expect(page.locator('aside').getByRole('group', { name: 'Archive', exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    (window as any).__desktopTest.folderServiceOnline = true;
    (window as any).__groupsList = [];
  });
  await page.getByRole('button', { name: 'Sync', exact: true }).click();
  await expect(page.locator('aside').getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('aside').getByRole('group', { name: 'Archive', exact: true })).toBeVisible();

  // A-03: Sidebar collapse/expand chevrons rotate 180deg in RTL
  await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
  const collapseBtn = page.getByRole('button', { name: 'Collapse Sidebar', exact: true });
  await expect(collapseBtn.locator('svg')).toHaveClass(/rtl:rotate-180/);
  expect(await collapseBtn.locator('svg').evaluate(el => getComputedStyle(el).rotate)).toBe('180deg');
  await collapseBtn.click();
  const expandBtn = page.getByRole('button', { name: 'Expand Sidebar', exact: true });
  await expect(expandBtn.locator('svg')).toHaveClass(/rtl:rotate-180/);
  expect(await expandBtn.locator('svg').evaluate(el => getComputedStyle(el).rotate)).toBe('180deg');
});

test('DesktopDashboard shows recovered-session toast once, EmptyState Upload File triggers upload, and LazyFeatureBoundary recovers desktop Settings chunk error', async ({ page }) => {
  await desktopFixture(page, { pickedUploadPaths: [] });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-seeded-recovery')) {
      sessionStorage.setItem('e2e-seeded-recovery', '1');
      sessionStorage.setItem('telegram-drive-recovered-session', 'true');
    }
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_files') {
        const result = { ownerId: args.ownerId, folderId: args.folderId, requestId: args.requestId, files: [] };
        (window as any).__desktopTest.emit('folder-load-chunk', result);
        return { ...result, complete: true };
      }
      return origInvoke(command, args);
    };
  });
  await page.route('**/SettingsModal*', route => route.abort());

  await page.goto('/');
  await expect(page.getByText('We recovered your session — transfers are still queued.', { exact: true })).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => sessionStorage.getItem('telegram-drive-recovered-session'))).toBeNull();

  // F-08: EmptyState Upload File CTA invokes upload dialog
  await page.locator('aside').getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'This folder is empty', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Upload File', exact: true }).click();
  await expect.poll(async () => (await nativeCalls(page, 'plugin:dialog|open')).length).toBe(1);

  // F-08: LazyFeatureBoundary desktop SettingsModal chunk failure renders role="alert" and Retry reloads cleanly
  await openSettings(page);
  const alertFallback = page.getByRole('alert').filter({ hasText: 'The operation could not be completed. Try again or review the related settings.' });
  await expect(alertFallback).toBeVisible();
  await page.unroute('**/SettingsModal*');
  await alertFallback.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Preferences', exact: true })).toBeVisible({ timeout: 15_000 });
  await openSettings(page);
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true })).toBeVisible();
});
