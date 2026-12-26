import {expect,test,type Page} from '@playwright/test';
import axe from 'axe-core';
import {desktopFixture,nativeCalls,openSettings} from './desktop-fixture';

async function audit(page:Page,context:string|null='[role="dialog"][aria-modal="true"]') {
  await page.evaluate(async()=>{
    await Promise.allSettled(document.getAnimations().filter(animation=>Number.isFinite(animation.effect?.getComputedTiming().endTime)).map(animation=>animation.finished));
  });
  await page.addScriptTag({content:axe.source});
  return page.evaluate(async target=> {
    const result=await (window as any).axe.run(target ?? document);
    return result.violations.map((violation:any)=>({id:violation.id,nodes:violation.nodes.map((node:any)=>({target:node.target,html:node.html,failureSummary:node.failureSummary}))}));
  },context);
}

async function encryption(page:Page) {
  await openSettings(page);
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Encryption',exact:true}).click();
  await expect(dialog.getByText('Protect Filenames & Metadata',{exact:true})).toBeVisible();
  return dialog;
}

test('all twelve Settings tabs and expanded network controls pass axe',async ({page})=>{
  test.setTimeout(120_000);
  await desktopFixture(page,{encryptionReady:true,vaultState:'unlocked',networkEnabled:true,settings:{autoUpdate:false,proxyEnabled:true,vpnEnabled:true,bandwidth_schedule:true}});
  await page.goto('/');await openSettings(page);
  const dialog=page.getByRole('dialog');
  const findings:{tab:string;violations:unknown}[]=[];
  for(const tab of ['General','Themes','Privacy','Encryption','Folder Sync','Sharing','Advanced','Lifetime license purchased','About']) {
    await dialog.getByRole('button',{name:tab,exact:true}).click();
    await expect(dialog.locator('#settings-dialog-title + p')).toHaveText(tab);
    await page.waitForTimeout(180); // Outgoing tab animation must finish before inspecting the active view.
    findings.push({tab,violations:await audit(page)});
  }
  for(const tab of ['WebDAV','Proxy','VPN & network','REST API']) {
    await dialog.getByRole('button',{name:'Advanced',exact:true}).click();
    await dialog.getByRole('button',{name:new RegExp(`^${tab}`)}).click();
    await page.waitForTimeout(180);
    findings.push({tab,violations:await audit(page)});
  }
  expect(findings.filter(result=>(result.violations as any[]).length>0)).toEqual([]);
});

test('encryption switches expose their state and support keyboard activation',async ({page})=>{
  await desktopFixture(page,{encryptionReady:true,vaultState:'unlocked'});await page.goto('/');
  const dialog=await encryption(page);
  for(const name of ['Protect Filenames & Metadata','Lock on Sleep/Background']) {
    const toggle=dialog.getByRole('switch',{name,exact:true});
    await expect(toggle).toBeVisible();
    const before=await toggle.getAttribute('aria-checked');
    expect(['true','false']).toContain(before);
    await toggle.focus();await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-checked',before==='true'?'false':'true');
    await page.keyboard.press('Enter');await expect(toggle).toHaveAttribute('aria-checked',before!);
  }
  expect((await nativeCalls(page,'cmd_update_encryption_settings')).length).toBeGreaterThan(1);
});

for(const vaultState of ['none','locked'] as const) test(`vault ${vaultState} password visibility is named and keyboard operable`,async ({page})=>{
  await desktopFixture(page,{encryptionReady:true,vaultState});await page.goto('/');
  const dialog=await encryption(page);
  const password=dialog.getByPlaceholder('Vault passphrase (min 8 characters)',{exact:true});
  await password.fill('fixture-passphrase');await expect(password).toHaveAttribute('type','password');
  const show=dialog.getByRole('button',{name:'Show passphrase',exact:true});
  await expect(show).toBeVisible();await show.focus();await page.keyboard.press('Enter');
  await expect(password).toHaveAttribute('type','text');
  await dialog.getByRole('button',{name:'Hide passphrase',exact:true}).press('Space');
  await expect(password).toHaveAttribute('type','password');
  expect(await audit(page)).toEqual([]);
});

test('populated Transfer Center actions and states pass axe through the native event boundary',async ({page})=>{
  await desktopFixture(page,{populatedTransfers:true});await page.goto('/');
  const center=page.getByRole('complementary',{name:'Transfer activity',exact:true});
  await expect(center).toContainText('Fixture download.bin');
  expect(await audit(page,'aside[aria-label="Transfer activity"]')).toEqual([]);
  const sections=center.locator('section');
  await sections.filter({hasText:'Fixture download.bin'}).getByRole('button',{name:'Pause Downloads',exact:true}).click();
  await expect(sections.filter({hasText:'Fixture download.bin'})).toContainText('Paused');
  await sections.filter({hasText:'Fixture download.bin'}).getByRole('button',{name:'Resume Downloads',exact:true}).click();
  await expect(sections.filter({hasText:'Fixture download.bin'})).toContainText('Downloading');
  await center.getByRole('button',{name:'Retry this file: Fixture retry.bin',exact:true}).click();
  await expect.poll(async()=> (await nativeCalls(page,'cmd_transfer_retry')).length).toBe(1);
  await center.getByRole('button',{name:'Cancel Fixture download.bin',exact:true}).click();
  await expect(center).toContainText('Cancelled');
  expect(await audit(page,'aside[aria-label="Transfer activity"]')).toEqual([]);
  await sections.filter({hasText:'Fixture download.bin'}).getByRole('button',{name:'Clear',exact:true}).click();
  await expect(center).not.toContainText('Fixture finished.bin');
});

test('TV directional navigation reaches scrollable content and stays within an open dialog',async ({page})=>{
  await desktopFixture(page,{encryptionReady:true,vaultState:'unlocked'});
  await page.goto('/?a11y-fixture=tv');
  const top=page.getByRole('button',{name:'Top item',exact:true});await expect(top).toBeVisible();
  await top.focus();await page.keyboard.press('ArrowDown');
  const below=page.getByRole('button',{name:'Below fold',exact:true});
  await expect(below).toBeFocused();await expect(below).toBeInViewport();
  expect(await page.getByTestId('tv-scroll-region').evaluate(element=>element.scrollTop)).toBeGreaterThan(0);
  const open=page.getByRole('button',{name:'Open settings',exact:true});await open.click();
  const dialog=page.getByRole('dialog',{name:'Settings',exact:true});await expect(dialog).toBeVisible();
  await dialog.getByRole('button',{name:'Close',exact:true}).focus();
  for(const key of ['ArrowDown','ArrowLeft','ArrowUp','ArrowRight']) {
    await page.keyboard.press(key);
    expect(await dialog.evaluate(element=>element.contains(document.activeElement))).toBe(true);
  }
  // Directional navigation may land on a native select; Escape first leaves
  // native editing there. Focus Close to exercise the dialog-level dismissal.
  await dialog.getByRole('button',{name:'Close',exact:true}).focus();
  await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(open).toBeFocused();
});

test('TV native fields retain caret, number and selection arrow behavior',async ({page})=>{
  await desktopFixture(page);await page.goto('/?a11y-fixture=tv');
  const text=page.getByRole('textbox',{name:'Text input',exact:true});await text.fill('abc');await text.press('End');await text.press('ArrowLeft');
  await expect(text).toBeFocused();expect(await text.evaluate(element=>(element as HTMLInputElement).selectionStart)).toBe(2);
  const number=page.getByRole('spinbutton',{name:'Number input',exact:true});await number.fill('1');await number.press('ArrowUp');await expect(number).toBeFocused();await expect(number).toHaveValue('2');
  // The identical control establishes Chromium's native keyboard sequence.
  // ArrowDown opens this host's picker; type-ahead selects and Enter commits.
  for(const mode of ['tv-control','tv']) {
    await page.goto(`/?a11y-fixture=${mode}`);
    const select=page.getByRole('combobox',{name:'Native choice',exact:true});
    await select.evaluate(element=>{
      (window as any).__nativeArrowCancelled=[];
      element.addEventListener('keydown',event=>{
        if((event as KeyboardEvent).key==='ArrowDown')(window as any).__nativeArrowCancelled.push(event.defaultPrevented);
      });
    });
    await select.focus();await select.press('ArrowDown');await select.press('s');await select.press('Enter');
    await expect(select).toBeFocused();await expect(select).toHaveValue('b');
    expect(await page.evaluate(()=>(window as any).__nativeArrowCancelled)).toEqual([false]);
  }
});

test('vault creation, recovery drill, lock and unlock remain keyboard accessible',async ({page})=>{
  await desktopFixture(page,{encryptionReady:true,vaultState:'none'});await page.goto('/');
  const dialog=await encryption(page);
  await dialog.getByPlaceholder('Vault passphrase (min 8 characters)',{exact:true}).fill('fixture-original');
  await dialog.getByPlaceholder('Confirm passphrase',{exact:true}).fill('fixture-original');
  await dialog.getByRole('checkbox',{name:/I understand that I am responsible/}).check();
  expect(await audit(page)).toEqual([]);
  await dialog.getByRole('button',{name:'Create Vault',exact:true}).press('Enter');
  await expect(dialog.getByRole('heading',{name:'Required recovery drill',exact:true})).toBeVisible();
  await dialog.getByLabel('Recovery bundle passphrase',{exact:true}).fill('fixture-recovery');
  await dialog.getByRole('button',{name:'Create recovery bundle',exact:true}).press('Enter');
  await expect(dialog.getByLabel('Generated recovery bundle')).toHaveValue('controlled-recovery-bundle');
  expect(await audit(page)).toEqual([]);
  await dialog.getByRole('checkbox',{name:'I saved this bundle somewhere separate from this device.',exact:true}).check();
  await dialog.getByRole('button',{name:'Continue to restore test',exact:true}).press('Enter');
  await dialog.getByLabel('Recovery bundle to verify',{exact:true}).fill('controlled-recovery-bundle');
  await dialog.getByLabel('Recovery verification passphrase',{exact:true}).fill('fixture-recovery');
  await dialog.getByRole('button',{name:'Verify and finish setup',exact:true}).press('Enter');
  await expect(dialog.getByRole('heading',{name:'Required recovery drill',exact:true})).toHaveCount(0);
  expect((await nativeCalls(page,'cmd_verify_vault_recovery')).length).toBe(1);
  await dialog.getByRole('button',{name:'Lock Vault Now',exact:true}).press('Enter');
  await expect(dialog.getByRole('button',{name:'Unlock Vault',exact:true})).toBeVisible();
  await dialog.getByPlaceholder('Vault passphrase (min 8 characters)',{exact:true}).fill('fixture-original');
  await dialog.getByRole('button',{name:'Unlock Vault',exact:true}).press('Enter');
  await expect(dialog.getByRole('button',{name:'Lock Vault Now',exact:true})).toBeVisible();
  expect(await audit(page)).toEqual([]);
});

test('Escape closes only the current encryption explanation and restores focus to its opener',async ({page})=>{
  await desktopFixture(page,{encryptionReady:true,vaultState:'unlocked'});await page.goto('/');
  const settings=await encryption(page);
  const opener=settings.getByRole('button',{name:/Protection How it works/});await opener.click();
  const explanation=page.getByRole('dialog',{name:'How file protection works',exact:true});await expect(explanation).toBeVisible();
  expect(await audit(page,'[aria-labelledby="protection-info-title"]')).toEqual([]);
  await explanation.getByRole('button',{name:'Understood',exact:true}).focus();
  await page.keyboard.press('Tab');expect(await explanation.evaluate(element=>element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');await expect(explanation).toHaveCount(0);
  await expect(settings).toBeVisible();await expect(opener).toBeFocused();
});

test('a recovery-import confirmation can be cancelled with Escape without closing Settings or importing keys',async ({page})=>{
  await desktopFixture(page,{encryptionReady:true,vaultState:'unlocked',settings:{vaultRecoveryDrillCompleted:true,vaultRecoveryDrillVaultId:'fixture-vault'}});await page.goto('/');
  const settings=await encryption(page);
  await settings.getByRole('button',{name:'Import Recovery Bundle',exact:true}).click();
  await settings.getByPlaceholder('Paste recovery bundle...', {exact:true}).fill('controlled-recovery-bundle');
  await settings.getByPlaceholder('Recovery passphrase',{exact:true}).fill('fixture-recovery');
  const opener=settings.getByRole('button',{name:'Import',exact:true});await opener.click();
  const confirm=page.getByRole('dialog',{name:'Import Recovery Bundle',exact:true});await expect(confirm).toBeVisible();
  expect(await audit(page,'[aria-labelledby="confirm-dialog-title"]')).toEqual([]);
  await page.keyboard.press('Escape');await expect(confirm).toHaveCount(0);
  await expect(settings).toBeVisible();await expect(opener).toBeFocused();
  expect(await nativeCalls(page,'cmd_import_vault_recovery')).toEqual([]);
});

test('TV Escape exits native field editing and arrows can leave the field without Tab',async ({page})=>{
  await desktopFixture(page,{encryptionReady:true,vaultState:'unlocked'});await page.goto('/?a11y-fixture=tv');
  for(const name of ['Edge number','Fixed edge number']) {
    const edge=page.getByRole('spinbutton',{name,exact:true});
    await edge.focus();await edge.press('Escape');await edge.press('ArrowUp');
    await expect(edge).toBeFocused();await expect(edge).toHaveValue('1');
  }
  const text=page.getByRole('textbox',{name:'Text input',exact:true});
  await page.getByRole('button',{name:'Open settings',exact:true}).focus();await page.keyboard.press('ArrowDown');
  await expect(text).toBeFocused();
  await text.press('End');await text.press('ArrowLeft');expect(await text.evaluate(element=>(element as HTMLInputElement).selectionStart)).toBe(2);
  await text.press('Escape');await text.press('ArrowRight');
  const number=page.getByRole('spinbutton',{name:'Number input',exact:true});await expect(number).toBeFocused();
  await number.press('ArrowUp');await expect(number).toHaveValue('2');
  await number.press('Escape');await number.press('Enter');await number.press('ArrowUp');await expect(number).toHaveValue('3');
  await number.press('Escape');await number.press('ArrowRight');
  const select=page.getByRole('combobox',{name:'Native choice',exact:true});await expect(select).toBeFocused();
  // Type-ahead has already selected the value. Enter can open a native picker
  // on Linux Chromium, which consumes Escape before the field handler sees it.
  await select.press('ArrowDown');await select.press('s');await expect(select).toHaveValue('b');
  await select.press('Escape');await select.press('ArrowDown');
  await expect(number).toBeFocused();
  await number.press('Escape');await number.press('Tab');await page.keyboard.press('Shift+Tab');
  await expect(number).toBeFocused();
  const previous=Number(await number.inputValue());await number.press('ArrowUp');await expect(number).toHaveValue(String(previous+1));
  await number.press('Escape');await number.evaluate(element=>(element as HTMLElement).blur());await number.focus();
  await number.press('ArrowUp');await expect(number).toHaveValue(String(previous+2));
  await page.getByRole('button',{name:'Open settings',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Settings',exact:true});
  await dialog.getByRole('button',{name:'Encryption',exact:true}).click();
  const protection=dialog.getByRole('combobox').first();await protection.focus();
  await page.keyboard.down('Escape');await expect(dialog).toBeVisible();
  await page.keyboard.down('Escape');await page.waitForTimeout(250);await expect(dialog).toBeVisible();await page.keyboard.up('Escape');
  await page.keyboard.press('Escape');await expect(dialog).toBeHidden();
  await page.getByRole('button',{name:'Open settings',exact:true}).click();
  await dialog.getByRole('button',{name:'Encryption',exact:true}).click();
  await protection.focus();await protection.press('Escape');await protection.press('ArrowDown');
  await expect(protection).not.toBeFocused();expect(await dialog.evaluate(element=>element.contains(document.activeElement))).toBe(true);
  await dialog.getByRole('button',{name:'Close',exact:true}).press('Escape');await expect(dialog).toBeHidden();
});

test('MoveToFolderModal and RenameFolderModal synchronously trap rapid back-to-back Tab and Shift+Tab without touching FocusGuard or #root', async ({ page }) => {
  await desktopFixture(page, { exerciseFolderMutations: true });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('fixture-telegram-folders-101')) {
      sessionStorage.setItem(
        'fixture-telegram-folders-101',
        JSON.stringify([
          { id: 9, name: 'Photos' },
          { id: 10, name: 'Documents' },
        ]),
      );
    }
  });
  await page.goto('/');

  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('group', { name: 'Documents', exact: true })).toBeVisible();

  const sidebar = page.locator('aside').first();
  const sidebarWidthBefore = (await sidebar.boundingBox())!.width;
  expect(sidebarWidthBefore).toBe(240);

  const exerciseRapidFocusTrap = async (
    dialog: ReturnType<Page['getByRole']>,
    startControl: ReturnType<Page['getByRole']>,
    expectedTabbableCount: number,
  ) => {
    const cycles = 5;
    const presses = expectedTabbableCount * cycles;

    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect.poll(() => dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);

    await startControl.focus();
    await expect(startControl).toBeFocused();

    // Record every synchronous focusin transition across the rapid bursts so
    // transient FocusGuard or #root escapes are caught regardless of CI frame timing.
    await page.evaluate(() => {
      const violations: Array<{ tag: string; inDialog: boolean; inRoot: boolean; isFocusGuard: boolean; label: string }> = [];
      const onFocusIn = (event: FocusEvent) => {
        const target = event.target as HTMLElement | null;
        if (!target) return;
        const inDialog = Boolean(target.closest('[role="dialog"]'));
        const inRoot = Boolean(target.closest('#root'));
        const isFocusGuard = target.hasAttribute('data-base-ui-focus-guard');
        if (!inDialog || inRoot || isFocusGuard) {
          violations.push({
            tag: target.tagName,
            inDialog,
            inRoot,
            isFocusGuard,
            label: (target.getAttribute('aria-label') || target.getAttribute('title') || target.textContent || '').trim().slice(0, 60),
          });
        }
      };
      (window as any).__focusTrapViolations = violations;
      (window as any).__stopFocusTrapSpy = () => document.removeEventListener('focusin', onFocusIn, true);
      document.addEventListener('focusin', onFocusIn, true);
    });

    try {
      for (const direction of ['Tab', 'Shift+Tab'] as const) {
        for (let i = 0; i < presses; i++) {
          await page.keyboard.press(direction);
          const state = await dialog.evaluate(el => {
            const active = document.activeElement as HTMLElement | null;
            return {
              inDialog: Boolean(active && el.contains(active)),
              inRoot: Boolean(active?.closest('#root')),
              isFocusGuard: Boolean(active?.hasAttribute('data-base-ui-focus-guard')),
            };
          });
          expect(state, `${direction} step ${i}`).toEqual({
            inDialog: true,
            inRoot: false,
            isFocusGuard: false,
          });
        }
        await expect(startControl).toBeFocused();
      }
    } finally {
      const violations = await page.evaluate(() => {
        (window as any).__stopFocusTrapSpy?.();
        return (window as any).__focusTrapViolations ?? [];
      });
      expect(violations, 'Focus must never land on FocusGuard, body, or #root during rapid Tab/Shift+Tab').toEqual([]);
    }
  };

  // 1. MoveToFolderModal: 3 tabbable controls (Close, Saved Messages, Documents)
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();
  const moveToButton = page.getByRole('button', { name: 'Move to...', exact: true });
  await moveToButton.focus();
  await page.keyboard.press('Enter');

  const moveDialog = page.getByRole('dialog', { name: 'Move "Holiday folder photo.jpg" to Folder', exact: true });
  const moveClose = moveDialog.getByRole('button', { name: 'Close', exact: true });
  await exerciseRapidFocusTrap(moveDialog, moveClose, 3);

  // Pressing Enter on the deterministically wrapped Close button dismisses only the modal
  // and must not activate background #root controls such as Collapse Sidebar.
  await page.keyboard.press('Enter');
  await expect(moveDialog).toHaveCount(0);
  await expect(moveToButton).toBeFocused();
  expect((await sidebar.boundingBox())!.width).toBe(sidebarWidthBefore);
  expect(await nativeCalls(page, 'cmd_move_files')).toHaveLength(0);

  // 2. RenameFolderModal: 3 enabled tabbable controls when unchanged (Close, Folder name, Cancel)
  const folderSettings = page.getByRole('group', { name: 'Photos', exact: true }).getByRole('button', { name: 'Folder settings', exact: true });
  await folderSettings.click();
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();

  const renameDialog = page.getByRole('dialog', { name: 'Rename Folder', exact: true });
  const nameField = renameDialog.getByRole('textbox', { name: 'Folder name', exact: true });
  await expect(nameField).toBeFocused();
  const renameCancel = renameDialog.getByRole('button', { name: 'Cancel', exact: true });
  await exerciseRapidFocusTrap(renameDialog, renameCancel, 3);

  await page.keyboard.press('Enter');
  await expect(renameDialog).toHaveCount(0);
  expect((await sidebar.boundingBox())!.width).toBe(sidebarWidthBefore);
  expect(await nativeCalls(page, 'cmd_rename_folder')).toHaveLength(0);
});

test('light mode file card actions, cached quality badges in grid and list, and open ContextMenu pass axe contrast', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await desktopFixture(page, { video: true, settings: { viewMode: 'grid' } });
  await page.addInitScript(() => {
    localStorage.setItem('theme-preference', 'light');
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_cached_variants') {
        return [{ quality: '720p', available: true }];
      }
      return origInvoke(command, args);
    };
  });
  await page.goto('/');

  await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
  const videoCard = page.getByRole('group', { name: 'Holiday folder video.mp4', exact: true });
  await expect(videoCard).toBeVisible({ timeout: 30_000 });
  await expect(videoCard.getByText('720p', { exact: true })).toBeVisible();

  await videoCard.hover();
  const actionsPill = videoCard.locator('.file-card-actions');
  await expect.poll(() => actionsPill.evaluate(el => getComputedStyle(el).opacity)).toBe('1');
  expect(await audit(page, '[data-testid="file-explorer"]')).toEqual([]);

  await page.getByRole('button', { name: 'Switch to List', exact: true }).click();
  const videoRow = page.getByRole('group', { name: 'Holiday folder video.mp4', exact: true });
  await expect(videoRow).toBeVisible();
  await expect(videoRow.getByText('720p', { exact: true })).toBeVisible();
  expect(await audit(page, '[data-testid="file-explorer"]')).toEqual([]);

  await videoRow.click({ button: 'right' });
  const openMenu = page.locator('[role="menu"][data-open]');
  await expect(openMenu).toBeVisible();
  expect(await audit(page, '[role="menu"][data-open]')).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} mode bright #ffffff thumbnail FileCard passes >= 4.5:1 rendered-pixel contrast across title, size, VideoMetaBadge, and 720p badge`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await desktopFixture(page, { video: true, settings: { viewMode: 'grid' } });
    await page.addInitScript(selectedTheme => {
      localStorage.setItem('theme-preference', selectedTheme);
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      const whiteThumbnail = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#ffffff"/></svg>')}`;
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'cmd_get_thumbnail') {
          return whiteThumbnail;
        }
        if (command === 'cmd_get_cached_variants') {
          return [{ quality: '720p', available: true }];
        }
        if (command === 'cmd_get_video_metadata') {
          return {
            duration_secs: 65,
            video_codec: 'h264',
            has_audio: true,
            track_count: 2,
            width: 1280,
            height: 720,
          };
        }
        return origInvoke(command, args);
      };
    }, theme);
    await page.goto('/');

    await expect(page.locator('html')).toHaveClass(new RegExp(`(^| )${theme}( |$)`));
    const videoCard = page.getByRole('group', { name: 'Holiday folder video.mp4', exact: true });
    await expect(videoCard).toBeVisible({ timeout: 30_000 });

    const img = videoCard.locator('img');
    await expect(img).toBeVisible();
    await expect
      .poll(() =>
        img.evaluate(
          (el: HTMLImageElement) =>
            el.complete && el.naturalWidth > 0 && getComputedStyle(el).opacity === '1',
        ),
      )
      .toBe(true);

    await expect(videoCard.getByText('1:05', { exact: true })).toBeVisible();
    await expect(videoCard.getByText('1280×720', { exact: true })).toBeVisible();
    await expect(videoCard.getByText('720p', { exact: true })).toBeVisible();
    await videoCard.scrollIntoViewIfNeeded();

    // Sample rendered pixels from the actual browser-composited card PNG so
    // axe-core's bgGradient incomplete blind spot cannot mask scrim/badge failures.
    const pngBase64 = (await videoCard.screenshot({ animations: 'disabled' })).toString('base64');
    const results = await videoCard.evaluate(async (card, base64) => {
      const screenshot = new Image();
      screenshot.src = `data:image/png;base64,${base64}`;
      await screenshot.decode();

      const bitmap = document.createElement('canvas');
      bitmap.width = screenshot.naturalWidth;
      bitmap.height = screenshot.naturalHeight;
      const bitmapCtx = bitmap.getContext('2d')!;
      bitmapCtx.drawImage(screenshot, 0, 0);

      const colorCanvas = document.createElement('canvas');
      colorCanvas.width = 1;
      colorCanvas.height = 1;
      const colorCtx = colorCanvas.getContext('2d')!;
      const parseColor = (cssColor: string) => {
        colorCtx.clearRect(0, 0, 1, 1);
        colorCtx.fillStyle = cssColor;
        colorCtx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = colorCtx.getImageData(0, 0, 1, 1).data;
        return [r / 255, g / 255, b / 255, a / 255] as const;
      };

      const luminance = (rgb: readonly [number, number, number]) =>
        rgb
          .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
          .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);

      const contrastRatio = (fg: readonly [number, number, number], bg: readonly [number, number, number]) => {
        const l1 = luminance(fg);
        const l2 = luminance(bg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };

      const cardRect = card.getBoundingClientRect();
      const scaleX = bitmap.width / cardRect.width;
      const scaleY = bitmap.height / cardRect.height;
      const samplePixel = (clientX: number, clientY: number) => {
        const px = Math.min(bitmap.width - 1, Math.max(0, Math.round((clientX - cardRect.left) * scaleX)));
        const py = Math.min(bitmap.height - 1, Math.max(0, Math.round((clientY - cardRect.top) * scaleY)));
        const [r, g, b] = bitmapCtx.getImageData(px, py, 1, 1).data;
        return [r / 255, g / 255, b / 255] as const;
      };

      const effectiveOpacity = (el: Element) => {
        let opacity = 1;
        for (let cur: Element | null = el; cur && cur !== card; cur = cur.parentElement) {
          opacity *= parseFloat(getComputedStyle(cur).opacity || '1');
        }
        return opacity;
      };

      const infoRect = card.querySelector('.file-card-info')!.getBoundingClientRect();
      const titleEl = card.querySelector('h2')!;
      const sizeEl = card.querySelector('.file-card-metadata p')!;
      const resolutionEl = Array.from(card.querySelectorAll('.file-card-metadata span')).find(
        el => el.textContent?.trim() === '1280×720',
      )!;
      const metaRootEl = resolutionEl.parentElement!;
      const qualityBadgeEl = Array.from(card.querySelectorAll('.file-card-metadata span')).find(
        el => el.textContent?.trim() === '720p' && !el.querySelector('span'),
      )!;

      const targets: Array<{ name: string; el: Element; points: Array<[number, number]> }> = [
        {
          name: 'title (h2)',
          el: titleEl,
          points: (() => {
            const r = titleEl.getBoundingClientRect();
            const hasOwnBg = parseColor(getComputedStyle(titleEl).backgroundColor)[3] > 0;
            return hasOwnBg
              ? [
                  [r.left + r.width / 2, r.top + 1],
                  [r.left + 2, r.top + r.height / 2],
                ]
              : [
                  [infoRect.left + 3, r.top + 1],
                  [infoRect.right - 4, r.top + 1],
                  [infoRect.left + 3, r.top + r.height / 2],
                ];
          })(),
        },
        {
          name: 'sizeStr',
          el: sizeEl,
          points: (() => {
            const r = sizeEl.getBoundingClientRect();
            const hasOwnBg = parseColor(getComputedStyle(sizeEl).backgroundColor)[3] > 0;
            return hasOwnBg
              ? [
                  [r.left + r.width / 2, r.top + 1],
                  [r.left + 1, r.top + r.height / 2],
                ]
              : [
                  [infoRect.left + 3, r.top + 1],
                  [infoRect.left + 3, r.top + r.height / 2],
                  [r.right + 2, r.top + r.height / 2],
                ];
          })(),
        },
        {
          name: 'VideoMetaBadge (1280×720)',
          el: resolutionEl,
          points: (() => {
            const r = resolutionEl.getBoundingClientRect();
            const rootRect = metaRootEl.getBoundingClientRect();
            const hasOwnBg =
              parseColor(getComputedStyle(resolutionEl).backgroundColor)[3] > 0 ||
              parseColor(getComputedStyle(metaRootEl).backgroundColor)[3] > 0;
            return hasOwnBg
              ? [
                  [rootRect.left + rootRect.width / 2, rootRect.top + 1],
                  [rootRect.left + 2, rootRect.top + rootRect.height / 2],
                ]
              : [
                  [infoRect.left + 3, r.top + 1],
                  [infoRect.right - 4, r.top + 1],
                  [rootRect.left - 2, r.top + r.height / 2],
                ];
          })(),
        },
        {
          name: '720p badge',
          el: qualityBadgeEl,
          points: (() => {
            const r = qualityBadgeEl.getBoundingClientRect();
            return [
              [r.left + r.width / 2, r.top + 1],
              [r.left + r.width / 2, r.bottom - 2],
              [r.left + 2, r.top + r.height / 2],
              [r.right - 2, r.top + r.height / 2],
            ];
          })(),
        },
      ];

      return targets.map(({ name, el, points }) => {
        const fg = parseColor(getComputedStyle(el).color);
        const alpha = fg[3] * effectiveOpacity(el);
        const contrasts = points.map(([x, y]) => {
          const bg = samplePixel(x, y);
          const compositedFg: readonly [number, number, number] = [
            fg[0] * alpha + bg[0] * (1 - alpha),
            fg[1] * alpha + bg[1] * (1 - alpha),
            fg[2] * alpha + bg[2] * (1 - alpha),
          ];
          return {
            ratio: contrastRatio(compositedFg, bg),
            bgRgb: bg.map(v => Math.round(v * 255)),
            fgRgb: compositedFg.map(v => Math.round(v * 255)),
          };
        });
        const worst = contrasts.reduce((min, cur) => (cur.ratio < min.ratio ? cur : min));
        return { name, ...worst };
      });
    }, pngBase64);

    for (const item of results) {
      expect(
        item.ratio,
        `${theme} ${item.name} contrast (${item.fgRgb.join(',')} on ${item.bgRgb.join(',')})`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    await videoCard.hover();
    await expect
      .poll(() => videoCard.locator('.file-card-actions').evaluate(el => getComputedStyle(el).opacity))
      .toBe('1');
    expect(await audit(page, '[data-testid="file-explorer"]')).toEqual([]);
  });

  test(`${theme} mode empty folder EmptyState passes full-document axe audit including heading-order`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await desktopFixture(page, { settings: { viewMode: 'grid' } });
    await page.addInitScript(selectedTheme => {
      localStorage.setItem('theme-preference', selectedTheme);
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'cmd_get_files') {
          return {
            ownerId: args.ownerId,
            folderId: args.folderId,
            requestId: args.requestId,
            files: [],
            complete: true,
          };
        }
        if (command === 'cmd_get_enriched_folders' || command === 'cmd_scan_folders') {
          return [{ id: 9, name: 'Photos', file_count: 0 }];
        }
        return origInvoke(command, args);
      };
    }, theme);
    await page.goto('/');

    await expect(page.locator('html')).toHaveClass(new RegExp(`(^| )${theme}( |$)`));
    const photosGroup = page.getByRole('group', { name: 'Photos', exact: true });
    await expect(photosGroup).toBeVisible({ timeout: 30_000 });
    await photosGroup.getByText('Photos', { exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByRole('heading', { level: 2, name: 'This folder is empty', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Upload File', exact: true })).toBeVisible();

    expect(await audit(page, null)).toEqual([]);
  });

  test(`${theme} mode open TopBarMoreMenu, ContextMenu, and LazyTooltip pass full-document axe audit`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await desktopFixture(page, { video: true, settings: { viewMode: 'list' } });
    await page.addInitScript(selectedTheme => {
      localStorage.setItem('theme-preference', selectedTheme);
    }, theme);
    await page.goto('/');

    await expect(page.locator('html')).toHaveClass(new RegExp(`(^| )${theme}( |$)`));
    const videoRow = page.getByRole('group', { name: 'Holiday folder video.mp4', exact: true });
    await expect(videoRow).toBeVisible({ timeout: 30_000 });

    await page.getByRole('button', { name: 'Preferences', exact: true }).click();
    const moreMenu = page.locator('[role="menu"][data-open]');
    await expect(moreMenu).toBeVisible();
    expect(await audit(page, null)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(moreMenu).toHaveCount(0);

    await videoRow.click({ button: 'right' });
    const contextMenu = page.locator('[role="menu"][data-open]');
    await expect(contextMenu).toBeVisible();
    expect(await audit(page, null)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(contextMenu).toHaveCount(0);

    await page.getByRole('button', { name: 'Search filters', exact: true }).hover();
    await expect(page.getByRole('tooltip', { name: 'Search filters', exact: true })).toBeVisible();
    expect(await audit(page, null)).toEqual([]);
  });
}

test('Nord, Charcoal, and Solarized Light pass full-document axe contrast across workspace states and TopBar overlays', async ({ page }) => {
  test.setTimeout(90_000);
  await desktopFixture(page, { settings: { viewMode: 'grid' } });
  await page.goto('/');

  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  // Exit the default 'recents' smart view so single-clicking a file triggers hasSelection.
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();

  const selectPreset = async (presetName: 'Nord' | 'Charcoal' | 'Solarized Light') => {
    await openSettings(page);
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
    await settings.getByRole('button', { name: 'Themes', exact: true }).click();
    await settings.getByRole('button', { name: presetName, exact: true }).click();
    await settings.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(settings).toHaveCount(0);
  };

  // 1. Nord: base workspace, hasSelection, TopBarSortPopover, TopBarFilterPopover, TopBarMoreMenu
  await selectPreset('Nord');
  expect(await audit(page, null), 'Nord base workspace').toEqual([]);

  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();
  expect(await audit(page, null), 'Nord hasSelection action bar').toEqual([]);

  await page.getByRole('button', { name: 'Sort files', exact: true }).click();
  const sortGroup = page.getByRole('group', { name: 'Sort files', exact: true });
  await expect(sortGroup).toBeVisible();
  expect(await audit(page, null), 'Nord TopBarSortPopover').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(sortGroup).toHaveCount(0);

  await page.getByRole('button', { name: 'Search filters', exact: true }).click();
  const filterPanel = page.locator('#search-filter-panel');
  await expect(filterPanel).toBeVisible();
  expect(await audit(page, null), 'Nord TopBarFilterPopover').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(filterPanel).toHaveCount(0);

  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  const moreMenu = page.locator('[role="menu"][data-open]');
  await expect(moreMenu).toBeVisible();
  expect(await audit(page, null), 'Nord TopBarMoreMenu').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(moreMenu).toHaveCount(0);

  // 2. Charcoal & Solarized Light: base workspace (with selection bar cleared then re-tested) + TopBarSortPopover
  for (const preset of ['Charcoal', 'Solarized Light'] as const) {
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(page.getByText('1 file selected', { exact: true })).toHaveCount(0);

    await selectPreset(preset);
    expect(await audit(page, null), `${preset} base workspace`).toEqual([]);

    await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
    await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();
    expect(await audit(page, null), `${preset} hasSelection action bar`).toEqual([]);

    await page.getByRole('button', { name: 'Sort files', exact: true }).click();
    await expect(sortGroup).toBeVisible();
    expect(await audit(page, null), `${preset} TopBarSortPopover`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(sortGroup).toHaveCount(0);
  }
});

test('hasSelection non-thumbnail 720p badge passes full-document axe contrast in light and Nord themes', async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ colorScheme: 'light' });
  await desktopFixture(page, { video: true, settings: { viewMode: 'grid' } });
  await page.addInitScript(() => {
    localStorage.setItem('theme-preference', 'light');
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_thumbnail') return null;
      if (command === 'cmd_get_cached_variants') return [{ quality: '720p', available: true }];
      return origInvoke(command, args);
    };
  });
  await page.goto('/');

  await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
  const videoCard = page.getByRole('group', { name: 'Holiday folder video.mp4', exact: true });
  await expect(videoCard.getByText('720p', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();

  await videoCard.getByText('Holiday folder video.mp4', { exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();
  expect(await audit(page, null), 'light hasSelection non-thumbnail 720p badge').toEqual([]);

  await openSettings(page);
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
  await settings.getByRole('button', { name: 'Themes', exact: true }).click();
  await settings.getByRole('button', { name: 'Nord', exact: true }).click();
  await settings.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(settings).toHaveCount(0);

  expect(await audit(page, null), 'Nord hasSelection non-thumbnail 720p badge').toEqual([]);
});

test('Settings Themes Nord and Cyber Teal selected preset cards pass axe contrast', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await openSettings(page);

  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
  await expect(dialog.locator('#settings-dialog-title + p')).toHaveText('Themes');

  for (const preset of ['Nord', 'Cyber Teal'] as const) {
    const presetButton = dialog.getByRole('button', { name: preset, exact: true });
    await presetButton.click();
    await expect(presetButton).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(180);
    expect(await audit(page), `${preset} selected in Settings -> Themes`).toEqual([]);
  }
});

for (const theme of ['light', 'solarized-light'] as const) {
  test(`LazyFeatureBoundary loading fallback passes axe contrast in ${theme} theme`, async ({ page }) => {
    if (theme === 'light') {
      await page.emulateMedia({ colorScheme: 'light' });
    }
    await desktopFixture(page);
    if (theme === 'light') {
      await page.addInitScript(() => {
        localStorage.setItem('theme-preference', 'light');
      });
    }

    let releaseSupporterChunk!: () => void;
    const supporterChunkGate = new Promise<void>(resolve => {
      releaseSupporterChunk = resolve;
    });
    let markChunkRequested!: () => void;
    const chunkRequested = new Promise<void>(resolve => {
      markChunkRequested = resolve;
    });
    const supporterChunkMatcher = (url: URL) =>
      /\/(?:src\/components\/desktop\/dashboard\/settings\/SupporterSettingsSection\.tsx|assets\/SupporterSettingsSection-[^/]+\.js)$/.test(
        url.pathname,
      );

    await page.route(supporterChunkMatcher, async route => {
      markChunkRequested();
      await supporterChunkGate;
      await route.continue().catch(() => undefined);
    });

    try {
      await page.goto('/');
      if (theme === 'light') {
        await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
      }

      await openSettings(page);
      const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });

      if (theme === 'solarized-light') {
        await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
        const solarizedButton = dialog.getByRole('button', { name: 'Solarized Light', exact: true });
        await solarizedButton.click();
        await expect(solarizedButton).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
      }

      await dialog.getByRole('button', { name: 'Lifetime license purchased', exact: true }).click();
      await chunkRequested;

      const loadingStatus = dialog.getByRole('status').filter({ hasText: 'Loading...' });
      await expect(loadingStatus).toBeVisible();
      await page.waitForTimeout(180);
      expect(await audit(page), `LazyFeatureBoundary loading card (${theme})`).toEqual([]);

      releaseSupporterChunk();
      await expect(loadingStatus).toHaveCount(0);
      await expect(dialog.getByRole('heading', { name: 'Lifetime license purchased', exact: true })).toBeVisible();
    } finally {
      releaseSupporterChunk();
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  });
}

for (const theme of ['light', 'Default Dark', 'Nord', 'Solarized Light'] as const) {
  test(`Settings Proxy, populated Sharing, and VPN latency pass axe contrast in ${theme} theme`, async ({ page }) => {
    if (theme === 'light') {
      await page.emulateMedia({ colorScheme: 'light' });
    }
    await desktopFixture(page, {
      settings: { proxyEnabled: true, proxyLiveStateEnabled: true },
    });
    await page.addInitScript(selectedTheme => {
      if (selectedTheme === 'light') {
        localStorage.setItem('theme-preference', 'light');
      }
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'cmd_check_latency') {
          return 42;
        }
        if (command === 'cmd_list_shares') {
          const now = Math.floor(Date.now() / 1000);
          return [
            {
              id: 'share-protected',
              owner_id: '101',
              folder_id: 9,
              message_id: 42,
              file_name: 'Protected.pdf',
              file_size: 1024,
              created_at: now - 3600,
              expires_at: null,
              revoked: false,
              has_password: true,
              link: 'http://127.0.0.1:14201/d/share-protected',
            },
            {
              id: 'share-public-expired',
              owner_id: '101',
              folder_id: 9,
              message_id: 43,
              file_name: 'Public-Expired.jpg',
              file_size: 2048,
              created_at: now - 7200,
              expires_at: now - 60,
              revoked: false,
              has_password: false,
              link: 'http://127.0.0.1:14201/d/share-public-expired',
            },
            {
              id: 'share-public-expiring',
              owner_id: '101',
              folder_id: 9,
              message_id: 44,
              file_name: 'Public-Expiring.jpg',
              file_size: 4096,
              created_at: now - 1800,
              expires_at: now + 86400 * 30,
              revoked: false,
              has_password: false,
              link: 'http://127.0.0.1:14201/d/share-public-expiring',
            },
          ];
        }
        return origInvoke(command, args);
      };
    }, theme);

    await page.goto('/');
    if (theme === 'light') {
      await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
    }

    await openSettings(page);
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });

    if (theme !== 'light') {
      await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
      const presetButton = dialog.getByRole('button', { name: theme, exact: true });
      await presetButton.click();
      await expect(presetButton).toHaveAttribute('aria-pressed', 'true');
    }

    const findings: Array<{ section: string; violations: unknown[] }> = [];

    await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
    await dialog.getByRole('button', { name: /^Proxy/ }).click();
    await expect(dialog.getByText('Checking...', { exact: true })).toBeVisible();
    await page.waitForTimeout(180);
    findings.push({ section: `${theme} Settings -> Proxy`, violations: await audit(page) });
    await dialog.getByRole('button', { name: 'Reconnect Now', exact: true }).hover();
    await page.waitForTimeout(180);
    findings.push({ section: `${theme} Settings -> Proxy (Reconnect Now hover)`, violations: await audit(page) });

    await dialog.getByRole('button', { name: 'Sharing', exact: true }).click();
    await expect(dialog.getByText('Protected', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Public', { exact: true }).first()).toBeVisible();
    await expect(dialog.getByText('Expired', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Never Expires', { exact: true })).toBeVisible();
    await page.waitForTimeout(180);
    findings.push({ section: `${theme} Settings -> Sharing`, violations: await audit(page) });

    await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
    await dialog.getByRole('button', { name: /^VPN & network/ }).click();
    await expect(dialog.getByText('42ms', { exact: true })).toBeVisible();
    await page.waitForTimeout(180);
    findings.push({ section: `${theme} Settings -> VPN & network`, violations: await audit(page) });

    expect(findings.filter(entry => entry.violations.length > 0)).toEqual([]);
  });
}

test('Settings General Check Now, REST API, and WebDAV Generate/Regenerate hover states pass axe contrast', async ({ page }) => {
  test.setTimeout(90_000);
  await desktopFixture(page, { settings: { autoUpdate: false } });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    let webDavTokenSet = false;
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_webdav_settings') {
        return {
          enabled: false,
          running: false,
          port: 14202,
          supported: true,
          token_set: webDavTokenSet,
          write_enabled: true,
          last_error: null,
        };
      }
      if (command === 'cmd_regenerate_webdav_token') {
        webDavTokenSet = true;
        return {
          token: 'fixture-webdav-token',
          url: 'http://127.0.0.1:14202/dav/fixture-webdav-token',
        };
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await openSettings(page);

  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  const findings: Array<{ section: string; violations: unknown[] }> = [];

  await dialog.getByRole('button', { name: 'Check Now', exact: true }).hover();
  await page.waitForTimeout(180);
  findings.push({ section: 'root-dark Settings -> General (Check Now hover)', violations: await audit(page) });

  await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
  await dialog.getByRole('button', { name: /^REST API/ }).click();
  await dialog.getByRole('button', { name: /^(Generate|Regenerate)$/ }).hover();
  await page.waitForTimeout(180);
  findings.push({ section: 'root-dark Settings -> REST API (Generate/Regenerate hover)', violations: await audit(page) });

  for (const preset of ['Nord', 'Solarized Light'] as const) {
    await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
    const presetButton = dialog.getByRole('button', { name: preset, exact: true });
    await presetButton.click();
    await expect(presetButton).toHaveAttribute('aria-pressed', 'true');

    await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
    await dialog.getByRole('button', { name: /^WebDAV/ }).click();

    const webdavButton = dialog.getByRole('button', { name: /^(Generate|Regenerate)$/ });
    await expect(webdavButton).toBeVisible();
    await webdavButton.hover();
    await page.waitForTimeout(180);
    findings.push({ section: `${preset} Settings -> WebDAV (pre-click hover)`, violations: await audit(page) });

    if (preset === 'Nord') {
      await webdavButton.click();
      await expect(dialog.getByText('http://127.0.0.1:14202/dav/fixture-webdav-token', { exact: true })).toBeVisible();
      const regeneratedButton = dialog.getByRole('button', { name: 'Regenerate', exact: true });
      await regeneratedButton.hover();
      await page.waitForTimeout(180);
      findings.push({ section: `${preset} Settings -> WebDAV (post-click hover)`, violations: await audit(page) });
    }
  }

  expect(findings.filter(entry => entry.violations.length > 0)).toEqual([]);
});

test('Settings Themes custom theme Base: Light Mode on dark palette passes axe contrast', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await openSettings(page);

  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
  await expect(dialog.locator('#settings-dialog-title + p')).toHaveText('Themes');

  await dialog.getByRole('button', { name: 'Create New Theme', exact: true }).click();
  await expect(dialog.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('My Theme');

  const lightBaseButton = dialog
    .getByRole('group', { name: 'Base', exact: true })
    .getByRole('button', { name: 'Light Mode', exact: true });
  await lightBaseButton.click();
  await expect(lightBaseButton).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
  await page.waitForTimeout(180);

  expect(await audit(page), 'Custom theme dark palette with Base: Light Mode').toEqual([]);
});

test('Settings Done, About links, Encryption, Bandwidth error, and Folder Sync states pass axe contrast', async ({ page }) => {
  test.setTimeout(90_000);
  await desktopFixture(page, { encryptionReady: true, vaultState: 'unlocked' });
  await page.goto('/');
  await openSettings(page);

  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  const findings: Array<{ section: string; violations: unknown[] }> = [];

  await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Charcoal', exact: true }).click();
  await dialog.getByRole('button', { name: 'Done', exact: true }).hover();
  await page.waitForTimeout(180);
  findings.push({ section: 'Charcoal Settings -> Done hover', violations: await audit(page) });

  for (const preset of ['Nord', 'Solarized Light'] as const) {
    await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
    const presetButton = dialog.getByRole('button', { name: preset, exact: true });
    await presetButton.click();
    await expect(presetButton).toHaveAttribute('aria-pressed', 'true');

    await dialog.getByRole('button', { name: 'About', exact: true }).click();
    for (const linkText of ['www.cameronamer.com', 'github.com/caamer20/telegram-drive']) {
      await dialog.getByRole('button', { name: new RegExp(linkText.replace(/\./g, '\\.')) }).hover();
      await page.waitForTimeout(180);
      findings.push({ section: `${preset} Settings -> About (${linkText} hover)`, violations: await audit(page) });
    }
  }

  await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
  const paperButton = dialog.getByRole('button', { name: 'Paper', exact: true });
  await paperButton.click();
  await expect(paperButton).toHaveAttribute('aria-pressed', 'true');

  await dialog.getByRole('button', { name: 'Encryption', exact: true }).click();
  await dialog.getByRole('button', { name: 'Export Recovery Bundle', exact: true }).click();
  await dialog.getByPlaceholder('Recovery passphrase', { exact: true }).fill('fixture-recovery');
  const exportButton = dialog.getByRole('button', { name: 'Export', exact: true });
  await expect(exportButton).toBeEnabled();
  await exportButton.hover();
  await page.waitForTimeout(180);
  findings.push({ section: 'Paper Settings -> Encryption (Export hover)', violations: await audit(page) });

  await dialog.getByRole('button', { name: 'Import Recovery Bundle', exact: true }).click();
  await dialog.getByPlaceholder('Paste recovery bundle...', { exact: true }).fill('controlled-recovery-bundle');
  await dialog.getByPlaceholder('Recovery passphrase', { exact: true }).nth(1).fill('fixture-recovery');
  const importButton = dialog.getByRole('button', { name: 'Import', exact: true });
  await expect(importButton).toBeEnabled();
  await importButton.hover();
  await page.waitForTimeout(180);
  findings.push({ section: 'Paper Settings -> Encryption (Import hover)', violations: await audit(page) });

  await dialog.locator('summary').filter({ hasText: 'Change Vault Passphrase' }).click();
  await dialog.getByPlaceholder('Current vault passphrase', { exact: true }).fill('fixture-current');
  await dialog.getByPlaceholder('New vault passphrase', { exact: true }).fill('fixture-next-pass');
  const changePassphraseButton = dialog.getByRole('button', { name: 'Change Vault Passphrase', exact: true });
  await expect(changePassphraseButton).toBeEnabled();
  await changePassphraseButton.hover();
  await page.waitForTimeout(180);
  findings.push({ section: 'Paper Settings -> Encryption (Change Vault Passphrase hover)', violations: await audit(page) });

  await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
  const nordButton = dialog.getByRole('button', { name: 'Nord', exact: true });
  await nordButton.click();
  await expect(nordButton).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Folder Sync', exact: true }).click();
  await dialog.getByRole('button', { name: 'Select a local folder', exact: true }).click();
  await dialog.getByRole('combobox', { name: 'Select Telegram channel', exact: true }).selectOption('9');
  await dialog.getByRole('button', { name: 'Preview changes', exact: true }).click();
  const saveMappingButton = dialog.getByRole('button', { name: 'Save paused mapping', exact: true });
  await expect(saveMappingButton).toBeEnabled();
  await saveMappingButton.scrollIntoViewIfNeeded();
  await page.waitForTimeout(180);
  findings.push({ section: 'Nord Settings -> Folder Sync (Save paused mapping)', violations: await audit(page) });

  expect(findings.filter(entry => entry.violations.length > 0)).toEqual([]);
});

test('Settings Folder Sync no-channels, Bandwidth error, and Encryption error/blocked alerts pass axe contrast', async ({ page }) => {
  test.setTimeout(90_000);
  await desktopFixture(page, { encryptionReady: true, vaultState: 'unlocked' });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__encryptionCapabilityMode = 'error';
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_enriched_folders') {
        return [];
      }
      if (command === 'cmd_get_bandwidth') {
        throw new Error('Bandwidth stats unavailable');
      }
      if (command === 'cmd_get_crypto_inventory') {
        return { entries: [], total_files: 3, total_ciphertext_bytes: 1024, vault_exists: true, experimental_format_quarantined: false };
      }
      if (command === 'cmd_get_encryption_capabilities') {
        if ((window as any).__encryptionCapabilityMode === 'error') {
          throw new Error('Encryption service unavailable');
        }
        return {
          contract_version: 2,
          availability: 'blocked',
          vault: true,
          per_file: true,
          core_available: false,
          features: { upload: false, read: false, per_file_passphrase: false, recovery: false, share: false, migration: false },
          readable_formats: [],
          writable_formats: [],
          supported_suites: [],
          blockers: ['experimental_inventory'],
          vault_backend: 'persistent_file',
          mode_alpha: false,
          upload_enabled: false,
          read_enabled: false,
          share_enabled: false,
          migration_enabled: false,
          envelope_version: 2,
          app_version: 'fixture',
          backend_build_id: 'fixture',
        };
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await openSettings(page);

  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  const findings: Array<{ section: string; violations: unknown[] }> = [];

  await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Nord', exact: true }).click();
  await dialog.getByRole('button', { name: 'Folder Sync', exact: true }).click();
  await expect(dialog.getByText('Refresh your Telegram folders before creating a sync mapping.', { exact: true })).toBeVisible();
  await page.waitForTimeout(180);
  findings.push({ section: 'Nord Settings -> Folder Sync (no channels)', violations: await audit(page) });

  await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Solarized Light', exact: true }).click();

  await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
  await dialog.getByRole('button', { name: /^VPN & network/ }).click();
  await expect(dialog.getByText('The operation could not be completed. Try again or review the related settings.', { exact: true })).toBeVisible();
  await page.waitForTimeout(180);
  findings.push({ section: 'Solarized Light Settings -> Bandwidth (error alert)', violations: await audit(page) });

  await dialog.getByRole('button', { name: 'Encryption', exact: true }).click();
  await expect(dialog.getByText(/The encryption service did not respond/)).toBeVisible();
  await page.waitForTimeout(180);
  findings.push({ section: 'Solarized Light Settings -> Encryption (backend error)', violations: await audit(page) });

  await page.evaluate(() => {
    (window as any).__encryptionCapabilityMode = 'blocked';
  });
  await dialog.getByRole('button', { name: 'Check again', exact: true }).click();
  await expect(dialog.getByText(/3 experimental encrypted files/)).toBeVisible();
  await page.waitForTimeout(180);
  findings.push({ section: 'Solarized Light Settings -> Encryption (blocked experimental inventory)', violations: await audit(page) });

  expect(findings.filter(entry => entry.violations.length > 0)).toEqual([]);
});

for (const theme of ['light', 'Default Dark', 'Nord', 'Solarized Light'] as const) {
  test(`Settings Encryption locked vault passes axe contrast in ${theme} theme`, async ({ page }) => {
    if (theme === 'light') {
      await page.emulateMedia({ colorScheme: 'light' });
    }
    await desktopFixture(page, { encryptionReady: true, vaultState: 'locked' });
    if (theme === 'light') {
      await page.addInitScript(() => {
        localStorage.setItem('theme-preference', 'light');
      });
    }

    await page.goto('/');
    if (theme === 'light') {
      await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
      await expect(page.locator('html')).not.toHaveClass(/(^| )custom-theme( |$)/);
    }

    await openSettings(page);
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });

    if (theme !== 'light') {
      await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
      const presetButton = dialog.getByRole('button', { name: theme, exact: true });
      await presetButton.click();
      await expect(presetButton).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('html')).toHaveClass(/(^| )custom-theme( |$)/);
    }

    await dialog.getByRole('button', { name: 'Encryption', exact: true }).click();
    const lockedMessage = dialog.getByText('Vault is locked. Unlock to access encrypted files.', { exact: true });
    await expect(lockedMessage).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Unlock Vault', exact: true })).toBeVisible();
    await expect(dialog.locator('[data-ui-motion][aria-hidden="true"]')).toHaveCount(0);
    await lockedMessage.scrollIntoViewIfNeeded();
    await page.waitForTimeout(260);

    expect(await audit(page), `${theme} Settings -> Encryption (locked)`).toEqual([]);
  });
}

const AUDIT_THEMES = [
  { label: 'Default Dark', customThemeId: 'default-dark', colorScheme: 'dark' as const },
  { label: 'Nord', customThemeId: 'nord', colorScheme: 'dark' as const },
  { label: 'Charcoal', customThemeId: 'charcoal', colorScheme: 'dark' as const },
  { label: 'Solarized Light', customThemeId: 'solarized-light', colorScheme: 'light' as const },
  { label: 'Monokai', customThemeId: 'monokai', colorScheme: 'dark' as const },
  { label: 'light', customThemeId: null, colorScheme: 'light' as const },
] as const;

async function applyPreSeededTheme(page: Page, theme: (typeof AUDIT_THEMES)[number]) {
  await page.emulateMedia({ colorScheme: theme.colorScheme });
  await page.addInitScript(({ customThemeId }) => {
    if (customThemeId) {
      localStorage.setItem('active-custom-theme-id', customThemeId);
    } else {
      localStorage.setItem('theme-preference', 'light');
      localStorage.removeItem('active-custom-theme-id');
    }
  }, { customThemeId: theme.customThemeId });
}

async function expectThemeApplied(page: Page, theme: (typeof AUDIT_THEMES)[number]) {
  const html = page.locator('html');
  await expect(html).toHaveClass(new RegExp(`(^| )${theme.colorScheme}( |$)`));
  if (theme.customThemeId) {
    await expect(html).toHaveClass(/(^| )custom-theme( |$)/);
  } else {
    await expect(html).not.toHaveClass(/(^| )custom-theme( |$)/);
  }
}

for (const theme of AUDIT_THEMES) {
  test(`Settings SyncPlanPreview with overflowing rows passes axe in ${theme.label} theme`, async ({ page }) => {
    await desktopFixture(page, {
      syncPairs: [
        {
          id: 1,
          localPath: '/synthetic/Library',
          channelId: 9,
          folderKey: '9',
          label: 'Photos',
          syncDirection: 'bidirectional',
          isActive: true,
          createdAt: 1_790_000_000,
          accountOwner: '101',
          preferences: {
            ignorePatterns: [],
            propagateDeletions: false,
            pauseOnConflicts: true,
            adoptMatchingFiles: false,
          },
        },
      ],
    });
    await applyPreSeededTheme(page, theme);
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
              { action: 'conflict', relativePath: 'conflict-note.txt', detail: 'Modified in both local folder and Telegram' },
              { action: 'delete_local', relativePath: 'removed-remote.txt', detail: 'Deleted on Telegram; will be removed locally' },
              { action: 'upload', relativePath: 'new-local.txt', detail: 'Will upload to Telegram' },
              { action: 'download', relativePath: 'new-remote.txt', detail: 'Will download from Telegram' },
              ...Array.from({ length: 40 }, (_, index) => ({
                action: 'skip',
                relativePath: `unchanged-${index + 1}.txt`,
                detail: 'Already matches Telegram copy',
              })),
            ],
            pauseReasons: ['Conflicts require review before automatic sync resumes.'],
            warnings: ['Large sync plan: review deletions before saving.'],
          };
        }
        return origInvoke(command, args);
      };
    });

    await page.goto('/');
    await expectThemeApplied(page, theme);
    await openSettings(page);
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });

    await dialog.getByRole('button', { name: 'Folder Sync', exact: true }).click();
    await dialog.getByRole('button', { name: 'Review and edit', exact: true }).click();
    await dialog.getByRole('button', { name: 'Preview changes', exact: true }).click();

    const pauseHeading = dialog.getByText('Why this mapping will pause', { exact: true });
    const conflictCell = dialog.getByRole('cell', { name: 'Conflicts', exact: true });
    const scrollRegion = dialog.locator('.max-h-80.overflow-auto');
    await expect(pauseHeading).toBeVisible();
    await expect(conflictCell).toBeVisible();
    await expect(scrollRegion).toBeVisible();
    await expect(dialog.getByText('Page 1 of 2', { exact: true })).toBeVisible();
    expect(await scrollRegion.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    await expect(dialog.locator('[data-ui-motion][aria-hidden="true"]')).toHaveCount(0);

    await pauseHeading.scrollIntoViewIfNeeded();
    await page.waitForTimeout(260);
    const pauseViolations = await audit(page);

    await scrollRegion.scrollIntoViewIfNeeded();
    await page.waitForTimeout(180);
    const scrollViolations = await audit(page);

    await conflictCell.scrollIntoViewIfNeeded();
    await page.waitForTimeout(180);
    const conflictViolations = await audit(page);

    expect([...pauseViolations, ...scrollViolations, ...conflictViolations], `${theme.label} Settings -> Folder Sync (SyncPlanPreview)`).toEqual([]);
  });
}

for (const theme of ['Nord', 'Solarized Light', 'light'] as const) {
  test(`Settings FfmpegInstallNotice passes axe contrast in ${theme} theme`, async ({ page }) => {
    if (theme === 'light') {
      await page.emulateMedia({ colorScheme: 'light' });
    }
    await desktopFixture(page, { platform: 'windows', settings: { autoUpdate: false } });
    await page.addInitScript(selectedTheme => {
      if (selectedTheme === 'light') {
        localStorage.setItem('theme-preference', 'light');
      }
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'cmd_get_transcode_capabilities') {
          return { available: false, variants: [], mode: 'original' };
        }
        return origInvoke(command, args);
      };
    }, theme);

    await page.goto('/');
    if (theme === 'light') {
      await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
      await expect(page.locator('html')).not.toHaveClass(/(^| )custom-theme( |$)/);
    }

    await openSettings(page);
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });

    if (theme !== 'light') {
      await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
      const presetButton = dialog.getByRole('button', { name: theme, exact: true });
      await presetButton.click();
      await expect(presetButton).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('html')).toHaveClass(/(^| )custom-theme( |$)/);
      await dialog.getByRole('button', { name: 'General', exact: true }).click();
    }

    const downloadButton = dialog.getByRole('button', { name: 'Download FFmpeg for Windows', exact: true });
    await expect(downloadButton).toBeVisible();
    await expect(dialog.locator('[data-ui-motion][aria-hidden="true"]')).toHaveCount(0);
    await downloadButton.scrollIntoViewIfNeeded();
    await page.waitForTimeout(260);

    expect(await audit(page), `${theme} Settings -> General (FfmpegInstallNotice)`).toEqual([]);
  });
}

for (const theme of AUDIT_THEMES) {
  test(`ErrorBoundary expanded Technical Details passes axe across ${theme.label} theme`, async ({ page }) => {
    await desktopFixture(page);
    await applyPreSeededTheme(page, theme);
    await page.addInitScript(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'cmd_get_groups') return { notAnArray: true };
        return origInvoke(command, args);
      };
    });

    await page.goto('/');
    await expectThemeApplied(page, theme);
    await expect(page.getByRole('heading', { level: 1, name: 'Something went wrong', exact: true })).toBeVisible({ timeout: 30_000 });

    const summary = page.locator('details summary', { hasText: 'Technical Details' });
    await expect(summary).toBeVisible();
    await summary.click();
    await expect(page.locator('details pre')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Recover Session', exact: true })).toBeVisible();

    expect(await audit(page, null), `${theme.label} ErrorBoundary expanded`).toEqual([]);
  });
}

for (const theme of AUDIT_THEMES) {
  test(`ArchiveViewerModal row hover and heading order pass axe in ${theme.label} theme`, async ({ page }) => {
    await desktopFixture(page);
    await applyPreSeededTheme(page, theme);
    await page.addInitScript(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'cmd_get_files') {
          return {
            ownerId: args.ownerId,
            folderId: args.folderId,
            requestId: args.requestId,
            files: [{
              id: 42,
              folder_id: args.folderId,
              ownerId: args.ownerId,
              name: 'Archive.zip',
              size: 2048,
              sizeStr: '2 KB',
              mime_type: 'application/zip',
              file_ext: 'zip',
              created_at: '2026-09-07T12:00:00Z',
              folderName: 'Photos',
              encryption_state: 'plain',
              is_favorite: false,
              type: 'archive',
            }],
            complete: true,
          };
        }
        if (command === 'cmd_list_archive_contents') {
          return [
            { filename: 'docs/', size: 0, compressed_size: 0, is_dir: true },
            { filename: 'docs/readme.txt', size: 1024, compressed_size: 512, is_dir: false },
            { filename: 'image.png', size: 2048, compressed_size: 1024, is_dir: false },
          ];
        }
        return origInvoke(command, args);
      };
    });

    await page.goto('/');
    await expectThemeApplied(page, theme);
    const photosGroup = page.getByRole('group', { name: 'Photos', exact: true });
    await expect(photosGroup).toBeVisible({ timeout: 30_000 });
    await photosGroup.getByText('Photos', { exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Actions for Archive.zip', exact: true }).click();
    await page.getByRole('menu', { name: 'Actions for Archive.zip', exact: true }).getByRole('menuitem', { name: 'Preview', exact: true }).click();

    const viewer = page.getByRole('dialog', { name: 'Archive contents: Archive.zip', exact: true });
    await expect(viewer).toBeVisible();
    const readmeRow = viewer.locator('.group', { hasText: 'docs/readme.txt' });
    await expect(readmeRow).toBeVisible();

    await readmeRow.hover();
    const extractButton = readmeRow.getByRole('button', { name: 'Extract', exact: true });
    await expect.poll(() => extractButton.evaluate(el => getComputedStyle(el).opacity)).toBe('1');
    await page.waitForTimeout(180);

    expect(await audit(page, null), `${theme.label} ArchiveViewerModal row hover`).toEqual([]);
  });
}

for (const theme of [AUDIT_THEMES[0], AUDIT_THEMES[1], AUDIT_THEMES[3], AUDIT_THEMES[5]] as const) {
  test(`ArchiveViewerModal empty, error, and extract-all states pass axe in ${theme.label} theme`, async ({ page }) => {
    await desktopFixture(page);
    await applyPreSeededTheme(page, theme);
    await page.addInitScript(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      let releaseUpload: (() => void) | undefined;
      (window as any).__archiveMode = 'empty';
      (window as any).__releaseArchiveUpload = () => releaseUpload?.();
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'cmd_get_files') {
          return {
            ownerId: args.ownerId,
            folderId: args.folderId,
            requestId: args.requestId,
            files: [{
              id: 42,
              folder_id: args.folderId,
              ownerId: args.ownerId,
              name: 'Archive.zip',
              size: 2048,
              sizeStr: '2 KB',
              mime_type: 'application/zip',
              file_ext: 'zip',
              created_at: '2026-09-07T12:00:00Z',
              folderName: 'Photos',
              encryption_state: 'plain',
              is_favorite: false,
              type: 'archive',
            }],
            complete: true,
          };
        }
        if (command === 'cmd_list_archive_contents') {
          if ((window as any).__archiveMode === 'empty') return [];
          if ((window as any).__archiveMode === 'error') throw new Error('Corrupt archive fixture');
          if ((window as any).__archiveMode === 'dirs-only') {
            return Array.from({ length: 20 }, (_, index) => ({
              filename: `folder-${index + 1}/`,
              size: 0,
              compressed_size: 0,
              is_dir: true,
            }));
          }
          return [
            { filename: 'docs/', size: 0, compressed_size: 0, is_dir: true },
            { filename: 'docs/readme.txt', size: 1024, compressed_size: 512, is_dir: false },
            { filename: 'image.png', size: 2048, compressed_size: 1024, is_dir: false },
          ];
        }
        if (command === 'cmd_open_archive_batch') return 1;
        if (command === 'cmd_extract_archive_batch_entry') {
          if (args.entryIndex === 2) throw new Error('Damaged archive entry');
          return { temp_path: '/tmp/readme.txt', filename: 'docs/readme.txt', size: 1024 };
        }
        if (command === 'initiate_upload' && args.path === '/tmp/readme.txt') {
          (window as any).__desktopTest.emit('upload-progress', {
            id: args.transferId,
            percent: 50,
            uploaded_bytes: 512,
            total_bytes: 1024,
            speed_bytes_per_sec: 1024,
          });
          await new Promise<void>(resolve => { releaseUpload = resolve; });
          return null;
        }
        if (command === 'cmd_delete_temp_zip' || command === 'cmd_close_archive_batch') return null;
        return origInvoke(command, args);
      };
    });

    await page.goto('/');
    await expectThemeApplied(page, theme);
    const photosGroup = page.getByRole('group', { name: 'Photos', exact: true });
    await expect(photosGroup).toBeVisible({ timeout: 30_000 });
    await photosGroup.getByText('Photos', { exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible({ timeout: 30_000 });
    const openArchiveViewer = async () => {
      await page.getByRole('button', { name: 'Actions for Archive.zip', exact: true }).click();
      await page.getByRole('menu', { name: 'Actions for Archive.zip', exact: true }).getByRole('menuitem', { name: 'Preview', exact: true }).click();
    };
    const viewer = page.getByRole('dialog', { name: 'Archive contents: Archive.zip', exact: true });
    const findings: Array<{ state: string; violations: unknown[] }> = [];

    // 1. Empty state
    await openArchiveViewer();
    await expect(viewer.getByText('This archive is empty.', { exact: true })).toBeVisible();
    findings.push({ state: `${theme.label} empty`, violations: await audit(page, null) });
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);

    // 2. Error state
    await page.evaluate(() => { (window as any).__archiveMode = 'error'; });
    await openArchiveViewer();
    await expect(viewer.getByText('Failed to read archive', { exact: true })).toBeVisible();
    const errorIconContrast = await viewer.evaluate(dialogEl => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      const toRgba = (color: string): [number, number, number, number] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
      };
      const lum = ([r, g, b]: [number, number, number]) => {
        const lin = [r, g, b].map(v => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
      };
      const svg = dialogEl.querySelector('svg.w-10.h-10');
      if (!svg) return 0;
      const fg = toRgba(getComputedStyle(svg).color);
      let bg: [number, number, number] = [255, 255, 255];
      let el: HTMLElement | null = svg as unknown as HTMLElement;
      const stack: [number, number, number, number][] = [];
      while (el) {
        const c = toRgba(getComputedStyle(el).backgroundColor);
        if (c[3] > 0) stack.unshift(c);
        el = el.parentElement;
      }
      for (const [r, g, b, a] of stack) {
        bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
      }
      const l1 = lum([fg[0], fg[1], fg[2]]);
      const l2 = lum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    });
    expect(errorIconContrast, `${theme.label} ArchiveViewerModal AlertTriangle contrast >= 3.0`).toBeGreaterThanOrEqual(3.0);
    findings.push({ state: `${theme.label} error`, violations: await audit(page, null) });
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);

    // 3. Extract-all in-progress + done/failed statuses
    await page.evaluate(() => { (window as any).__archiveMode = 'populated'; });
    await openArchiveViewer();
    await expect(viewer.getByText('docs/readme.txt', { exact: true })).toBeVisible();
    await viewer.getByRole('button', { name: /Extract All \(2\)/i }).click();
    await expect(viewer.getByText('50%', { exact: true })).toBeVisible();
    await expect(viewer.getByRole('button', { name: 'Cancel (0/2)', exact: true })).toBeVisible();
    findings.push({ state: `${theme.label} extract-all busy`, violations: await audit(page, null) });

    await page.evaluate(() => { (window as any).__releaseArchiveUpload(); });
    await expect(viewer.getByText('Extracted', { exact: true })).toBeVisible();
    await expect(viewer.getByText('Failed', { exact: true })).toBeVisible();
    findings.push({ state: `${theme.label} extract-all done+failed`, violations: await audit(page, null) });
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);

    // 4. Directory-only overflowing archive (scrollable-region-focusable)
    await page.evaluate(() => { (window as any).__archiveMode = 'dirs-only'; });
    await openArchiveViewer();
    await expect(viewer.getByText('folder-20', { exact: true })).toBeVisible();
    const listContainer = viewer.locator('.flex-1.overflow-y-auto.min-h-0');
    expect(await listContainer.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    findings.push({ state: `${theme.label} dirs-only`, violations: await audit(page, null) });

    expect(findings.filter(entry => entry.violations.length > 0)).toEqual([]);
  });
}

test('FileExplorer loading skeleton passes full-document axe audit', async ({ page }) => {
  await desktopFixture(page, { holdFiles: true });
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  const status = page.getByRole('status', { name: 'Loading...', exact: true });
  await expect(status).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[aria-label="Loading..."]')).toBeVisible();
  expect(await audit(page, null)).toEqual([]);
});

test('SettingsModal open over Sidebar and TransferCenter passes full-document axe landmark-unique across themes', async ({ page }) => {
  test.setTimeout(90_000);
  for (const theme of [AUDIT_THEMES[0], AUDIT_THEMES[5], AUDIT_THEMES[1], AUDIT_THEMES[3]] as const) {
    await desktopFixture(page, { populatedTransfers: true, settings: { autoUpdate: false } });
    await applyPreSeededTheme(page, theme);
    await page.goto('/');
    await expectThemeApplied(page, theme);
    await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
    await openSettings(page);
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(180);
    expect(await audit(page, null), `${theme.label} full-document Settings + Sidebar + TransferCenter`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

test('themeEngine presets dangerText selRaised, #808080/#777777/#595959 custom palettes, #888888 hover, TransferCenter, and Cyber Teal subtext pass WCAG contrast and full-document axe', async ({ page }) => {
  test.setTimeout(120_000);
  await desktopFixture(page, { populatedTransfers: true, settings: { autoUpdate: false } });
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  await openSettings(page);
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
  await expect(dialog.locator('#settings-dialog-title + p')).toHaveText('Themes');

  // (a) Check dangerText on selRaised across 5 flagged presets + Cyber Teal subtext contrast.
  for (const preset of ['Monokai', 'Forest', 'Plum', 'Cyber Teal', 'AMOLED'] as const) {
    const presetBtn = dialog.getByRole('button', { name: preset, exact: true });
    await presetBtn.click();
    await expect(presetBtn).toHaveAttribute('aria-pressed', 'true');
    const dangerOnSelRaised = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      const toRgb = (color: string): [number, number, number] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b];
      };
      const lum = ([r, g, b]: [number, number, number]) => {
        const lin = [r, g, b].map(v => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
      };
      const probe = document.createElement('div');
      probe.style.color = 'var(--color-app-danger)';
      probe.style.backgroundColor = 'color-mix(in srgb, var(--color-app-accent) 12%, var(--color-app-surface-raised))';
      document.body.appendChild(probe);
      const cs = getComputedStyle(probe);
      const fg = toRgb(cs.color);
      const bg = toRgb(cs.backgroundColor);
      probe.remove();
      const l1 = lum(fg);
      const l2 = lum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    });
    expect(dangerOnSelRaised, `${preset} dangerText on selRaised >= 4.5`).toBeGreaterThanOrEqual(4.5);

    if (preset === 'Cyber Teal') {
      const subtextContrast = await presetBtn.evaluate(btn => {
        const p = btn.querySelector('p') as HTMLElement;
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        const toRgba = (color: string): [number, number, number, number] => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
          return [r, g, b, a / 255];
        };
        const lum = ([r, g, b]: [number, number, number]) => {
          const lin = [r, g, b].map(v => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
          });
          return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
        };
        const fg = toRgba(getComputedStyle(p).color);
        let bg: [number, number, number] = [0, 0, 0];
        let el: HTMLElement | null = p;
        const stack: [number, number, number, number][] = [];
        while (el) {
          const c = toRgba(getComputedStyle(el).backgroundColor);
          if (c[3] > 0) stack.unshift(c);
          el = el.parentElement;
        }
        for (const [r, g, b, a] of stack) {
          bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
        }
        const l1 = lum([fg[0], fg[1], fg[2]]);
        const l2 = lum(bg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      });
      expect(subtextContrast, 'Cyber Teal subtext contrast >= 4.5').toBeGreaterThanOrEqual(4.5);
    }
  }

  // (b) Uniform #808080, #777777, and #595959 custom palettes + opaque #888888 hover in Dark Mode and Light Mode with TransferCenter populated.
  const transferCenter = page.getByRole('complementary', { name: 'Transfer activity', exact: true });
  for (const grayHex of ['#808080', '#777777', '#595959'] as const) {
    for (const mode of ['Dark Mode', 'Light Mode'] as const) {
      await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
      await dialog.getByRole('button', { name: 'Create New Theme', exact: true }).click();
      await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(`Gray ${grayHex} ${mode}`);
      await dialog.getByRole('group', { name: 'Base', exact: true }).getByRole('button', { name: mode, exact: true }).click();
      const textInput = (label: string) =>
        dialog.locator('input[type=text]').and(dialog.getByRole('textbox', { name: label, exact: true }));
      for (const key of ['Background', 'Surface', 'Primary', 'Text', 'Subtext']) {
        await textInput(key).fill(grayHex);
      }
      await textInput('Hover').fill('#888888');
      await dialog.getByRole('button', { name: 'General', exact: true }).click();
      await dialog.getByRole('button', { name: 'Clear', exact: true }).last().hover();
      await page.waitForTimeout(180);
      expect(await audit(page, null), `Custom ${grayHex} + #888888 hover (${mode}) in Settings General Clear:hover`).toEqual([]);

      await dialog.getByRole('button', { name: 'Done', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(transferCenter).toBeVisible();
      await expect(transferCenter.getByText('Failed', { exact: true })).toBeVisible();
      await page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true }).hover();
      await page.waitForTimeout(120);
      expect(await audit(page, null), `Custom ${grayHex} + #888888 hover (${mode}) FileListItem:hover + TransferCenter`).toEqual([]);
      await transferCenter.getByTestId('transfer-row-upload-error').hover();
      await page.waitForTimeout(120);
      expect(await audit(page, null), `Custom ${grayHex} + #888888 hover (${mode}) TransferCenter failed row:hover`).toEqual([]);
      if (!(grayHex === '#595959' && mode === 'Light Mode')) {
        await openSettings(page);
      }
    }
  }
});

async function expectPlaybackVolumeContrast(page: Page, contextLabel: string) {
  const volumeInput = page.locator('input[aria-label="Playback volume"]');
  await expect(volumeInput).toBeVisible();
  const metrics = await volumeInput.evaluate(input => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    const toRgba = (color: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const lum = ([r, g, b]: [number, number, number]) => {
      const lin = [r, g, b].map(v => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    };
    const cs = getComputedStyle(input);
    let bg: [number, number, number] = [255, 255, 255];
    let el: HTMLElement | null = input.closest('.playback-controls') as HTMLElement | null;
    const stack: [number, number, number, number][] = [];
    while (el) {
      const c = toRgba(getComputedStyle(el).backgroundColor);
      if (c[3] > 0) stack.unshift(c);
      el = el.parentElement;
    }
    for (const [r, g, b, a] of stack) {
      bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
    }
    const fgRgba = toRgba(cs.accentColor);
    const fg: [number, number, number] = [
      fgRgba[0] * fgRgba[3] + bg[0] * (1 - fgRgba[3]),
      fgRgba[1] * fgRgba[3] + bg[1] * (1 - fgRgba[3]),
      fgRgba[2] * fgRgba[3] + bg[2] * (1 - fgRgba[3]),
    ];
    const l1 = lum(fg);
    const l2 = lum(bg);
    return {
      colorScheme: cs.colorScheme,
      accentColor: cs.accentColor,
      accentContrast: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
    };
  });
  expect(metrics.colorScheme, `${contextLabel} Playback volume colorScheme`).toBe('dark');
  expect(metrics.accentColor, `${contextLabel} Playback volume accentColor`).toMatch(/^rgba?\(/);
  expect(metrics.accentContrast, `${contextLabel} Playback volume accentColor contrast >= 3.0`).toBeGreaterThanOrEqual(3.0);
}

for (const theme of AUDIT_THEMES) {
  test(`AdaptiveMediaPlayer and QualitySelector pass full-document axe contrast in ${theme.label} theme`, async ({ page }) => {
    await desktopFixture(page, { video: true, platform: 'windows' });
    await applyPreSeededTheme(page, theme);
    await page.route('http://localhost:14201/stream/**', async () => {
      // Keep MSE/media stream pending so loading overlay, QualitySelector, FfmpegInstallNotice, PlaybackControls, and shortcuts render deterministically.
    });
    await page.addInitScript(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      const makePlaybackSnapshot = (ownerId: string) => ({
        ownerId,
        items: [
          {
            mediaId: `${ownerId}:9:42`,
            ownerId,
            folderId: 9,
            messageId: 42,
            name: 'Holiday folder video.mp4',
            size: 1024,
            mimeType: 'video/mp4',
            encryptionState: 'plain',
            positionMs: 0,
            durationMs: 0,
            completed: false,
            volume: 1,
            speed: 1,
            updatedAt: 1_790_000_000_000,
            bookmarks: [{ positionMs: 5000, label: 'Intro' }],
          },
          {
            mediaId: `${ownerId}:9:43`,
            ownerId,
            folderId: 9,
            messageId: 43,
            name: 'Holiday folder audio.mp3',
            size: 1024,
            mimeType: 'audio/mpeg',
            encryptionState: 'plain',
            positionMs: 0,
            durationMs: 0,
            completed: false,
            volume: 1,
            speed: 1,
            updatedAt: 1_790_000_000_000,
            bookmarks: [{ positionMs: 5000, label: 'Intro' }],
          },
        ],
        queue: [
          {
            folderId: 9,
            messageId: 44,
            name: 'Queued clip.mp4',
            size: 2048,
            mimeType: 'video/mp4',
            encryptionState: 'plain',
          },
        ],
        preferences: { volume: 1, speed: 1 },
      });
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'cmd_get_transcode_capabilities') {
          return { available: false, variants: [], mode: 'original' };
        }
        if (command === 'cmd_get_file_activity') {
          const result = await origInvoke(command, args);
          if (Array.isArray(result)) {
            result.push({
              id: 43,
              folder_id: 9,
              ownerId: '101',
              name: 'Holiday folder audio.mp3',
              size: 1024,
              mime_type: 'audio/mpeg',
              file_ext: 'mp3',
              created_at: '2026-09-07T12:00:00Z',
              folderName: 'Photos',
              encryption_state: 'plain',
              is_favorite: false,
              type: 'audio',
            });
          }
          return result;
        }
        if (command === 'cmd_get_files') {
          const result = await origInvoke(command, args);
          if (result?.complete === true && Array.isArray(result.files)) {
            result.files.push({
              id: 43,
              folder_id: args.folderId,
              ownerId: args.ownerId,
              name: `${args.ownerId === '101' ? 'Holiday' : 'Work'} ${args.folderId === null ? 'saved' : 'folder'} audio.mp3`,
              size: 1024,
              mime_type: 'audio/mpeg',
              file_ext: 'mp3',
              created_at: '2026-09-07T12:00:00Z',
              folderName: args.folderId === null ? 'Saved Messages' : 'Photos',
              encryption_state: 'plain',
              is_favorite: false,
              type: 'audio',
            });
          }
          return result;
        }
        if (command === 'cmd_playback_read' || command === 'cmd_playback_mutate') {
          return makePlaybackSnapshot(args?.ownerId ?? '101');
        }
        return origInvoke(command, args);
      };
    });

    await page.goto('/');
    await expectThemeApplied(page, theme);
    await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Actions for Holiday folder video.mp4', exact: true }).click();
    await page.getByRole('menu', { name: 'Actions for Holiday folder video.mp4', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();

    await expect(page.locator('.viewer-overlay')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.media-viewer-file-info')).toBeVisible();
    await expect(page.getByRole('button', { name: /Original/ })).toBeVisible();
    await page.keyboard.press('d');
    await expect(page.getByText('Debug', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Bookmarks & queue', exact: true }).click();
    const bookmarkInput = page.locator('input[aria-label="Bookmark label"]');
    await expect(bookmarkInput).toBeVisible();
    await expect(page.getByRole('button', { name: '0:05 · Intro', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Queued clip.mp4', exact: true })).toBeVisible();

    const placeholderContrast = await bookmarkInput.evaluate(input => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      const toRgba = (color: string): [number, number, number, number] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
      };
      const lum = ([r, g, b]: [number, number, number]) => {
        const lin = [r, g, b].map(v => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
      };
      let bg: [number, number, number] = [0, 0, 0];
      let el: HTMLElement | null = input as HTMLElement;
      const stack: [number, number, number, number][] = [];
      while (el) {
        const c = toRgba(getComputedStyle(el).backgroundColor);
        if (c[3] > 0) stack.unshift(c);
        el = el.parentElement;
      }
      for (const [r, g, b, a] of stack) {
        bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
      }
      const fgRgba = toRgba(getComputedStyle(input, '::placeholder').color);
      const fg: [number, number, number] = [
        fgRgba[0] * fgRgba[3] + bg[0] * (1 - fgRgba[3]),
        fgRgba[1] * fgRgba[3] + bg[1] * (1 - fgRgba[3]),
        fgRgba[2] * fgRgba[3] + bg[2] * (1 - fgRgba[3]),
      ];
      const l1 = lum(fg);
      const l2 = lum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    });
    await page.waitForTimeout(180);
    expect(await audit(page, null), `${theme.label} AdaptiveMediaPlayer + QualitySelector + Debug + Bookmarks & queue`).toEqual([]);
    expect(placeholderContrast, `${theme.label} Bookmark label placeholder contrast >= 4.5`).toBeGreaterThanOrEqual(4.5);
    await expectPlaybackVolumeContrast(page, `${theme.label} AdaptiveMediaPlayer`);

    await bookmarkInput.fill('Scene 1');
    await page.getByLabel('Sleep timer', { exact: true }).selectOption('15');
    await expect(page.getByText(/Sleep timer: pauses in/)).toBeVisible();
    await page.waitForTimeout(180);
    expect(await audit(page, null), `${theme.label} AdaptiveMediaPlayer + filled bookmark + Sleep timer`).toEqual([]);

    await page.getByRole('button', { name: 'Close media player', exact: true }).click();
    await expect(page.locator('.viewer-overlay')).toHaveCount(0);

    await expect(page.getByText('Holiday folder audio.mp3', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Actions for Holiday folder audio.mp3', exact: true }).click();
    await page.getByRole('menu', { name: 'Actions for Holiday folder audio.mp3', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();

    await expect(page.locator('.viewer-overlay')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.media-viewer-file-info')).toBeVisible();
    await page.getByRole('button', { name: 'Bookmarks & queue', exact: true }).click();
    await expect(page.locator('input[aria-label="Bookmark label"]')).toBeVisible();
    await page.waitForTimeout(180);

    expect(await audit(page, null), `${theme.label} MediaPlayer audio + Bookmarks & queue`).toEqual([]);
    await expectPlaybackVolumeContrast(page, `${theme.label} MediaPlayer audio`);
  });
}

test('fullscreen AdaptiveMediaPlayer volume slider has aria-label, reveals on keyboard Tab, passes axe, and dark custom primary preserves >= 3.0:1 focus contrast', async ({ page }) => {
  await desktopFixture(page, { video: true, platform: 'windows' });
  await page.route('http://localhost:14201/stream/**', async () => {});
  await page.addInitScript(() => {
    const customDark = {
      id: 'custom-dark-blue',
      name: 'Dark Primary',
      isDark: true,
      palette: {
        bg: '#101114',
        surface: '#1b1c20',
        primary: '#0a5e89',
        secondary: '#0a5e89',
        text: '#f5f6f8',
        subtext: '#9ca3af',
        border: '#2d3139',
        hover: 'rgba(255, 255, 255, 0.06)',
      },
    };
    localStorage.setItem('user-themes', JSON.stringify([customDark]));
    localStorage.setItem('active-custom-theme-id', 'custom-dark-blue');

    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_transcode_capabilities') return { available: false, variants: [], mode: 'original' };
      if (command === 'cmd_playback_read' || command === 'cmd_playback_mutate') {
        return { ownerId: args?.ownerId ?? '101', items: [], queue: [], preferences: { volume: 1, speed: 1 } };
      }
      return origInvoke(command, args);
    };
    Element.prototype.requestFullscreen = async function () {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => this });
      document.dispatchEvent(new Event('fullscreenchange'));
    };
    document.exitFullscreen = async function () {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
      document.dispatchEvent(new Event('fullscreenchange'));
    };
  });

  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/(^| )custom-theme( |$)/);
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Actions for Holiday folder video.mp4', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder video.mp4', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();

  const overlay = page.locator('.viewer-overlay');
  await expect(overlay).toBeVisible({ timeout: 15_000 });
  await expectPlaybackVolumeContrast(page, 'custom dark #0a5e89 non-fullscreen');

  const normalVolume = overlay.getByRole('slider', { name: 'Playback volume', exact: true });
  await normalVolume.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(normalVolume).toBeFocused();
  const normalFocusContrast = await normalVolume.evaluate(el => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    const toRgb = (c: string): [number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b];
    };
    const lum = ([r, g, b]: [number, number, number]) => {
      const lin = [r, g, b].map(v => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    };
    const fg = toRgb(getComputedStyle(el).outlineColor);
    const bg: [number, number, number] = [16, 17, 20];
    const l1 = lum(fg);
    const l2 = lum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
  expect(normalFocusContrast, 'custom dark #0a5e89 non-fullscreen :focus-visible contrast >= 3.0').toBeGreaterThanOrEqual(3.0);

  await overlay.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect(overlay.getByRole('button', { name: 'Exit fullscreen', exact: true }).first()).toBeVisible();
  const fsSlider = overlay.getByRole('slider', { name: 'Playback volume', exact: true });
  await expect(fsSlider).toHaveCount(1);
  // Keyboard Tab to fullscreen volume slider must reveal it beyond 0px width and opacity 0
  await fsSlider.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(fsSlider).toBeFocused();
  await expect.poll(async () => fsSlider.evaluate(el => {
    const parent = el.parentElement!;
    const rect = parent.getBoundingClientRect();
    const cs = getComputedStyle(parent);
    return { width: rect.width, opacity: Number(cs.opacity) };
  })).toEqual({ width: 80, opacity: 1 });
  const fsFocusContrast = await fsSlider.evaluate(el => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    const toRgb = (c: string): [number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b];
    };
    const lum = ([r, g, b]: [number, number, number]) => {
      const lin = [r, g, b].map(v => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    };
    const fg = toRgb(getComputedStyle(el).outlineColor);
    const bg: [number, number, number] = [5, 6, 8];
    const l1 = lum(fg);
    const l2 = lum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
  expect(fsFocusContrast, 'custom dark #0a5e89 fullscreen :focus-visible contrast >= 3.0').toBeGreaterThanOrEqual(3.0);
  expect(await audit(page, '.viewer-overlay')).toEqual([]);
});

test('AdaptiveMediaPlayer and MediaPlayer expose dialog semantics, trap Tab focus without background LazyTooltip overlap, and allow Escape from volume slider and speed select', async ({ page }) => {
  await desktopFixture(page, { video: true, platform: 'windows' });
  await page.route('http://localhost:14201/stream/**', async () => {});
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    const files = [
      {
        id: 42,
        folder_id: 9,
        ownerId: '101',
        name: 'Holiday folder video.mp4',
        size: 1024,
        mime_type: 'video/mp4',
        file_ext: 'mp4',
        created_at: '2026-09-07T12:00:00Z',
        folderName: 'Photos',
        encryption_state: 'plain',
        is_favorite: false,
        type: 'video',
      },
      {
        id: 43,
        folder_id: 9,
        ownerId: '101',
        name: 'Holiday folder audio.mp3',
        size: 1024,
        mime_type: 'audio/mpeg',
        file_ext: 'mp3',
        created_at: '2026-09-07T12:00:00Z',
        folderName: 'Photos',
        encryption_state: 'plain',
        is_favorite: false,
        type: 'audio',
      },
    ];
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_files') {
        const result = { ownerId: args?.ownerId ?? '101', folderId: args?.folderId ?? 9, requestId: args?.requestId ?? 'req', files };
        (window as any).__desktopTest.emit('folder-load-chunk', result);
        return { ...result, complete: true };
      }
      if (command === 'cmd_get_file_activity') return files;
      if (command === 'cmd_get_transcode_capabilities') return { available: false, variants: [], mode: 'original' };
      if (command === 'cmd_playback_read' || command === 'cmd_playback_mutate') {
        return { ownerId: args?.ownerId ?? '101', items: [], queue: [], preferences: { volume: 1, speed: 1 } };
      }
      return origInvoke(command, args);
    };
    Element.prototype.requestFullscreen = async function () {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => this });
      document.dispatchEvent(new Event('fullscreenchange'));
    };
    document.exitFullscreen = async function () {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
      document.dispatchEvent(new Event('fullscreenchange'));
    };
  });

  await page.goto('/');
  await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });

  const verifyFocusTrapped = async (overlayLocator: ReturnType<typeof page.locator>) => {
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab');
      const inside = await overlayLocator.evaluate(el => el.contains(document.activeElement));
      expect(inside, `Tab step ${i + 1} must stay inside .viewer-overlay`).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await overlayLocator.evaluate(el => el.contains(document.activeElement))).toBe(true);
  };

  // 1. AdaptiveMediaPlayer (.mp4)
  await page.getByRole('button', { name: 'Actions for Holiday folder video.mp4', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder video.mp4', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();

  const videoDialog = page.getByRole('dialog', { name: 'Holiday folder video.mp4', exact: true });
  await expect(videoDialog).toBeVisible({ timeout: 15_000 });
  await expect(videoDialog).toHaveAttribute('aria-modal', 'true');
  await verifyFocusTrapped(videoDialog);

  // Background Preferences button hover must NOT pop LazyTooltip over .viewer-overlay or swallow Escape
  await page.getByRole('button', { name: 'Preferences', exact: true }).hover({ force: true });
  await page.waitForTimeout(260);
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  // Escape from Playback speed <select> closes AdaptiveMediaPlayer
  await videoDialog.getByLabel('Playback speed', { exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(videoDialog).toHaveCount(0);

  // Reopen AdaptiveMediaPlayer -> Escape from non-fullscreen Playback volume <input type="range"> closes player
  await page.getByRole('button', { name: 'Actions for Holiday folder video.mp4', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder video.mp4', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  await expect(videoDialog).toBeVisible({ timeout: 15_000 });
  await videoDialog.getByRole('slider', { name: 'Playback volume', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(videoDialog).toHaveCount(0);

  // Reopen -> Fullscreen -> Escape from fullscreen Playback volume <input type="range"> exits fullscreen first, then closes
  await page.getByRole('button', { name: 'Actions for Holiday folder video.mp4', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder video.mp4', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  await expect(videoDialog).toBeVisible({ timeout: 15_000 });
  await videoDialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect(videoDialog.getByRole('button', { name: 'Exit fullscreen', exact: true }).first()).toBeVisible();
  const fsVolume = videoDialog.getByRole('slider', { name: 'Playback volume', exact: true });
  await fsVolume.focus();
  await page.keyboard.press('Escape');
  await expect(videoDialog.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();
  await expect(videoDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(videoDialog).toHaveCount(0);

  // 2. MediaPlayer (.mp3 audio)
  await page.getByRole('button', { name: 'Actions for Holiday folder audio.mp3', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder audio.mp3', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();

  const audioDialog = page.getByRole('dialog', { name: 'Holiday folder audio.mp3', exact: true });
  await expect(audioDialog).toBeVisible({ timeout: 15_000 });
  await expect(audioDialog).toHaveAttribute('aria-modal', 'true');
  await verifyFocusTrapped(audioDialog);

  await audioDialog.getByRole('slider', { name: 'Playback volume', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(audioDialog).toHaveCount(0);

  await page.getByRole('button', { name: 'Actions for Holiday folder audio.mp3', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder audio.mp3', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  await expect(audioDialog).toBeVisible({ timeout: 15_000 });
  await audioDialog.getByLabel('Playback speed', { exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(audioDialog).toHaveCount(0);
});

test('MediaPlayer (.mkv and .mp3) exits fullscreen first on Escape and syncs webview DOM fullscreenchange fallback', async ({ page }) => {
  await desktopFixture(page, { video: true, platform: 'windows' });
  await page.route('http://localhost:14201/stream/**', async () => {});
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__rejectWindowFullscreen = false;
    const files = [
      {
        id: 44,
        folder_id: 9,
        ownerId: '101',
        name: 'Holiday folder clip.mkv',
        size: 1024,
        mime_type: 'video/x-matroska',
        file_ext: 'mkv',
        created_at: '2026-09-07T12:00:00Z',
        folderName: 'Photos',
        encryption_state: 'plain',
        is_favorite: false,
        type: 'video',
      },
      {
        id: 43,
        folder_id: 9,
        ownerId: '101',
        name: 'Holiday folder audio.mp3',
        size: 1024,
        mime_type: 'audio/mpeg',
        file_ext: 'mp3',
        created_at: '2026-09-07T12:00:00Z',
        folderName: 'Photos',
        encryption_state: 'plain',
        is_favorite: false,
        type: 'audio',
      },
    ];
    tauri.invoke = async (command: string, args?: any) => {
      if ((command === 'plugin:window|set_fullscreen' || command === 'plugin:window|is_fullscreen') && (window as any).__rejectWindowFullscreen) {
        throw new Error('window fullscreen unavailable');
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
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => this });
      document.dispatchEvent(new Event('fullscreenchange'));
    };
    document.exitFullscreen = async function () {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
      document.dispatchEvent(new Event('fullscreenchange'));
    };
  });

  await page.goto('/');
  await expect(page.getByText('Holiday folder clip.mkv', { exact: true })).toBeVisible({ timeout: 30_000 });

  // 1. .mkv with Tauri window fullscreen: 1st Escape exits fullscreen, 2nd Escape closes MediaPlayer
  await page.getByRole('button', { name: 'Actions for Holiday folder clip.mkv', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder clip.mkv', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  const mkvDialog = page.getByRole('dialog', { name: 'Holiday folder clip.mkv', exact: true });
  await expect(mkvDialog).toBeVisible({ timeout: 15_000 });
  await mkvDialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect(mkvDialog.getByRole('button', { name: 'Exit fullscreen', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(mkvDialog).toBeVisible();
  await expect(mkvDialog.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(mkvDialog).toHaveCount(0);

  // 2. .mkv with plugin:window|set_fullscreen rejecting -> webview DOM fullscreenchange fallback
  await page.evaluate(() => { (window as any).__rejectWindowFullscreen = true; });
  await page.getByRole('button', { name: 'Actions for Holiday folder clip.mkv', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder clip.mkv', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  await expect(mkvDialog).toBeVisible({ timeout: 15_000 });
  await mkvDialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await expect(mkvDialog.getByRole('button', { name: 'Exit fullscreen', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await expect(mkvDialog).toBeVisible();
  await expect(mkvDialog.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(mkvDialog).toHaveCount(0);

  // 3. .mp3 audio with webview DOM fullscreenchange fallback
  await page.getByRole('button', { name: 'Actions for Holiday folder audio.mp3', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder audio.mp3', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  const mp3Dialog = page.getByRole('dialog', { name: 'Holiday folder audio.mp3', exact: true });
  await expect(mp3Dialog).toBeVisible({ timeout: 15_000 });
  await mp3Dialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await expect(mp3Dialog.getByRole('button', { name: 'Exit fullscreen', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await expect(mp3Dialog).toBeVisible();
  await expect(mp3Dialog.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(mp3Dialog).toHaveCount(0);
});

test('MediaPlayer and AdaptiveMediaPlayer exit Tauri fullscreen on close button and preserve fullscreen across handoff', async ({ page }) => {
  await desktopFixture(page, { video: true, platform: 'windows' });
  await page.route('http://localhost:14201/stream/**', async () => {});
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__tauriFsActive = false;
    (window as any).__tauriFsCalls = [] as boolean[];
    (window as any).__holdStreamInfo = false;
    let releaseStreamInfo: (() => void) | null = null;
    (window as any).__releaseStreamInfo = () => {
      const fn = releaseStreamInfo;
      releaseStreamInfo = null;
      fn?.();
    };
    const files = [
      {
        id: 44,
        folder_id: 9,
        ownerId: '101',
        name: 'Holiday folder clip.mkv',
        size: 1024,
        mime_type: 'video/x-matroska',
        file_ext: 'mkv',
        created_at: '2026-09-07T12:00:00Z',
        folderName: 'Photos',
        encryption_state: 'plain',
        is_favorite: false,
        type: 'video',
      },
      {
        id: 45,
        folder_id: 9,
        ownerId: '101',
        name: 'Holiday folder video.mp4',
        size: 2048,
        mime_type: 'video/mp4',
        file_ext: 'mp4',
        created_at: '2026-09-08T12:00:00Z',
        folderName: 'Photos',
        encryption_state: 'plain',
        is_favorite: false,
        type: 'video',
      },
      {
        id: 46,
        folder_id: 9,
        ownerId: '101',
        name: 'Holiday folder photo.jpg',
        size: 512,
        mime_type: 'image/jpeg',
        file_ext: 'jpg',
        created_at: '2026-09-09T12:00:00Z',
        folderName: 'Photos',
        encryption_state: 'plain',
        is_favorite: false,
        type: 'image',
      },
    ];
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'plugin:window|set_fullscreen') {
        const next = Boolean(args?.value);
        (window as any).__tauriFsActive = next;
        (window as any).__tauriFsCalls.push(next);
        return null;
      }
      if (command === 'plugin:window|is_fullscreen') {
        return Boolean((window as any).__tauriFsActive);
      }
      if (command === 'cmd_get_stream_info' && (window as any).__holdStreamInfo) {
        await new Promise<void>((resolve) => {
          releaseStreamInfo = resolve;
        });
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
      throw new Error('DOM fullscreen unavailable');
    };
  });

  await page.goto('/');
  await expect(page.getByText('Holiday folder clip.mkv', { exact: true })).toBeVisible({ timeout: 30_000 });

  // 1. Clicking X (Close media player) while in .mkv Tauri fullscreen exits Tauri fullscreen
  await page.getByRole('button', { name: 'Actions for Holiday folder clip.mkv', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder clip.mkv', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  const mkvDialog = page.getByRole('dialog', { name: 'Holiday folder clip.mkv', exact: true });
  await expect(mkvDialog).toBeVisible({ timeout: 15_000 });
  await mkvDialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect(mkvDialog.getByRole('button', { name: 'Exit fullscreen', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__tauriFsActive)).toBe(true);
  await mkvDialog.getByRole('button', { name: 'Close media player', exact: true }).click();
  await expect(mkvDialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).__tauriFsActive)).toBe(false);

  // 2. MediaPlayer -> AdaptiveMediaPlayer handoff preserves Tauri fullscreen; 1st Escape exits FS; X exits FS
  await page.evaluate(() => { (window as any).__holdStreamInfo = true; });
  await page.getByRole('button', { name: 'Actions for Holiday folder video.mp4', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder video.mp4', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  const mp4Dialog = page.getByRole('dialog', { name: 'Holiday folder video.mp4', exact: true });
  await expect(mp4Dialog).toBeVisible({ timeout: 15_000 });
  await mp4Dialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect(mp4Dialog.getByRole('button', { name: 'Exit fullscreen', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__tauriFsActive)).toBe(true);

  // Release cmd_get_stream_info to trigger handoff to AdaptiveMediaPlayer
  await page.evaluate(() => {
    (window as any).__holdStreamInfo = false;
    (window as any).__releaseStreamInfo();
  });
  await expect(mp4Dialog.getByText('Preparing stream...')).toHaveCount(0, { timeout: 15_000 });
  await expect(mp4Dialog.getByRole('button', { name: 'Exit fullscreen', exact: true }).first()).toBeVisible({ timeout: 15_000 });
  await expect(mp4Dialog.getByRole('button', { name: 'Enter fullscreen', exact: true })).toHaveCount(0);

  // 1st Escape exits Tauri fullscreen without closing AdaptiveMediaPlayer
  await page.keyboard.press('Escape');
  await expect(mp4Dialog).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__tauriFsActive)).toBe(false);
  await expect(mp4Dialog.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();

  // Re-enter Tauri fullscreen in AdaptiveMediaPlayer, then click X -> closes AND exits Tauri fullscreen
  await mp4Dialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__tauriFsActive)).toBe(true);
  await expect(mp4Dialog.getByRole('button', { name: 'Exit fullscreen', exact: true }).first()).toBeVisible();
  await mp4Dialog.getByRole('button', { name: 'Close media player', exact: true }).first().click();
  await expect(mp4Dialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).__tauriFsActive)).toBe(false);

  // 3. Re-open .mp4 normally (not fullscreen), enter Tauri fullscreen in AdaptiveMediaPlayer,
  //    then navigate Previous to .mkv (AdaptiveMediaPlayer -> MediaPlayer): fullscreen must stay
  //    synced so Exit fullscreen stays visible and X closes + exits Tauri fullscreen.
  await page.getByRole('button', { name: 'Actions for Holiday folder video.mp4', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Holiday folder video.mp4', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
  await expect(mp4Dialog).toBeVisible({ timeout: 15_000 });
  await expect(mp4Dialog.getByText('Preparing stream...')).toHaveCount(0, { timeout: 15_000 });
  await mp4Dialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__tauriFsActive)).toBe(true);
  await expect(mp4Dialog.getByRole('button', { name: 'Exit fullscreen', exact: true }).first()).toBeVisible();

  await mp4Dialog.getByRole('button', { name: 'Next file', exact: true }).click();
  await expect(mkvDialog).toBeVisible({ timeout: 15_000 });
  await expect(mkvDialog.getByRole('button', { name: 'Exit fullscreen', exact: true })).toBeVisible();
  await expect(mkvDialog.getByRole('button', { name: 'Enter fullscreen', exact: true })).toHaveCount(0);

  // 4. Navigating from fullscreen MediaPlayer (.mkv) to a non-media file (.jpg PreviewModal)
  //    unmounts MediaPlayer without handleClose and must still exit Tauri fullscreen.
  await mkvDialog.getByRole('button', { name: 'Next file', exact: true }).click();
  await expect(mkvDialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => (window as any).__tauriFsActive)).toBe(false);
  await page.getByRole('button', { name: 'Close preview', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Close preview', exact: true })).toHaveCount(0);
});

test('TransferCenter allComplete banner passes axe across dark, light, and custom themes', async ({ page }) => {
  for (const theme of [AUDIT_THEMES[0], AUDIT_THEMES[5], AUDIT_THEMES[3]] as const) {
    await desktopFixture(page, { populatedTransfers: true });
    await applyPreSeededTheme(page, theme);
    await page.addInitScript(() => {
      const state = (window as any).__desktopTest;
      state.jobs = [
        {
          id: 'done-1', direction: 'upload', kind: 'local_upload', status: 'completed',
          filename: 'Done.jpg', path: '/fixture/Done.jpg', ownerId: '101', folderId: 9,
          progress: 100, transferredBytes: 1000, totalBytes: 1000, speedBytesPerSec: 0,
          queuePosition: 0, revision: 1, createdAt: 1, updatedAt: 1,
        },
      ];
    });
    await page.goto('/');
    await expectThemeApplied(page, theme);
    const center = page.getByTestId('transfer-center');
    await expect(center).toBeVisible();
    await expect(center.locator('[role="status"]', { hasText: 'Completed' })).toBeVisible();
    expect(await audit(page, 'aside[aria-label="Transfer activity"]'), `${theme.label} allComplete TransferCenter`).toEqual([]);
  }
});

test('RTL (ar) interactive TopBar overlays, TransferCenter, SidebarFolderMenu, and ContextMenu clamp within viewport and pass axe', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 720 });
  await desktopFixture(page, {
    populatedTransfers: true,
    settings: { language: 'ar' },
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_groups') {
        return [{ id: 1, name: 'Work', color_hex: '#2aabee' }];
      }
      return origInvoke(command, args);
    };
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  // 1. TransferCenter RTL (<details>, RetryFailedUploadsButton, TransferSortControl) + axe
  const center = page.getByTestId('transfer-center');
  await expect(center).toBeVisible();
  await center.locator('summary').first().click();
  await expect(center.locator('dl').first()).toBeVisible();
  expect(await audit(page, null), 'RTL dashboard + expanded TransferCenter').toEqual([]);

  // 2. TopBarFilterPopover RTL alignment and bounds
  const filterBtn = page.locator('button[data-file-filter-trigger]').first();
  await filterBtn.click();
  const filterPanel = page.locator('#search-filter-panel');
  await expect(filterPanel).toBeVisible();
  const filterBox = (await filterPanel.boundingBox())!;
  expect(filterBox.x).toBeGreaterThanOrEqual(0);
  expect(filterBox.x + filterBox.width).toBeLessThanOrEqual(1000);
  expect(await audit(page, null), 'RTL TopBarFilterPopover').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(filterPanel).toHaveCount(0);

  // 2b. TopBarSortPopover RTL alignment, bounds, and axe
  const sortBtn = page.getByRole('button', { name: 'ترتيب الملفات', exact: true });
  await sortBtn.click();
  const sortPopover = page.locator('[role="dialog"][data-open]').filter({ has: page.locator('[role="group"]') });
  await expect(sortPopover).toBeVisible();
  const sortBox = (await sortPopover.boundingBox())!;
  expect(sortBox.x).toBeGreaterThanOrEqual(0);
  expect(sortBox.x + sortBox.width).toBeLessThanOrEqual(1000);
  expect(await audit(page, null), 'RTL TopBarSortPopover').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(sortPopover).toHaveCount(0);

  // 3. TopBarMoreMenu RTL open & arrow nav
  await page.locator('header button[aria-haspopup="menu"]').click();
  const openMenu = page.locator('[role="menu"][data-open]');
  await expect(openMenu).toBeVisible();
  const moreBox = (await openMenu.boundingBox())!;
  expect(moreBox.x).toBeGreaterThanOrEqual(0);
  expect(moreBox.x + moreBox.width).toBeLessThanOrEqual(1000);
  await page.keyboard.press('ArrowDown');
  await expect(openMenu.getByRole('menuitem').first()).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);

  // 4. SidebarFolderMenu RTL clamping and arrow navigation
  const photosRow = page.getByRole('group', { name: 'Photos', exact: true });
  await photosRow.click({ button: 'right', position: { x: 24, y: 16 } });
  await expect(openMenu).toBeVisible();
  const folderMenuBox = (await openMenu.boundingBox())!;
  expect(folderMenuBox.x).toBeGreaterThanOrEqual(0);
  expect(folderMenuBox.x + folderMenuBox.width).toBeLessThanOrEqual(1000);
  await page.keyboard.press('ArrowDown');
  await expect(openMenu.getByRole('menuitem').first()).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);

  // 5. File ContextMenu RTL clamping and arrow navigation
  const fileRow = page.getByRole('group', { name: 'Holiday folder photo.jpg', exact: true });
  await fileRow.click({ button: 'right', position: { x: 24, y: 16 } });
  await expect(openMenu).toBeVisible();
  const ctxBox = (await openMenu.boundingBox())!;
  expect(ctxBox.x).toBeGreaterThanOrEqual(0);
  expect(ctxBox.x + ctxBox.width).toBeLessThanOrEqual(1000);
  await page.keyboard.press('ArrowDown');
  await expect(openMenu.getByRole('menuitem').first()).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

