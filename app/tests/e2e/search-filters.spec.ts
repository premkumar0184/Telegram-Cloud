import { expect, test, type Locator } from '@playwright/test';
import { desktopFixture, openSettings } from './desktop-fixture';

test.beforeEach(async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
});

for (const width of [1920, 1000]) {
  test(`folder header fits its visible title and controls at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const header = page.getByRole('region', { name: 'Files', exact: true });
    await expect(header.getByRole('heading', { level: 1 })).toBeVisible();
    const unusedHeight = () => header.evaluate(element => {
      const style = getComputedStyle(element);
      const content = element.firstElementChild!.getBoundingClientRect();
      return element.getBoundingClientRect().height - content.height
        - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
        - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth);
    });
    await expect.poll(unusedHeight).toBeCloseTo(0, 0);

    // Active filters can wrap; the header must follow the new content height.
    await header.getByRole('button', { name: 'File type', exact: true }).click();
    await page.getByRole('combobox', { name: 'File type', exact: true }).selectOption('image');
    await page.getByRole('combobox', { name: 'Date', exact: true }).selectOption('30d');
    await page.getByRole('combobox', { name: 'Size', exact: true }).selectOption('small');
    await page.getByRole('dialog', { name: 'Search filters', exact: true }).getByRole('button', { name: 'Close', exact: true }).click();
    await expect.poll(unusedHeight).toBeCloseTo(0, 0);
    const bounds = (await header.boundingBox())!;
    for (const button of await header.getByRole('button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(bounds.x);
      expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height);
    }
    await header.screenshot({ path: testInfo.outputPath(`folder-header-${width}.png`) });
  });
}

test('filters open on every click and support keyboard dismissal and menu switching', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Search filters', exact: true });
  const scope = page.getByRole('combobox', { name: 'Search scope', exact: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(scope).toBeVisible();
    await trigger.click();
    await expect(scope).toHaveCount(0);
  }
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(scope).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(scope).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Space');
  await expect(scope).toBeVisible();
  await page.getByRole('button', { name: 'Sort files', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(scope).toHaveCount(0);
  await trigger.click();
  await expect(page.getByRole('group', { name: 'Sort files', exact: true })).toHaveCount(0);
  await page.locator('[data-file-search]').click();
  await expect(scope).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-file-search]')).not.toBeFocused();
  await trigger.click();
  await page.getByRole('dialog', { name: 'Search filters', exact: true }).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(scope).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('filters apply immediately, persist when closed, and reset without clearing search', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Search filters', exact: true });
  const file = page.getByText('Holiday folder photo.jpg', { exact: true });
  await page.locator('[data-file-search]').fill('Holiday');
  await trigger.click();
  await page.getByRole('combobox', { name: 'File type', exact: true }).selectOption('video');
  await expect(file).toHaveCount(0);
  await page.getByRole('combobox', { name: 'File type', exact: true }).selectOption('image');
  await expect(file).toBeVisible();
  await page.getByRole('combobox', { name: 'Size', exact: true }).selectOption('large');
  await expect(file).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click();
  await expect(file).toBeVisible();
  await expect(page.locator('[data-file-search]')).toHaveValue('Holiday');
  await trigger.click();
  await page.locator('[data-file-search]').fill('');
  await trigger.click();
  await page.getByRole('combobox', { name: 'Search scope', exact: true }).selectOption('all');
  await trigger.click();
  await expect(trigger).toHaveAttribute('data-active', 'true');
  await trigger.click();
  await expect(page.getByRole('combobox', { name: 'Search scope', exact: true })).toHaveValue('all');
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click();
  await trigger.click();
  await expect(trigger).toHaveAttribute('data-active', 'false');
});

for (const theme of ['dark', 'light'] as const) {
  test(`filter controls fit the minimum desktop window in ${theme} theme`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1000, height: 650 });
    if (theme === 'light') {
      await page.getByRole('button', { name: 'Preferences', exact: true }).click();
      await page.getByRole('menu').getByRole('menuitem', { name: 'Light Mode', exact: true }).click();
    }
    const trigger = page.getByRole('button', { name: 'Search filters', exact: true });
    const triggerBounds = (await trigger.boundingBox())!;
    const uploadBounds = (await page.getByRole('button', { name: 'Upload', exact: true }).boundingBox())!;
    expect(triggerBounds.x + triggerBounds.width).toBeLessThanOrEqual(uploadBounds.x);
    await trigger.click({ position: { x: triggerBounds.width - 4, y: triggerBounds.height / 2 } });
    await expect(page.getByRole('combobox', { name: 'Search scope', exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`filters-${theme}.png`) });
    const panel = page.getByRole('dialog', { name: 'Search filters', exact: true });
    await expect(panel).toBeVisible();
    const bounds = await panel.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(1000);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(650);
    const search = await page.locator('[data-file-search]').boundingBox();
    expect(search!.width).toBeGreaterThan(100);
    for (const select of await panel.getByRole('combobox').all()) {
      const box = await select.boundingBox();
      expect(box!.width).toBeGreaterThan(200);
      await expect(select).toHaveCSS('color-scheme', theme);
    }
  });
}

test('TopBarMoreMenu supports menuitem arrow navigation, shortcut guard, Escape focus return, warm toggle, and cold-chunk Escape race', async ({ page }) => {
  let delayedMoreChunk = false;
  await page.route('**/assets/TopBarMoreMenu-*.js', async (route) => {
    if (!delayedMoreChunk) {
      delayedMoreChunk = true;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    await route.continue();
  });

  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  const trigger = page.getByRole('button', { name: 'Preferences', exact: true });
  const openMenu = page.locator('[role="menu"][data-open]');

  // Cold-chunk Enter -> immediate Escape cancels pending mount, preserves focus & selection
  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
  await expect(openMenu).toHaveCount(0);
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  // Warm second-click toggle on trigger
  await trigger.click();
  await expect(openMenu).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await trigger.click();
  await expect(openMenu).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  // Keyboard open -> ArrowDown/ArrowUp -> Delete/F2 guarded -> Escape focus return
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  const createFolderItem = openMenu.getByRole('menuitem', { name: 'Create Folder', exact: true });
  const downloadFolderItem = openMenu.getByRole('menuitem', { name: 'Download Folder', exact: true });
  const prefsItem = openMenu.getByRole('menuitem', { name: 'Preferences', exact: true });
  await expect(prefsItem).toBeVisible();

  await page.keyboard.press('ArrowDown');
  await expect(createFolderItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('ArrowDown');
  await expect(downloadFolderItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('ArrowUp');
  await expect(createFolderItem).toHaveAttribute('data-highlighted', '');

  await page.keyboard.press('Delete');
  await page.keyboard.press('F2');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(openMenu).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(openMenu).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  // Clicking [data-file-search] while menu is open dismisses menu in one click without stealing focus
  await trigger.click();
  await expect(openMenu).toBeVisible();
  await page.locator('[data-file-search]').click();
  await expect(openMenu).toHaveCount(0);
  await expect(page.locator('[data-file-search]')).toBeFocused();
});

test('TopBarSortPopover and TopBarFilterPopover preserve native selects, sort group, zoom bounds, Escape focus return, and outside dismissal', async ({ page }) => {
  const filterTrigger = page.getByRole('button', { name: 'Search filters', exact: true });
  await filterTrigger.click();
  const panel = page.locator('#search-filter-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute('role', 'dialog');

  // All 5 filter controls remain native <select> elements
  const expectedFilterLabels = ['Search scope', 'File type', 'Size', 'Date', 'Protection'];
  const selects = panel.locator('select');
  await expect(selects).toHaveCount(5);
  for (const label of expectedFilterLabels) {
    const control = panel.getByRole('combobox', { name: label, exact: true });
    await expect(control).toBeVisible();
    expect(await control.evaluate(el => el.tagName)).toBe('SELECT');
  }
  await panel.getByRole('combobox', { name: 'Protection', exact: true }).selectOption('plain');
  await expect(filterTrigger).toHaveAttribute('data-active', 'true');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(filterTrigger).toBeFocused();

  // Switch to Grid and exercise TopBarSortPopover
  await page.getByRole('button', { name: 'Switch to Grid', exact: true }).click();
  const sortTrigger = page.getByRole('button', { name: 'Sort files', exact: true });
  await sortTrigger.focus();
  await page.keyboard.press('Enter');

  const sortGroup = page.getByRole('group', { name: 'Sort files', exact: true });
  await expect(sortGroup).toBeVisible();
  await expect(sortTrigger).toHaveAttribute('aria-expanded', 'true');

  const nameSort = sortGroup.getByRole('button', { name: 'Name', exact: true });
  const sizeSort = sortGroup.getByRole('button', { name: 'Size', exact: true });
  const dateSort = sortGroup.getByRole('button', { name: 'Date', exact: true });
  await expect(nameSort).toHaveAttribute('aria-pressed', 'true');
  await sizeSort.click();
  await expect(sizeSort).toHaveAttribute('aria-pressed', 'true');
  await expect(dateSort).toHaveAttribute('aria-pressed', 'false');

  // Zoom out/in controls and sibling percentage text
  const slider = page.getByRole('slider', { name: 'Thumbnail size', exact: true });
  const zoomOut = page.getByRole('button', { name: 'Zoom out', exact: true });
  const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true });
  await zoomOut.click();
  await zoomOut.click();
  await expect(slider.locator('..').getByText('50%', { exact: true })).toBeVisible();
  await expect(zoomOut).toBeDisabled();
  await expect(zoomIn).toBeEnabled();

  await page.keyboard.press('Escape');
  await expect(sortGroup).toHaveCount(0);
  await expect(sortTrigger).toHaveAttribute('aria-expanded', 'false');
  await expect(sortTrigger).toBeFocused();

  // Outside click on [data-file-search] dismisses Sort popover in one click
  await sortTrigger.click();
  await expect(sortGroup).toBeVisible();
  await page.locator('[data-file-search]').click();
  await expect(sortGroup).toHaveCount(0);
  await expect(page.locator('[data-file-search]')).toBeFocused();
});

test('LazyTooltip reveals role="tooltip" on hover/focus without blocking immediate or delayed-chunk clicks', async ({ page }) => {
  await page.route('**/assets/*Tooltip-*.js', async (route) => {
    await new Promise(resolve => setTimeout(resolve, 120));
    await route.continue();
  });

  // 1. Immediate click while tooltip chunk is still delayed must work without blocking
  const listBtn = page.getByRole('button', { name: 'Switch to List', exact: true });
  const gridBtn = page.getByRole('button', { name: 'Switch to Grid', exact: true });
  await expect(gridBtn).toHaveAttribute('aria-pressed', 'false');
  await gridBtn.hover();
  await gridBtn.click();
  await expect(gridBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(listBtn).toHaveAttribute('aria-pressed', 'false');

  // 2. Hovering shows tooltip with matching label and aria-describedby, and clicking still activates trigger
  const filterBtn = page.getByRole('button', { name: 'Search filters', exact: true });
  await filterBtn.hover();
  const hoverTooltip = page.getByRole('tooltip', { name: 'Search filters', exact: true });
  await expect(hoverTooltip).toBeVisible();
  const hoverTooltipId = await hoverTooltip.getAttribute('id');
  expect(hoverTooltipId).toBeTruthy();
  expect((await filterBtn.getAttribute('aria-describedby'))?.split(/\s+/)).toContain(hoverTooltipId);

  // Clicking while tooltip is open opens #search-filter-panel cleanly (tooltip does not intercept pointer)
  await filterBtn.click();
  await expect(page.locator('#search-filter-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#search-filter-panel')).toHaveCount(0);

  // 3. Keyboard focus shows tooltip and Escape dismisses it cleanly
  await page.mouse.move(8, 8);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await gridBtn.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(gridBtn).toBeFocused();
  await expect(page.getByRole('tooltip', { name: 'Switch to Grid', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
});

test('LazyTooltip cancels pending hover and cold-chunk open on unfocused Escape', async ({ page }) => {
  let releaseChunk!: () => void;
  const chunkGate = new Promise<void>((resolve) => {
    releaseChunk = resolve;
  });
  let intercepted = false;
  await page.route('**/assets/*Tooltip-*.js', async (route) => {
    intercepted = true;
    await chunkGate;
    await route.continue();
  });

  const gridBtn = page.getByRole('button', { name: 'Switch to Grid', exact: true });
  const listBtn = page.getByRole('button', { name: 'Switch to List', exact: true });

  // 1. Unfocused hover -> immediate Escape (<220ms hover delay) while chunk is held
  await expect(gridBtn).not.toBeFocused();
  await gridBtn.hover();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  // 2. Unfocused hover -> wait past 220ms while chunk is still held -> Escape -> release chunk
  await page.mouse.move(8, 8);
  await listBtn.hover();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  releaseChunk();
  if (intercepted) {
    await page.waitForTimeout(100);
  }
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  // 3. Subsequent clean hover after pointer leaves and re-enters still reveals tooltip
  await page.mouse.move(8, 8);
  await listBtn.hover();
  await expect(page.getByRole('tooltip', { name: 'Switch to List', exact: true })).toBeVisible();
});

async function readTopBarButtonTokenMatch(button: Locator) {
  return button.evaluate((element) => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const toRgba = (color: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000000';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r / 255, g / 255, b / 255, a / 255];
    };
    const rootStyle = getComputedStyle(document.documentElement);
    const tokenRgba = (name: string) => toRgba(rootStyle.getPropertyValue(name).trim());
    const fg = toRgba(getComputedStyle(element).color);
    const matches = (a: number[], b: number[]) =>
      a.every((v, i) => Math.abs(Math.round(v * 255) - Math.round(b[i] * 255)) <= 1);

    return {
      isText: matches(fg, tokenRgba('--color-app-text')),
      isTextSecondary: matches(fg, tokenRgba('--color-app-text-secondary')),
      isAccent: matches(fg, tokenRgba('--color-app-accent-text')),
    };
  });
}

test('TopBar active IconButton computed colors use --color-app-text and --color-app-accent at rest across dark and light themes', async ({ page }) => {
  const listBtn = page.getByRole('button', { name: 'Switch to List', exact: true });
  const gridBtn = page.getByRole('button', { name: 'Switch to Grid', exact: true });
  const sortTrigger = page.getByRole('button', { name: 'Sort files', exact: true });

  for (const theme of ['dark', 'light'] as const) {
    if (theme === 'light') {
      await page.getByRole('button', { name: 'Preferences', exact: true }).click();
      await page.getByRole('menu').getByRole('menuitem', { name: 'Light Mode', exact: true }).click();
    }
    await expect(page.locator('html')).toHaveClass(new RegExp(`(^| )${theme}( |$)`));

    // Switch back to List at start of light pass so both view modes are verified in both themes.
    if (await gridBtn.getAttribute('aria-pressed') === 'true') {
      await listBtn.click();
    }
    await expect(listBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(gridBtn).toHaveAttribute('aria-pressed', 'false');

    // Move pointer off triggers so IconButton hover:text-app-text cannot mask rest color.
    await page.mouse.move(0, 0);
    await expect.poll(() => readTopBarButtonTokenMatch(listBtn)).toMatchObject({ isText: true });
    await expect.poll(() => readTopBarButtonTokenMatch(gridBtn)).toMatchObject({ isTextSecondary: true });
    await expect.poll(() => readTopBarButtonTokenMatch(sortTrigger)).toMatchObject({ isTextSecondary: true });

    await gridBtn.click();
    await expect(gridBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(listBtn).toHaveAttribute('aria-pressed', 'false');
    await page.mouse.move(0, 0);
    await expect.poll(() => readTopBarButtonTokenMatch(gridBtn)).toMatchObject({ isText: true });
    await expect.poll(() => readTopBarButtonTokenMatch(listBtn)).toMatchObject({ isTextSecondary: true });

    // Open Sort files via keyboard with pointer away so active --color-app-accent is measured at rest.
    await sortTrigger.focus();
    await page.keyboard.press('Enter');
    await expect(sortTrigger).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(() => readTopBarButtonTokenMatch(sortTrigger)).toMatchObject({ isAccent: true });

    await page.getByRole('group', { name: 'Sort files', exact: true }).getByRole('button', { name: 'Size', exact: true }).click();
    await page.mouse.move(0, 0);
    await expect.poll(() => readTopBarButtonTokenMatch(sortTrigger)).toMatchObject({ isAccent: true });

    await page.keyboard.press('Escape');
    await expect(sortTrigger).toHaveAttribute('aria-expanded', 'false');
    // Reset sort back to default Name ascending before next theme iteration.
    await sortTrigger.click();
    await page.getByRole('group', { name: 'Sort files', exact: true }).getByRole('button', { name: 'Name', exact: true }).click();
    await page.keyboard.press('Escape');
  }
});

test('Reset filters preserves #search-filter-panel viewport anchor stability when opened from ephemeral Size or All folders pills', async ({ page }) => {
  const filesRegion = page.getByRole('region', { name: 'Files', exact: true });
  const filterTrigger = page.getByRole('button', { name: 'Search filters', exact: true });
  const panel = page.locator('#search-filter-panel');

  const verifyEphemeralPillReset = async (
    selectLabel: 'Size' | 'Search scope',
    optionValue: string,
    pillLabel: string,
  ) => {
    await filterTrigger.click();
    await expect(panel).toBeVisible();
    await panel.getByRole('combobox', { name: selectLabel, exact: true }).selectOption(optionValue);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    const pill = filesRegion.getByRole('button', { name: pillLabel, exact: true });
    await expect(pill).toBeVisible();
    await pill.click();
    await expect(panel).toBeVisible();

    await panel.getByRole('button', { name: 'Reset filters', exact: true }).click();
    await expect(pill).toHaveCount(0);
    await expect(filterTrigger).toHaveAttribute('data-active', 'false');
    await expect(panel).toBeVisible();

    const triggerBox = (await filterTrigger.boundingBox())!;
    const viewport = page.viewportSize()!;
    await expect.poll(async () => {
      const box = await panel.boundingBox();
      if (!box) return null;
      return {
        notDetachedOrigin: box.x > 8 && box.y >= Math.floor(triggerBox.y + triggerBox.height),
        fitsViewport:
          box.x >= 8
          && box.y >= 8
          && box.x + box.width <= viewport.width - 8
          && box.y + box.height <= viewport.height - 8,
        nearFilterTrigger: Math.abs(box.x - triggerBox.x) <= box.width + 32,
      };
    }).toEqual({
      notDetachedOrigin: true,
      fitsViewport: true,
      nearFilterTrigger: true,
    });

    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(filterTrigger).toBeFocused();
  };

  await verifyEphemeralPillReset('Size', 'small', 'Under 10 MB');
  await verifyEphemeralPillReset('Search scope', 'all', 'All folders');
});

test('LazyTooltip unfocused hover Escape inside open TopBarFilterPopover and TopBarSortPopover dismisses only the tooltip before closing the popover', async ({ page }) => {
  // 1. TopBarFilterPopover: focus stays on <select> while hovering Close button
  const filterTrigger = page.getByRole('button', { name: 'Search filters', exact: true });
  await filterTrigger.click();
  const panel = page.locator('#search-filter-panel');
  await expect(panel).toBeVisible();
  const scopeSelect = panel.getByRole('combobox', { name: 'Search scope', exact: true });
  await expect(scopeSelect).toBeFocused();

  const closeBtn = panel.getByRole('button', { name: 'Close', exact: true });
  await closeBtn.hover();
  await expect(page.getByRole('tooltip', { name: 'Close', exact: true })).toBeVisible();
  await expect(scopeSelect).toBeFocused();

  // First Escape dismisses only the tooltip layer; #search-filter-panel and focus remain intact
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(panel).toHaveCount(1);
  await expect(panel).toBeVisible();
  await expect(scopeSelect).toBeFocused();

  // Second Escape closes #search-filter-panel and restores focus to Search filters
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(filterTrigger).toBeFocused();

  // 2. TopBarSortPopover (Grid view): focus stays on Thumbnail size slider while hovering Zoom in
  await page.mouse.move(8, 8);
  await page.getByRole('button', { name: 'Switch to Grid', exact: true }).click();
  const sortTrigger = page.getByRole('button', { name: 'Sort files', exact: true });
  await sortTrigger.click();
  const sortGroup = page.getByRole('group', { name: 'Sort files', exact: true });
  await expect(sortGroup).toBeVisible();

  const slider = page.getByRole('slider', { name: 'Thumbnail size', exact: true });
  await slider.focus();
  await expect(slider).toBeFocused();

  const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true });
  await zoomIn.hover();
  await expect(page.getByRole('tooltip', { name: 'Zoom in', exact: true })).toBeVisible();
  await expect(slider).toBeFocused();

  // First Escape dismisses only the Zoom in tooltip; Sort files group stays visible
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(sortGroup).toBeVisible();
  await expect(slider).toBeFocused();

  // Second Escape closes Sort files popover and restores focus to Sort files trigger
  await page.keyboard.press('Escape');
  await expect(sortGroup).toHaveCount(0);
  await expect(sortTrigger).toHaveAttribute('aria-expanded', 'false');
  await expect(sortTrigger).toBeFocused();

  // 3. TopBarSortPopover warm trigger-focused state: hovering Zoom in dismisses tooltip first on Escape without closing popover
  await sortTrigger.click();
  await expect(sortGroup).toBeVisible();
  await sortTrigger.focus();
  await expect(sortTrigger).toBeFocused();
  await zoomIn.hover();
  await expect(page.getByRole('tooltip', { name: 'Zoom in', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(sortGroup).toBeVisible();
  await expect(sortTrigger).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sortGroup).toHaveCount(0);
  await expect(sortTrigger).toHaveAttribute('aria-expanded', 'false');
  await expect(sortTrigger).toBeFocused();
});

test('TopBarFilterPopover multi-trigger switching and cross-overlay clicks toggle cleanly without wedging', async ({ page }) => {
  const filesRegion = page.getByRole('region', { name: 'Files', exact: true });
  const filterTrigger = page.getByRole('button', { name: 'Search filters', exact: true });
  const sortTrigger = page.getByRole('button', { name: 'Sort files', exact: true });
  const moreTrigger = page.getByRole('button', { name: 'Preferences', exact: true });
  const panel = page.locator('#search-filter-panel');
  const sortGroup = page.getByRole('group', { name: 'Sort files', exact: true });
  const moreMenu = page.locator('[role="menu"][data-open]');

  // Activate File type ("Images"), Date ("Past 30 days"), Size ("Under 10 MB"), and Scope ("All folders") pills, then dismiss via Escape
  await filterTrigger.click();
  await expect(panel).toBeVisible();
  await panel.getByRole('combobox', { name: 'Search scope', exact: true }).selectOption('all');
  await panel.getByRole('combobox', { name: 'File type', exact: true }).selectOption('image');
  await panel.getByRole('combobox', { name: 'Size', exact: true }).selectOption('small');
  await panel.getByRole('combobox', { name: 'Date', exact: true }).selectOption('30d');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(filterTrigger).toBeFocused();

  const imagesPill = filesRegion.getByRole('button', { name: 'Images', exact: true });
  const datePill = filesRegion.getByRole('button', { name: 'Past 30 days', exact: true });
  const sizePill = filesRegion.getByRole('button', { name: 'Under 10 MB', exact: true });
  const scopePill = filesRegion.getByRole('button', { name: 'All folders', exact: true });
  await expect(imagesPill).toBeVisible();
  await expect(datePill).toBeVisible();
  await expect(sizePill).toBeVisible();
  await expect(scopePill).toBeVisible();

  // 1. Pill -> header trigger switch (Images -> Search filters -> Search filters) must close cleanly
  await imagesPill.click();
  await expect(panel).toBeVisible();
  await expect(imagesPill).toHaveAttribute('aria-expanded', 'true');
  await expect(filterTrigger).toHaveAttribute('aria-expanded', 'true');

  await filterTrigger.click();
  await expect(panel).toBeVisible();
  await expect(filterTrigger).toHaveAttribute('aria-expanded', 'true');

  await filterTrigger.click();
  await expect(panel).toHaveCount(0);
  await expect(filterTrigger).toHaveAttribute('aria-expanded', 'false');
  await expect(imagesPill).toHaveAttribute('aria-expanded', 'false');

  // Verify repeated clicks on Search filters remain unwedged
  await filterTrigger.click();
  await expect(panel).toBeVisible();
  await filterTrigger.click();
  await expect(panel).toHaveCount(0);
  await expect(filterTrigger).toHaveAttribute('aria-expanded', 'false');

  // 2. Pill-to-pill trigger switch (Images -> Past 30 days -> Past 30 days) must close cleanly
  await imagesPill.click();
  await expect(panel).toBeVisible();

  await datePill.click();
  await expect(panel).toBeVisible();
  await expect(datePill).toHaveAttribute('aria-expanded', 'true');

  await datePill.click();
  await expect(panel).toHaveCount(0);
  await expect(datePill).toHaveAttribute('aria-expanded', 'false');

  // Verify repeated clicks on Past 30 days remain unwedged
  await datePill.click();
  await expect(panel).toBeVisible();
  await datePill.click();
  await expect(panel).toHaveCount(0);
  await expect(datePill).toHaveAttribute('aria-expanded', 'false');

  // 3. Pill-to-pill trigger switch (Images -> All folders -> All folders) must close cleanly
  await imagesPill.click();
  await expect(panel).toBeVisible();

  await scopePill.click();
  await expect(panel).toBeVisible();
  await expect(scopePill).toHaveAttribute('aria-expanded', 'true');

  await scopePill.click();
  await expect(panel).toHaveCount(0);
  await expect(scopePill).toHaveAttribute('aria-expanded', 'false');

  await scopePill.click();
  await expect(panel).toBeVisible();
  await scopePill.click();
  await expect(panel).toHaveCount(0);
  await expect(scopePill).toHaveAttribute('aria-expanded', 'false');

  // 4. Ephemeral pill unmount (Under 10 MB -> Size='any' -> Search filters) must close cleanly in 1 click
  await sizePill.click();
  await expect(panel).toBeVisible();
  await panel.getByRole('combobox', { name: 'Size', exact: true }).selectOption('any');
  await expect(sizePill).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(filterTrigger).toHaveAttribute('aria-expanded', 'true');

  await filterTrigger.click();
  await expect(panel).toHaveCount(0);
  await expect(filterTrigger).toHaveAttribute('aria-expanded', 'false');

  await filterTrigger.click();
  await expect(panel).toBeVisible();
  await filterTrigger.click();
  await expect(panel).toHaveCount(0);
  await expect(filterTrigger).toHaveAttribute('aria-expanded', 'false');

  // 5. Rapid cross-overlay switching (Images -> Sort files -> Sort files, Search filters -> Preferences -> Preferences, Sort files -> Preferences -> Preferences)
  await imagesPill.click();
  await expect(panel).toBeVisible();

  await sortTrigger.click();
  await expect(panel).toHaveCount(0);
  await expect(sortGroup).toBeVisible();
  await expect(sortTrigger).toHaveAttribute('aria-expanded', 'true');

  await sortTrigger.click();
  await expect(sortGroup).toHaveCount(0);
  await expect(sortTrigger).toHaveAttribute('aria-expanded', 'false');

  await filterTrigger.click();
  await expect(panel).toBeVisible();

  await moreTrigger.click();
  await expect(panel).toHaveCount(0);
  await expect(moreMenu).toBeVisible();
  await expect(moreTrigger).toHaveAttribute('aria-expanded', 'true');

  await moreTrigger.click();
  await expect(moreMenu).toHaveCount(0);
  await expect(moreTrigger).toHaveAttribute('aria-expanded', 'false');

  await sortTrigger.click();
  await expect(sortGroup).toBeVisible();

  await moreTrigger.click();
  await expect(sortGroup).toHaveCount(0);
  await expect(moreMenu).toBeVisible();

  await moreTrigger.click();
  await expect(moreMenu).toHaveCount(0);
  await expect(moreTrigger).toHaveAttribute('aria-expanded', 'false');
});

test('TopBarFilterPopover cold-chunk pill-to-pill click and cold-chunk Escape/shortcut guard work reliably', async ({ page }) => {
  let releaseFilterChunk!: () => void;
  const filterGate = new Promise<void>(resolve => { releaseFilterChunk = resolve; });
  let intercepted = false;
  await page.route(/TopBarFilterPopover(\.tsx|-.*\.js)/, async (route) => {
    if (!intercepted) {
      intercepted = true;
      await filterGate;
    }
    await route.continue();
  });

  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  await expect(page.getByText('1 file selected', { exact: true })).toBeVisible();

  const filesRegion = page.getByRole('region', { name: 'Files', exact: true });
  const fileTypePill = filesRegion.getByRole('button', { name: 'File type', exact: true });
  const datePill = filesRegion.getByRole('button', { name: 'Date', exact: true });
  const panel = page.locator('#search-filter-panel');

  // 1. Cold-chunk File type -> Delete/F2 guarded -> Escape cancels pending mount
  await fileTypePill.click();
  await page.keyboard.press('Delete');
  await page.keyboard.press('F2');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(fileTypePill).toHaveAttribute('aria-expanded', 'false');

  // 2. Cold-chunk File type -> immediate Date pill click must stay open on Date pill once chunk arrives
  await fileTypePill.click();
  await datePill.click();
  releaseFilterChunk();
  await expect(panel).toBeVisible();
  await expect(datePill).toHaveAttribute('aria-expanded', 'true');
});

test('TopBarSortPopover cold-chunk Escape/shortcut guard, 200% zoom disabled bound, sort toggle arrows, and Solarized Light / Charcoal >= 3.0:1 UI contrast', async ({ page }) => {
  let releaseSortChunk!: () => void;
  const sortGate = new Promise<void>(resolve => { releaseSortChunk = resolve; });
  let intercepted = false;
  await page.route(/TopBarSortPopover(\.tsx|-.*\.js)/, async (route) => {
    if (!intercepted) {
      intercepted = true;
      await sortGate;
    }
    await route.continue();
  });

  await page.getByRole('button', { name: 'Switch to Grid', exact: true }).click();
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();

  const sortTrigger = page.getByRole('button', { name: 'Sort files', exact: true });
  const sortGroup = page.getByRole('group', { name: 'Sort files', exact: true });

  // Cold-chunk Enter -> Delete/F2 guarded -> Escape cancels pending mount
  await sortTrigger.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Delete');
  await page.keyboard.press('F2');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sortTrigger).toHaveAttribute('aria-expanded', 'false');
  releaseSortChunk();

  // Zoom in -> 200% disabled bound + sort asc/desc toggle arrow
  await sortTrigger.click();
  await expect(sortGroup).toBeVisible();
  const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true });
  for (let i = 0; i < 4; i++) await zoomIn.click();
  await expect(page.getByText('200%', { exact: true })).toBeVisible();
  await expect(zoomIn).toBeDisabled();

  const filesRegion = page.getByRole('region', { name: 'Files', exact: true });
  await expect(filesRegion).toContainText('↑');
  await sortGroup.getByRole('button', { name: 'Name', exact: true }).click();
  await expect(filesRegion).toContainText('↓');
  await sortGroup.getByRole('button', { name: 'Size', exact: true }).click();
  await expect(filesRegion).toContainText('↑');
  await page.keyboard.press('Escape');

  // Solarized Light & Charcoal: active Sort files icon & slider thumb must have >= 3.0:1 non-text UI contrast
  for (const preset of ['Solarized Light', 'Charcoal'] as const) {
    await page.getByRole('button', { name: 'Preferences', exact: true }).click();
    await page.getByRole('menu').getByRole('menuitem', { name: 'Preferences', exact: true }).click();
    const settingsDialog = page.getByRole('dialog', { name: 'Settings', exact: true });
    await settingsDialog.getByRole('button', { name: 'Themes', exact: true }).click();
    await settingsDialog.getByRole('button', { name: preset, exact: true }).click();
    await settingsDialog.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(settingsDialog).toHaveCount(0);

    await sortTrigger.focus();
    await page.keyboard.press('Enter');
    await expect(sortGroup).toBeVisible();

    const contrastMetrics = await sortTrigger.evaluate((triggerEl) => {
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
      const ratio = (fg: [number, number, number], bg: [number, number, number]) => {
        const l1 = lum(fg);
        const l2 = lum(bg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };
      const resolveBg = (el: HTMLElement): [number, number, number] => {
        let bg: [number, number, number] = [0, 0, 0];
        const stack: [number, number, number, number][] = [];
        let cur: HTMLElement | null = el;
        while (cur) {
          const c = toRgba(getComputedStyle(cur).backgroundColor);
          if (c[3] > 0) stack.unshift(c);
          cur = cur.parentElement;
        }
        for (const [r, g, b, a] of stack) {
          bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
        }
        return bg;
      };
      const iconBg = resolveBg(triggerEl);
      const iconFg = toRgba(getComputedStyle(triggerEl).color);
      const slider = document.querySelector('input[aria-label="Thumbnail size"]') as HTMLElement;
      const thumbBg = resolveBg(slider.parentElement!);
      const accentTextToken = getComputedStyle(document.documentElement).getPropertyValue('--color-app-accent-text').trim();
      const thumbFg = toRgba(accentTextToken);
      return {
        usesAccentTextThumb: slider.className.includes('[&::-webkit-slider-thumb]:bg-app-accent-text'),
        iconContrast: ratio([iconFg[0], iconFg[1], iconFg[2]], iconBg),
        thumbContrast: ratio([thumbFg[0], thumbFg[1], thumbFg[2]], thumbBg),
      };
    });
    expect(contrastMetrics.usesAccentTextThumb, `${preset} slider thumb uses bg-app-accent-text`).toBe(true);
    expect(contrastMetrics.iconContrast, `${preset} active Sort files icon >= 3.0`).toBeGreaterThanOrEqual(3.0);
    expect(contrastMetrics.thumbContrast, `${preset} Thumbnail size thumb >= 3.0`).toBeGreaterThanOrEqual(3.0);
    await page.keyboard.press('Escape');
  }
});

test('TopBar live proxy badge, TopBarMoreMenu focus-return/focus-out, and LazyTooltip isSuppressed/isInert Escape priority', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('desktop-e2e-stores');
  });
  await desktopFixture(page, {
    settings: { viewMode: 'grid', proxyEnabled: true, proxyLiveStateEnabled: true },
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__proxyMode = 'pending';
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_proxy_status') {
        if ((window as any).__proxyMode === 'pending') {
          return new Promise(resolve => { (window as any).__resolveProxy = resolve; });
        }
        if ((window as any).__proxyMode === 'error') {
          throw new Error('Proxy unreachable');
        }
        return { reachable: true, latency_ms: 42 };
      }
      return origInvoke(command, args);
    };
  });
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  // 1. Live proxy status badge transitions: checking... -> 42ms -> unreachable
  const proxyBadge = page.locator('header [title^="Proxy "]');
  await expect(proxyBadge).toHaveAttribute('title', 'Proxy status: checking…');
  await page.evaluate(() => {
    (window as any).__proxyMode = 'ok';
    (window as any).__resolveProxy?.({ reachable: true, latency_ms: 42 });
  });
  await expect(proxyBadge).toHaveAttribute('title', 'Proxy active: 42ms latency');
  await expect(proxyBadge).toContainText('42ms');
  await page.evaluate(() => { (window as any).__proxyMode = 'error'; });
  await page.clock.fastForward(5100);
  await expect(proxyBadge).toHaveAttribute('title', 'Proxy status: unreachable');
  await expect(proxyBadge).toContainText('—');

  // 2. TopBarMoreMenu: Enter on non-modal item returns focus to Preferences; modal item retains modal focus; Tab focuses out without hijacking
  const moreTrigger = page.getByRole('button', { name: 'Preferences', exact: true });
  const openMenu = page.locator('[role="menu"][data-open]');
  await moreTrigger.focus();
  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  const lightModeItem = openMenu.getByRole('menuitem', { name: 'Light Mode', exact: true });
  for (let i = 0; i < 6; i++) {
    if ((await lightModeItem.getAttribute('data-highlighted')) !== null) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(lightModeItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
  await expect(moreTrigger).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  const createFolderItem = openMenu.getByRole('menuitem', { name: 'Create Folder', exact: true });
  if ((await createFolderItem.getAttribute('data-highlighted')) === null) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(createFolderItem).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Enter');
  const createDialog = page.getByRole('dialog', { name: 'Create Folder', exact: true });
  await expect(createDialog).toBeVisible();
  expect(await createDialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(createDialog).toHaveCount(0);

  await moreTrigger.focus();
  await page.keyboard.press('Enter');
  await expect(openMenu).toBeVisible();
  const searchInput = page.locator('[data-file-search]');
  await searchInput.click();
  await expect(openMenu).toHaveCount(0);
  await expect(searchInput).toBeFocused();
  await expect(moreTrigger).not.toBeFocused();

  // 3. LazyTooltip isSuppressed when aria-expanded="true" or disabled, and isInert lets modal Escape win
  await moreTrigger.click();
  await expect(openMenu).toBeVisible();
  await moreTrigger.hover();
  await page.waitForTimeout(260);
  await expect(page.getByRole('tooltip', { name: 'Preferences', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  const sortTrigger = page.getByRole('button', { name: 'Sort files', exact: true });
  await sortTrigger.click();
  const zoomOut = page.getByRole('button', { name: 'Zoom out', exact: true });
  await zoomOut.click();
  await zoomOut.click();
  await expect(zoomOut).toBeDisabled();
  await zoomOut.hover({ force: true });
  await page.waitForTimeout(260);
  await expect(page.getByRole('tooltip', { name: 'Zoom out', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Hover Switch to Grid while opening modal via F2 -> Escape must close Rename modal, not be blocked by inert tooltip
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();
  const gridBtn = page.getByRole('button', { name: 'Switch to Grid', exact: true });
  await gridBtn.hover();
  await expect(page.getByRole('tooltip', { name: 'Switch to Grid', exact: true })).toBeVisible();
  await page.keyboard.press('F2');
  const renameDialog = page.getByRole('dialog', { name: 'Rename File', exact: true });
  await expect(renameDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(renameDialog).toHaveCount(0);
});

test('FileExplorer resets scrollTop when switching searchFilters.scope between folder and all', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await desktopFixture(page);
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_file_activity' && args?.view === 'recents') {
        return Array.from({ length: 40 }, (_, i) => ({
          id: 400 + i,
          folder_id: 9,
          ownerId: '101',
          name: `Recent_${String(i + 1).padStart(2, '0')}.txt`,
          size: 1024,
          mime_type: 'text/plain',
          file_ext: 'txt',
          created_at: '2026-09-07T12:00:00Z',
          encryption_state: 'plain',
        }));
      }
      if (command === 'cmd_search_local') {
        const files = Array.from({ length: 25 }, (_, i) => ({
          id: 500 + i,
          folder_id: 9,
          ownerId: '101',
          name: `Global_${String(i + 1).padStart(2, '0')}.jpg`,
          size: 1024,
          mime_type: 'image/jpeg',
          file_ext: 'jpg',
          created_at: '2026-09-07T12:00:00Z',
          encryption_state: 'plain',
          key: `9:${500 + i}`,
          tags: [],
          collectionIds: [],
        }));
        return {
          files,
          total: files.length,
          indexId: 'search-101',
          nextOffset: null,
          indexed: true,
          complete: true,
          offline: false,
        };
      }
      return origInvoke(command, args);
    };
  });
  await page.goto('/');
  await expect(page.getByText('Recent_01.txt', { exact: true })).toBeVisible({ timeout: 30_000 });

  const explorer = page.getByTestId('file-explorer');
  await explorer.evaluate(el => { el.scrollTop = 500; });
  await expect.poll(() => explorer.evaluate(el => el.scrollTop)).toBe(500);

  await page.getByRole('button', { name: 'Search filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Search scope', exact: true }).selectOption('all');
  await page.keyboard.press('Escape');

  await expect(page.getByText('Global_01.jpg', { exact: true })).toBeVisible();
  await expect.poll(() => explorer.evaluate(el => el.scrollTop)).toBe(0);

  await explorer.evaluate(el => { el.scrollTop = 300; });
  await expect.poll(() => explorer.evaluate(el => el.scrollTop)).toBe(300);

  await page.getByRole('button', { name: 'Search filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Search scope', exact: true }).selectOption('folder');
  await page.keyboard.press('Escape');

  await expect(page.getByText('Recent_01.txt', { exact: true })).toBeVisible();
  await expect.poll(() => explorer.evaluate(el => el.scrollTop)).toBe(0);
});

test('TopBar proxy polling drops stale results, TopBarMoreMenu tracks custom theme polarity, and useKeyboardShortcuts respects IME/popover guards', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('desktop-e2e-stores');
  });
  await desktopFixture(page, {
    settings: { viewMode: 'list', proxyEnabled: true, proxyLiveStateEnabled: true },
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    (window as any).__proxyResolvers = [] as Array<(val: any) => void>;
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_proxy_status') {
        return new Promise(resolve => {
          (window as any).__proxyResolvers.push(resolve);
        });
      }
      return origInvoke(command, args);
    };
  });
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

  // B-01: Stale in-flight cmd_get_proxy_status resolved after disabling monitoring cannot overwrite new pending state
  const proxyBadge = page.locator('header [title^="Proxy "]');
  await expect(proxyBadge).toHaveAttribute('title', 'Proxy status: checking…');
  await expect.poll(() => page.evaluate(() => (window as any).__proxyResolvers.length)).toBeGreaterThanOrEqual(1);

  await openSettings(page);
  const settingsDialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await settingsDialog.getByRole('button', { name: 'Advanced', exact: true }).click();
  await settingsDialog.getByRole('button', { name: /Proxy/ }).click();
  const liveSwitch = settingsDialog.getByRole('switch', { name: 'Live Connection Monitoring', exact: true });
  await liveSwitch.click();
  await expect(liveSwitch).toHaveAttribute('aria-checked', 'false');

  // Resolve the earlier pending proxy request while monitoring is disabled
  await page.evaluate(() => {
    const first = (window as any).__proxyResolvers.shift();
    first?.({ reachable: true, latency_ms: 42 });
  });

  // Re-enable live monitoring (spawns a fresh pending request) and close Settings
  await liveSwitch.click();
  await expect(liveSwitch).toHaveAttribute('aria-checked', 'true');
  await settingsDialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(settingsDialog).toHaveCount(0);
  await expect(proxyBadge).toHaveAttribute('title', 'Proxy status: checking…');
  await expect(proxyBadge).not.toContainText('42ms');

  // B-04: Custom light preset while base theme is dark -> TopBarMoreMenu shows "Dark Mode" and switches to dark
  await openSettings(page);
  await settingsDialog.getByRole('button', { name: 'Themes', exact: true }).click();
  await settingsDialog.getByRole('button', { name: 'Solarized Light', exact: true }).click();
  await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
  await settingsDialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(settingsDialog).toHaveCount(0);

  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  const openMenu = page.locator('[role="menu"][data-open]');
  const darkModeItem = openMenu.getByRole('menuitem', { name: 'Dark Mode', exact: true });
  await expect(darkModeItem).toBeVisible();
  await darkModeItem.click();
  await expect(page.locator('html')).toHaveClass(/(^| )dark( |$)/);

  // D-06: useKeyboardShortcuts ignores shortcuts while non-modal popover is open or during IME composition
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();

  await page.getByRole('button', { name: 'Sort files', exact: true }).click();
  await expect(page.locator('[role="dialog"][data-open]')).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('?');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Delete Files', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"][data-open]')).toHaveCount(0);

  await page.evaluate(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', isComposing: true, bubbles: true }));
  });
  await expect(page.getByRole('dialog', { name: 'Delete Files', exact: true })).toHaveCount(0);
});

test('LazyTooltip dismisses on F2 modal open/timer and yields Escape to pending TopBarMoreMenu chunk', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('desktop-e2e-stores');
  });
  await desktopFixture(page);
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();
  await page.getByText('Holiday folder photo.jpg', { exact: true }).click();

  // B-02 (part 1): Hover Switch to Grid, press F2 before 220ms elapses -> tooltip must not appear after timer
  const gridBtn = page.getByRole('button', { name: 'Switch to Grid', exact: true });
  await gridBtn.hover();
  await page.keyboard.press('F2');
  const renameDialog = page.getByRole('dialog', { name: 'Rename File', exact: true });
  await expect(renameDialog).toBeVisible();
  await page.clock.runFor(300);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(renameDialog).toHaveCount(0);

  // B-02 (part 2): Open tooltip via hover, press F2 -> tooltip dismisses immediately when Rename File opens
  await gridBtn.hover();
  await page.clock.runFor(250);
  await expect(page.getByRole('tooltip', { name: 'Switch to Grid', exact: true })).toBeVisible();
  await page.keyboard.press('F2');
  await expect(renameDialog).toBeVisible();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(renameDialog).toHaveCount(0);

  // B-03: While tooltip is open, triggering cold/held TopBarMoreMenu chunk + Escape cancels pending menu
  let releaseMoreChunk: (() => void) | null = null;
  const moreMenuGate = new Promise<void>(resolve => { releaseMoreChunk = resolve; });
  await page.route('**/TopBarMoreMenu*', async route => {
    await moreMenuGate;
    await route.continue();
  });

  await gridBtn.hover();
  await page.clock.runFor(250);
  await expect(page.getByRole('tooltip', { name: 'Switch to Grid', exact: true })).toBeVisible();

  const moreTrigger = page.getByRole('button', { name: 'Preferences', exact: true });
  await moreTrigger.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  releaseMoreChunk?.();
  await page.unroute('**/TopBarMoreMenu*');
  await page.clock.runFor(50);
  await expect(page.locator('[role="menu"][data-open]')).toHaveCount(0);
});
