import { expect, test, type Page } from '@playwright/test';
import axe from 'axe-core';

async function openGallery(page: Page) {
  await page.goto('/?design-gallery');
  await expect(page.getByRole('heading', { name: 'Quiet Utility gallery' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test('light comfortable LTR gallery', async ({ page }) => {
  await openGallery(page);
  await page.getByRole('group', { name: 'Theme preference' }).getByRole('button', { name: 'Light' }).click();
  await expect(page.locator('main[data-density="comfortable"]')).toHaveScreenshot('gallery-light-comfortable-ltr.png', { fullPage: true });
});

test('dark compact RTL gallery', async ({ page }) => {
  await openGallery(page);
  await page.getByRole('group', { name: 'Theme preference' }).getByRole('button', { name: 'Dark' }).click();
  await page.getByRole('group', { name: 'Density' }).getByRole('button', { name: 'Compact' }).click();
  await page.getByRole('group', { name: 'Layout direction' }).getByRole('button', { name: 'RTL' }).click();
  await expect(page.locator('main[data-density="compact"]')).toHaveScreenshot('gallery-dark-compact-rtl.png', { fullPage: true });
});

test('focus treatment remains visible', async ({ page }) => {
  await openGallery(page);
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus-visible')).toBeVisible();
  await expect(page.locator('main')).toHaveScreenshot('gallery-keyboard-focus.png', { fullPage: true });
});

test('Japanese CJK strings fit the narrow locale fixture', async ({ page }) => {
  await page.goto('/?design-gallery&locale-stress');
  await expect(page.getByRole('heading', { name: 'Quiet Utility gallery' })).toBeVisible();
  await page.getByLabel('Audit language').selectOption('ja');
  const card = page.getByTestId('localized-offline-card');
  await expect(card).toHaveAttribute('data-language-ready', 'ja');
  await expect(card).toContainText('オフラインファイル');
  await expect(card).toContainText('最近開いた暗号化されていないファイル');
  const overflows = await card.evaluate(
    element => element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight,
  );
  expect(overflows, 'Japanese locale fixture should not overflow').toBe(false);
  await expect(card).toHaveScreenshot('gallery-japanese-cjk.png', { maxDiffPixelRatio: 0.04 });
});

test('new regional language strings fit the narrow locale fixture', async ({ page }) => {
  await page.goto('/?design-gallery&locale-stress');
  await expect(page.getByRole('heading', { name: 'Quiet Utility gallery' })).toBeVisible();
  const card = page.getByTestId('localized-offline-card');

  for (const locale of ['bn-BD', 'th-TH', 'fil-PH', 'zh-TW', 'uk-UA', 'pl-PL', 'fa-IR', 'ur-PK', 'ms-MY']) {
    await page.getByLabel('Audit language').selectOption(locale);
    await expect(card).toHaveAttribute('data-language-ready', locale);
    await expect(card).toBeVisible();
    const overflows = await card.evaluate(element => element.scrollWidth > element.clientWidth);
    expect(overflows, `${locale} locale fixture should not overflow`).toBe(false);
  }
});

test('desktop sponsor card renders without external creative dependencies', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        invoke: async (command: string) => {
          if (command === 'cmd_get_supporter_status') return {
            state: 'inactive', ad_free: false, message: '', terms_version: '2026-08-11',
            terms_url: null, expires_at: null, offline_until: null, recovery_code_saved: false,
          };
          throw new Error(`Unexpected native command: ${command}`);
        },
      },
    });
  });
  await page.goto('/?design-gallery&sponsor-preview');
  await expect(page.getByRole('heading', { name: 'Sponsor placement preview' })).toBeVisible();

  const banner = page.getByRole('complementary', { name: /Sponsored advertisement/ });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('A quick message from our sponsor');
  await expect(banner).toContainText('Closes in 10s');

  const layout = await banner.evaluate(element => ({
    width: element.getBoundingClientRect().width,
    fitsHorizontally: element.scrollWidth <= element.clientWidth,
    fitsVertically: element.scrollHeight <= element.clientHeight,
    hasIframe: element.querySelector('iframe') !== null,
  }));
  expect(layout.width).toBe(300);
  expect(layout.fitsHorizontally).toBe(true);
  expect(layout.fitsVertically).toBe(true);
  expect(layout.hasIframe).toBe(false);
});

test('axe accessibility audit has no violation groups', async ({ page }) => {
  await page.goto('/?design-gallery&a11y-audit');
  await expect(page.getByRole('heading', { name: 'Quiet Utility gallery' })).toBeVisible();
  await page.locator('html[data-axe-audit-status="complete"]').waitFor({ timeout: 15_000 });
  const result = await page.evaluate(() => window.__TELEGRAM_DRIVE_AXE_RESULTS__ as {
    violations?: Array<{ id: string; description: string }>;
  });
  expect(result.violations ?? []).toEqual([]);
});

for (const fixture of ['auth', 'dashboard', 'settings', 'dialog', 'mobile']) {
  test(`real ${fixture} screen passes axe`, async ({ page }) => {
    await page.goto(`/?a11y-fixture=${fixture}&a11y-audit`);
    await page.locator(`html[data-a11y-fixture-ready="${fixture}"]`).waitFor({ timeout: 15_000 });
    await page.locator('html[data-axe-audit-status="complete"]').waitFor({ timeout: 15_000 });
    const result = await page.evaluate(() => window.__TELEGRAM_DRIVE_AXE_RESULTS__ as {
      violations?: Array<{ id: string; description: string; nodes: unknown[] }>;
    });
    expect(result.violations ?? []).toEqual([]);
  });
}

test('settings dialog traps focus and closes with Escape', async ({ page }) => {
  await page.goto('/?a11y-fixture=settings');
  const dialog = page.getByRole('dialog', { name: /Settings/i });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(dialog.locator(':focus')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('share dialog retains a keyboard-operable close path', async ({ page }) => {
  await page.goto('/?a11y-fixture=dialog');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(dialog.locator(':focus')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('mobile primary navigation is keyboard operable', async ({ page }) => {
  await page.goto('/?a11y-fixture=mobile');
  const navigation = page.getByRole('navigation', { name: 'Primary' });
  await expect(navigation).toBeVisible();
  const transfers = navigation.getByRole('button', { name: /Transfers/i });
  await transfers.focus();
  await page.keyboard.press('Enter');
  await expect(transfers).toHaveAttribute('aria-current', 'page');
});

async function openOverlayPreview(page: Page) {
  await page.goto('/?design-gallery&overlay-preview');
  await expect(page.getByRole('heading', { name: 'Quiet Utility gallery' })).toBeVisible();
  await expect(page.getByTestId('overlay-preview-fixture')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function auditOverlay(page: Page, selector: string) {
  await page.evaluate(async () => {
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map((animation) => animation.finished),
    );
  });
  const hasAxe = await page.evaluate(() => Boolean((window as { axe?: unknown }).axe));
  if (!hasAxe) {
    await page.addScriptTag({ content: axe.source });
  }
  return page.evaluate(async (targetSelector) => {
    const result = await (window as any).axe.run(targetSelector);
    return result.violations.map((violation: any) => ({
      id: violation.id,
      nodes: violation.nodes.map((node: any) => ({
        target: node.target,
        html: node.html,
        failureSummary: node.failureSummary,
      })),
    }));
  }, selector);
}

test('overlay preview fixture passes initial axe audit', async ({ page }) => {
  await page.goto('/?design-gallery&overlay-preview&a11y-audit');
  await expect(page.getByTestId('overlay-preview-fixture')).toBeVisible();
  await page.locator('html[data-axe-audit-status="complete"]').waitFor({ timeout: 15_000 });
  const result = await page.evaluate(() => window.__TELEGRAM_DRIVE_AXE_RESULTS__ as {
    violations?: Array<{ id: string; description: string }>;
  });
  expect(result.violations ?? []).toEqual([]);
});

test('ui Dialog traps Tab focus, closes on Escape, and restores trigger focus', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openOverlayPreview(page);

  const trigger = page.getByTestId('overlay-dialog-trigger');
  await trigger.click();

  const dialog = page.getByTestId('overlay-dialog-content');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('role', 'dialog');

  const input = page.getByTestId('overlay-dialog-input');
  const closeBtn = page.getByTestId('overlay-dialog-close');

  await input.focus();
  await expect(input).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(closeBtn).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(input).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(closeBtn).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(errors.filter((message) => !message.includes('transformCallback'))).toEqual([]);
});

test('ui AlertDialog ignores backdrop click, dismisses on Cancel/Action/Escape, and restores focus', async ({ page }) => {
  await openOverlayPreview(page);

  const trigger = page.getByTestId('overlay-alert-trigger');
  await trigger.click();

  const alertDialog = page.getByTestId('overlay-alert-content');
  await expect(alertDialog).toBeVisible();
  await expect(alertDialog).toHaveAttribute('role', 'alertdialog');

  // Backdrop click at top-left viewport corner must NOT dismiss AlertDialog
  await page.mouse.click(8, 8);
  await expect(alertDialog).toBeVisible();

  await page.getByTestId('overlay-alert-cancel').click();
  await expect(alertDialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(alertDialog).toBeVisible();
  await page.getByTestId('overlay-alert-action').click();
  await expect(alertDialog).toBeHidden();
  await expect(page.getByTestId('overlay-last-action')).toContainText('Alert confirmed');

  await trigger.click();
  await expect(alertDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(alertDialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('ui Popover dismisses on outside click and Escape while restoring focus', async ({ page }) => {
  await openOverlayPreview(page);

  const trigger = page.getByTestId('overlay-popover-trigger');
  await trigger.click();

  const popover = page.getByTestId('overlay-popover-content');
  await expect(popover).toBeVisible();

  await page.getByRole('heading', { name: 'Quiet Utility gallery' }).click();
  await expect(popover).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(popover).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('ui DropdownMenu supports ArrowDown, Checkbox/Radio selection, Submenu in LTR & RTL, and Escape', async ({ page }) => {
  await openOverlayPreview(page);

  const trigger = page.getByTestId('overlay-dropdown-trigger');
  await trigger.click();

  const menu = page.getByTestId('overlay-dropdown-content');
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute('role', 'menu');
  await expect(menu).toHaveAttribute('dir', 'ltr');

  const item1 = page.getByTestId('overlay-dropdown-item-1');
  const checkbox = page.getByTestId('overlay-dropdown-checkbox');
  const radioA = page.getByTestId('overlay-dropdown-radio-a');
  const radioB = page.getByTestId('overlay-dropdown-radio-b');
  const subTrigger = page.getByTestId('overlay-dropdown-sub-trigger');
  const subMenu = page.getByTestId('overlay-dropdown-sub-content');

  await page.keyboard.press('ArrowDown');
  await expect(item1).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('ArrowDown');
  await expect(checkbox).toHaveAttribute('data-highlighted', '');

  const beforeChecked = await checkbox.getAttribute('aria-checked');
  await checkbox.click();
  await expect(checkbox).toHaveAttribute('aria-checked', beforeChecked === 'true' ? 'false' : 'true');
  await expect(menu).toBeVisible();

  await radioB.click();
  await expect(radioA).toHaveAttribute('aria-checked', 'false');
  await expect(radioB).toHaveAttribute('aria-checked', 'true');

  // LTR Submenu: ArrowRight opens, ArrowLeft closes
  await subTrigger.hover();
  await expect(subTrigger).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('ArrowRight');
  await expect(subMenu).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(subMenu).toBeHidden();

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  // RTL Submenu: dir="rtl" on portals, ArrowRight does NOT open, ArrowLeft opens
  await page.getByRole('group', { name: 'Layout direction' }).getByRole('button', { name: 'RTL' }).click();
  await trigger.click();
  await expect(menu).toHaveAttribute('dir', 'rtl');
  await subTrigger.hover();
  await expect(subTrigger).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('ArrowRight');
  await expect(subMenu).toBeHidden();
  await page.keyboard.press('ArrowLeft');
  await expect(subMenu).toBeVisible();
  await expect(subMenu).toHaveAttribute('dir', 'rtl');
  await page.keyboard.press('ArrowRight');
  await expect(subMenu).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('ui ContextMenu opens on right-click, supports checkbox/radio/submenu keyboard & pointer flows, and closes on Escape', async ({ page }) => {
  await openOverlayPreview(page);

  const surface = page.getByTestId('overlay-context-trigger');
  const menu = page.getByTestId('overlay-context-content');

  await surface.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute('role', 'menu');
  await expect(menu).toHaveAttribute('dir', 'ltr');

  // Checkbox toggle keeps menu open and flips aria-checked
  const checkbox = page.getByTestId('overlay-context-checkbox');
  await expect(checkbox).toHaveAttribute('aria-checked', 'false');
  await checkbox.click();
  await expect(checkbox).toHaveAttribute('aria-checked', 'true');
  await expect(menu).toBeVisible();

  // Radio selection switches checked item
  const radioA = page.getByTestId('overlay-context-radio-a');
  const radioB = page.getByTestId('overlay-context-radio-b');
  await expect(radioA).toHaveAttribute('aria-checked', 'true');
  await expect(radioB).toHaveAttribute('aria-checked', 'false');
  await radioB.click();
  await expect(radioA).toHaveAttribute('aria-checked', 'false');
  await expect(radioB).toHaveAttribute('aria-checked', 'true');
  await expect(menu).toBeVisible();

  // Submenu keyboard open/close in LTR: ArrowRight opens, ArrowLeft closes
  const subTrigger = page.getByTestId('overlay-context-sub-trigger');
  const subMenu = page.getByTestId('overlay-context-sub-content');
  await subTrigger.hover();
  await expect(subTrigger).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('ArrowRight');
  await expect(subMenu).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(subMenu).toBeHidden();

  // Re-open submenu and activate item
  await page.keyboard.press('ArrowRight');
  await expect(subMenu).toBeVisible();
  await page.getByTestId('overlay-context-sub-item-1').click();
  await expect(menu).toBeHidden();
  await expect(page.getByTestId('overlay-last-action')).toContainText('Context move Documents');

  // Standard item activation closes menu
  await surface.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await page.getByTestId('overlay-context-item').click();
  await expect(menu).toBeHidden();
  await expect(page.getByTestId('overlay-last-action')).toContainText('Context download');

  // Escape closes menu
  await surface.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('ui Tooltip opens on hover and keyboard Tab focus with role="tooltip" and aria-describedby', async ({ page }) => {
  await openOverlayPreview(page);

  const trigger = page.getByTestId('overlay-tooltip-trigger');
  const tooltip = page.getByTestId('overlay-tooltip-content');

  await expect(trigger).not.toHaveAttribute('aria-describedby', /.+/);

  await trigger.hover();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveAttribute('data-open', '');
  await expect(tooltip).toHaveAttribute('role', 'tooltip');
  const tooltipId = await tooltip.getAttribute('id');
  expect(tooltipId).toBeTruthy();
  const hoverDescribedBy = await trigger.getAttribute('aria-describedby');
  expect(hoverDescribedBy?.split(/\s+/)).toContain(tooltipId);

  await page.mouse.move(8, 8);
  await expect(tooltip).toBeHidden();
  await expect(trigger).not.toHaveAttribute('aria-describedby', /.+/);

  await trigger.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(trigger).toBeFocused();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveAttribute('data-open', '');
  await expect(tooltip).toHaveAttribute('role', 'tooltip');
  const focusTooltipId = await tooltip.getAttribute('id');
  expect(focusTooltipId).toBeTruthy();
  const focusDescribedBy = await trigger.getAttribute('aria-describedby');
  expect(focusDescribedBy?.split(/\s+/)).toContain(focusTooltipId);

  await page.keyboard.press('Escape');
  await expect(tooltip).toBeHidden();
});

test('ui overlay primitives pass scoped axe-core across dark, light, RTL, and custom nord themes', async ({ page }) => {
  await openOverlayPreview(page);

  const modes = [
    { name: 'dark-ltr', theme: 'Dark', dir: 'LTR', expectedDir: 'ltr', custom: false },
    { name: 'light-ltr', theme: 'Light', dir: 'LTR', expectedDir: 'ltr', custom: false },
    { name: 'dark-rtl', theme: 'Dark', dir: 'RTL', expectedDir: 'rtl', custom: false },
    { name: 'nord-ltr', theme: 'Dark', dir: 'LTR', expectedDir: 'ltr', custom: true },
  ] as const;

  for (const mode of modes) {
    await page.getByRole('group', { name: 'Theme preference' }).getByRole('button', { name: mode.theme }).click();
    await page.getByRole('group', { name: 'Layout direction' }).getByRole('button', { name: mode.dir }).click();
    if (mode.custom) {
      await page.getByRole('button', { name: 'Preview custom adapter' }).click();
    }

    await page.getByTestId('overlay-dialog-trigger').click();
    await expect(page.getByTestId('overlay-dialog-content')).toHaveAttribute('dir', mode.expectedDir);
    expect(await auditOverlay(page, '[data-testid="overlay-dialog-content"]'), `${mode.name} Dialog`).toEqual([]);
    await page.keyboard.press('Escape');

    await page.getByTestId('overlay-alert-trigger').click();
    await expect(page.getByTestId('overlay-alert-content')).toHaveAttribute('dir', mode.expectedDir);
    expect(await auditOverlay(page, '[data-testid="overlay-alert-content"]'), `${mode.name} AlertDialog`).toEqual([]);
    await page.keyboard.press('Escape');

    await page.getByTestId('overlay-popover-trigger').click();
    await expect(page.getByTestId('overlay-popover-content')).toHaveAttribute('dir', mode.expectedDir);
    expect(await auditOverlay(page, '[data-testid="overlay-popover-content"]'), `${mode.name} Popover`).toEqual([]);
    await page.keyboard.press('Escape');

    await page.getByTestId('overlay-dropdown-trigger').click();
    const dropdown = page.getByTestId('overlay-dropdown-content');
    await expect(dropdown).toHaveAttribute('dir', mode.expectedDir);
    expect(await auditOverlay(page, '[data-testid="overlay-dropdown-content"]'), `${mode.name} DropdownMenu`).toEqual([]);
    await page.getByTestId('overlay-dropdown-sub-trigger').hover();
    await page.keyboard.press(mode.expectedDir === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
    await expect(page.getByTestId('overlay-dropdown-sub-content')).toBeVisible();
    expect(await auditOverlay(page, '[data-testid="overlay-dropdown-sub-content"]'), `${mode.name} DropdownMenuSub`).toEqual([]);
    await page.keyboard.press(mode.expectedDir === 'rtl' ? 'ArrowRight' : 'ArrowLeft');
    await expect(page.getByTestId('overlay-dropdown-sub-content')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(dropdown).toBeHidden();

    await page.getByTestId('overlay-context-trigger').click({ button: 'right' });
    const contextMenu = page.getByTestId('overlay-context-content');
    await expect(contextMenu).toHaveAttribute('dir', mode.expectedDir);
    expect(await auditOverlay(page, '[data-testid="overlay-context-content"]'), `${mode.name} ContextMenu`).toEqual([]);
    await page.getByTestId('overlay-context-sub-trigger').hover();
    await page.keyboard.press(mode.expectedDir === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
    await expect(page.getByTestId('overlay-context-sub-content')).toBeVisible();
    expect(await auditOverlay(page, '[data-testid="overlay-context-sub-content"]'), `${mode.name} ContextMenuSub`).toEqual([]);
    await page.keyboard.press(mode.expectedDir === 'rtl' ? 'ArrowRight' : 'ArrowLeft');
    await expect(page.getByTestId('overlay-context-sub-content')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(contextMenu).toBeHidden();

    await page.getByTestId('overlay-tooltip-trigger').hover();
    const tooltip = page.getByTestId('overlay-tooltip-content');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveAttribute('dir', mode.expectedDir);
    expect(await auditOverlay(page, '[data-testid="overlay-tooltip-content"]'), `${mode.name} Tooltip`).toEqual([]);
    await page.mouse.move(8, 8);
    await expect(tooltip).toBeHidden();
  }
});

test('ui overlay primitives flatten shadows, blur, and animations in performance-mode and reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openOverlayPreview(page);
  await page.evaluate(() => {
    document.body.classList.add('performance-mode');
  });

  await page.getByTestId('overlay-dialog-trigger').click();
  const dialog = page.getByTestId('overlay-dialog-content');
  await expect(dialog).toBeVisible();

  const styles = await dialog.evaluate((el) => {
    const computed = getComputedStyle(el);
    const backdrop = document.querySelector<HTMLElement>('[data-open][class*="backdrop-blur"]');
    const backdropComputed = backdrop ? getComputedStyle(backdrop) : null;
    return {
      animationName: computed.animationName,
      boxShadow: computed.boxShadow,
      backdropFilter: backdropComputed ? backdropComputed.backdropFilter : 'none',
    };
  });
  expect(styles.animationName).toBe('none');
  expect(styles.boxShadow).toBe('none');
  expect(styles.backdropFilter).toBe('none');

  expect(await auditOverlay(page, '[data-testid="overlay-dialog-content"]')).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
