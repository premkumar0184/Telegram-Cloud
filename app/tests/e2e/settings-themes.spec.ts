import { expect, test, type Page } from '@playwright/test';
import axe from 'axe-core';
import { desktopFixture, openSettings } from './desktop-413-fixture';

const presets = [
  ['default-dark', 'Default Dark'], ['charcoal', 'Charcoal'], ['nord', 'Nord'],
  ['monokai', 'Monokai'], ['cyber-teal', 'Cyber Teal'], ['default-light', 'Default Light'],
  ['solarized-light', 'Solarized Light'], ['amoled', 'AMOLED'], ['ocean', 'Ocean'],
  ['forest', 'Forest'], ['plum', 'Plum'], ['paper', 'Paper'], ['rose', 'Rose'],
  ['mint', 'Mint'], ['sky', 'Sky'],
] as const;
const settings = (page: Page) => page.getByRole('dialog', { name: 'Settings', exact: true });
async function themes(page: Page) {
  await settings(page).getByRole('button', { name: 'Themes', exact: true }).click();
  await expect(settings(page).getByRole('button', { name: 'Create New Theme', exact: true })).toBeVisible();
}
async function accentContrast(page: Page) {
  return page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    const luminance = (value: string) => {
      const match = value.trim().match(/^#([0-9a-f]{6})$/i);
      if (!match) throw new Error(`Expected a rendered hex theme token, got ${value}`);
      const channels = [0, 2, 4].map(offset => parseInt(match[1].slice(offset, offset + 2), 16) / 255)
        .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    const background = luminance(style.getPropertyValue('--color-app-accent'));
    const label = luminance(style.getPropertyValue('--color-app-accent-contrast'));
    return (Math.max(background, label) + 0.05) / (Math.min(background, label) + 0.05);
  });
}

// Real App/providers/settings UI, with only native/service boundaries controlled.
// This does not validate native theme notifications, credential storage or installed-app restart.
async function selectPresets(page: Page, performanceMode: boolean) {
  for (const [id, name] of presets) {
    const preset = settings(page).getByRole('button', { name, exact: true });
    await preset.click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('active-custom-theme-id'))).toBe(id);
    await expect(preset).toHaveAttribute('aria-pressed', 'true');
    expect(await accentContrast(page), `${name}, Performance Mode ${performanceMode}`).toBeGreaterThanOrEqual(4.5);
    await expect.poll(() => page.locator('body').evaluate(element => element.classList.contains('performance-mode'))).toBe(performanceMode);
    if (id === 'default-dark') {
      await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-app-border').trim())).toBe('rgba(255, 255, 255, 0.1)');
    }
  }
}

for (const performanceMode of [false, true]) {
  test(`base modes and presets survive Performance Mode ${performanceMode ? 'on' : 'off'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' });
    await desktopFixture(page); await page.goto('/'); await openSettings(page);
    const performance = settings(page).getByRole('switch', { name: 'Performance Mode', exact: true });
    if ((await performance.getAttribute('aria-checked')) !== String(performanceMode)) await performance.click();
    await expect(performance).toHaveAttribute('aria-checked', String(performanceMode)); await themes(page);
    for (const [name, preference, appearance] of [['Light Mode', 'light', 'light'], ['Dark Mode', 'dark', 'dark'], ['System', 'system', 'dark']] as const) {
      await settings(page).getByRole('button', { name, exact: true }).click();
      await expect(page.locator('html')).toHaveClass(new RegExp(`(^| )${appearance}( |$)`));
      await expect.poll(() => page.evaluate(() => localStorage.getItem('theme-preference'))).toBe(preference);
      await expect.poll(() => page.locator('body').evaluate(element => element.classList.contains('performance-mode'))).toBe(performanceMode);
    }
    await page.emulateMedia({ colorScheme: 'light' }); await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
    await selectPresets(page, performanceMode);
    await page.reload(); await openSettings(page); await expect(performance).toHaveAttribute('aria-checked', String(performanceMode)); await themes(page);
    await expect(settings(page).getByRole('button', { name: 'Sky', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await settings(page).getByRole('button', { name: 'Reset to Default', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/(^| )dark( |$)/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('active-custom-theme-id'))).toBe('');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('theme-preference'))).toBe('default');
    if (!performanceMode) {
      await test.step('select and restore every preset with OS reduced motion and the default manual setting', async () => {
        await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
        await selectPresets(page, performanceMode);
        await page.reload();
        await openSettings(page);
        await themes(page);
        await expect(settings(page).getByRole('button', { name: 'Sky', exact: true })).toHaveAttribute('aria-pressed', 'true');
      });
    }
  });
}

for (const performanceMode of [false, true]) {
  test(`custom editing and recovery preserve the palette with Performance Mode ${performanceMode ? 'on' : 'off'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await desktopFixture(page, { settings: { performanceMode } }); await page.goto('/'); await openSettings(page); await themes(page);
    await settings(page).getByRole('button', { name: 'Create New Theme', exact: true }).click();
    await settings(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Travel theme');
    const base = settings(page).getByRole('group', { name: 'Base', exact: true });
    await base.getByRole('button', { name: 'Light Mode', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
    await base.getByRole('button', { name: 'Dark Mode', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/(^| )dark( |$)/);
    await settings(page).locator('input[type=text]').and(settings(page).getByRole('textbox', { name: 'Primary', exact: true })).fill('#2aabee');
    await settings(page).locator('input[type=text]').and(settings(page).getByRole('textbox', { name: 'Border', exact: true })).fill('rgba(255, 255, 255, 0.1)');
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('user-themes')!)[0].name)).toBe('Travel theme');
    const stored = await page.evaluate(() => localStorage.getItem('user-themes'));
    const id = await page.evaluate(() => localStorage.getItem('active-custom-theme-id'));
    expect(await accentContrast(page)).toBeGreaterThanOrEqual(4.5);
    await page.reload(); await openSettings(page); await themes(page);
    await expect(settings(page).getByRole('button', { name: 'Travel theme', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(settings(page).getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Travel theme');
    await settings(page).getByRole('button', { name: 'Delete Theme', exact: true }).click();
    const confirmation = page.getByRole('dialog', { name: 'Delete Theme', exact: true });
    await expect(confirmation).toBeVisible(); await page.keyboard.press('Escape'); await expect(confirmation).toBeHidden();
    await expect(settings(page)).toBeVisible();
    await expect(settings(page).getByRole('button', { name: 'Delete Theme', exact: true })).toBeFocused();
    expect(await page.evaluate(() => localStorage.getItem('user-themes'))).toBe(stored);
    expect(await page.evaluate(() => localStorage.getItem('active-custom-theme-id'))).toBe(id);
    await settings(page).getByRole('button', { name: 'Reset to Default', exact: true }).click();
    expect(await page.evaluate(() => localStorage.getItem('user-themes'))).toBe(stored);
    await settings(page).getByRole('button', { name: 'Travel theme', exact: true }).click();
    await settings(page).getByRole('button', { name: 'Delete Theme', exact: true }).click();
    await page.getByRole('dialog', { name: 'Delete Theme', exact: true }).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('user-themes')!))).toEqual([]);
  });
}

test('normal-motion rapid categories, close/reopen and nested explanation keep one current settings context', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await desktopFixture(page); await page.goto('/'); await openSettings(page);
  for (const name of ['Themes', 'Privacy', 'Folder Sync', 'General', 'Themes', 'General']) await settings(page).getByRole('button', { name, exact: true }).click();
  await expect(settings(page).getByRole('switch', { name: 'Performance Mode', exact: true })).toBeVisible();
  await expect(settings(page).getByRole('button', { name: 'Create New Theme', exact: true })).toHaveCount(0);
  await expect(page.locator('.settings-modal [data-ui-motion][aria-hidden="true"]')).toHaveCount(0);
  await settings(page).getByRole('button', { name: 'Done', exact: true }).click();
  const released = await page.evaluate(() => {
    const outgoing = document.querySelector('[aria-labelledby="settings-dialog-title"]');
    return !outgoing || Boolean(outgoing.closest('[inert][aria-hidden="true"]'));
  });
  expect(released, 'The closing dialog must release input and accessibility before its visual exit ends').toBe(true);
  await openSettings(page);
  await expect(settings(page).getByRole('switch', { name: 'Performance Mode', exact: true })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('[aria-labelledby="settings-dialog-title"]')).toHaveCount(0);
  await openSettings(page);
  await settings(page).getByRole('button', { name: 'Advanced', exact: true }).click();
  await settings(page).getByRole('button', { name: /REST API/ }).click();
  await settings(page).getByRole('button', { name: 'Understand REST permissions', exact: true }).click();
  const explanation = page.getByRole('dialog', { name: 'How REST access works', exact: true });
  await expect(explanation).toBeVisible(); await page.keyboard.press('Escape'); await expect(explanation).toBeHidden();
  await expect(settings(page)).toBeVisible();
  await expect(settings(page).getByRole('button', { name: 'Understand REST permissions', exact: true })).toBeFocused();
});

test('category search names its scope, exposes specialist categories and keeps narrow settings operable', async ({ page }) => {
  await desktopFixture(page); await page.goto('/'); await openSettings(page);
  const navigation = settings(page).getByRole('navigation', { name: 'Settings', exact: true });
  const search = navigation.getByRole('searchbox', { name: 'Find a category', exact: true });
  await search.fill('WebDAV');
  await expect(navigation.getByRole('button', { name: 'Advanced', exact: true })).toBeVisible();
  await navigation.getByRole('button', { name: 'Advanced', exact: true }).click();
  await settings(page).getByRole('button', { name: /^WebDAV/ }).click();
  await expect(settings(page).locator('#settings-dialog-title + p')).toHaveText('WebDAV');
  await expect(navigation.getByRole('button', { name: 'General', exact: true })).toHaveCount(0);
  await search.fill('unmatched-category');
  await expect(navigation.getByRole('status')).toHaveText('No matching categories');
  await search.fill('');
  for (const name of ['General', 'Themes', 'Privacy', 'Encryption', 'Folder Sync', 'Sharing', 'Advanced', 'Lifetime license purchased', 'About']) {
    await expect(navigation.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await navigation.getByRole('button', { name: 'Themes', exact: true }).click();
  await page.setViewportSize({ width: 360, height: 780 });
  await settings(page).getByRole('button', { name: 'Create New Theme', exact: true }).click();
  await settings(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Narrow theme');
  await expect.poll(() => settings(page).evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await expect(settings(page).locator('input[type=text]').and(settings(page).getByRole('textbox', { name: 'Primary', exact: true }))).toBeVisible();
  await settings(page).getByRole('button', { name: 'Done', exact: true }).click();
  await expect(settings(page)).toBeHidden();
});

test('a short-form custom accent keeps its palette and readable button text after restart', async ({ page }) => {
  await desktopFixture(page); await page.goto('/'); await openSettings(page); await themes(page);
  await settings(page).getByRole('button', { name: 'Create New Theme', exact: true }).click();
  await settings(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Short accent');
  await settings(page).locator('input[type=text]').and(settings(page).getByRole('textbox', { name: 'Primary', exact: true })).fill('#123');
  const done = settings(page).getByRole('button', { name: 'Done', exact: true });
  await expect.poll(() => done.evaluate(element => getComputedStyle(element).color)).toBe('rgb(255, 255, 255)');
  await expect.poll(() => done.evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(17, 34, 51)');
  await page.reload(); await openSettings(page); await themes(page);
  await expect(settings(page).locator('input[type=text]').and(settings(page).getByRole('textbox', { name: 'Primary', exact: true }))).toHaveValue('#123');
  await expect.poll(() => done.evaluate(element => getComputedStyle(element).color)).toBe('rgb(255, 255, 255)');
});

test('light 3-digit hex custom accent (#fff) preserves >= 4.5:1 primary button contrast on Dark Mode, Done, and TopBar Upload', async ({ page }) => {
  await desktopFixture(page); await page.goto('/'); await openSettings(page); await themes(page);
  await settings(page).getByRole('button', { name: 'Create New Theme', exact: true }).click();
  await settings(page).getByRole('textbox', { name: 'Name', exact: true }).fill('White short accent');
  await settings(page).getByRole('group', { name: 'Base', exact: true }).getByRole('button', { name: 'Dark Mode', exact: true }).click();
  await settings(page).locator('input[type=text]').and(settings(page).getByRole('textbox', { name: 'Primary', exact: true })).fill('#fff');

  const measureContrast = async (locator: ReturnType<typeof page.getByRole>) => locator.evaluate(element => {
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
    const cs = getComputedStyle(element);
    const fg = toRgba(cs.color);
    const bg = toRgba(cs.backgroundColor);
    const l1 = lum([fg[0], fg[1], fg[2]]);
    const l2 = lum([bg[0], bg[1], bg[2]]);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });

  const darkModeBtn = settings(page).getByRole('group', { name: 'Base', exact: true }).getByRole('button', { name: 'Dark Mode', exact: true });
  const doneBtn = settings(page).getByRole('button', { name: 'Done', exact: true });
  await expect.poll(() => measureContrast(darkModeBtn)).toBeGreaterThanOrEqual(4.5);
  await expect.poll(() => measureContrast(doneBtn)).toBeGreaterThanOrEqual(4.5);

  await doneBtn.click();
  await expect(settings(page)).toHaveCount(0);
  const uploadBtn = page.getByRole('button', { name: 'Upload', exact: true });
  await expect.poll(() => uploadBtn.evaluate(element => getComputedStyle(element).color)).not.toBe('rgb(255, 255, 255)');
});

test('rgb(255, 255, 255) custom accent in Dark Mode preserves >= 4.5:1 primary button contrast on Dark Mode, Done, and TopBar Upload', async ({ page }) => {
  await desktopFixture(page); await page.goto('/'); await openSettings(page); await themes(page);
  await settings(page).getByRole('button', { name: 'Create New Theme', exact: true }).click();
  await settings(page).getByRole('textbox', { name: 'Name', exact: true }).fill('RGB White accent');
  await settings(page).getByRole('group', { name: 'Base', exact: true }).getByRole('button', { name: 'Dark Mode', exact: true }).click();
  await settings(page).locator('input[type=text]').and(settings(page).getByRole('textbox', { name: 'Primary', exact: true })).fill('rgb(255, 255, 255)');

  const measureContrast = async (locator: ReturnType<typeof page.getByRole>) => locator.evaluate(element => {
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
    const cs = getComputedStyle(element);
    const fg = toRgba(cs.color);
    const bg = toRgba(cs.backgroundColor);
    const l1 = lum([fg[0], fg[1], fg[2]]);
    const l2 = lum([bg[0], bg[1], bg[2]]);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });

  const darkModeBtn = settings(page).getByRole('group', { name: 'Base', exact: true }).getByRole('button', { name: 'Dark Mode', exact: true });
  const doneBtn = settings(page).getByRole('button', { name: 'Done', exact: true });
  await expect.poll(() => measureContrast(darkModeBtn)).toBeGreaterThanOrEqual(4.5);
  await expect.poll(() => measureContrast(doneBtn)).toBeGreaterThanOrEqual(4.5);

  await doneBtn.click();
  await expect(settings(page)).toHaveCount(0);
  const uploadBtn = page.getByRole('button', { name: 'Upload', exact: true });
  await expect.poll(() => uploadBtn.evaluate(element => getComputedStyle(element).color)).not.toBe('rgb(255, 255, 255)');
});

test('Nord-palette custom theme with Primary rgb(255, 255, 255) passes axe-core color-contrast in Settings -> Themes', async ({ page }) => {
  await desktopFixture(page);
  await page.goto('/');
  await openSettings(page);
  await themes(page);

  await settings(page).getByRole('button', { name: 'Create New Theme', exact: true }).click();
  await settings(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Nord White');
  await settings(page).getByRole('group', { name: 'Base', exact: true }).getByRole('button', { name: 'Dark Mode', exact: true }).click();

  const textInput = (label: string) =>
    settings(page).locator('input[type=text]').and(settings(page).getByRole('textbox', { name: label, exact: true }));

  await textInput('Background').fill('#2e3440');
  await textInput('Surface').fill('#3b4252');
  await textInput('Secondary').fill('#81a1c1');
  await textInput('Text').fill('#eceff4');
  await textInput('Subtext').fill('#c0cde0');
  await textInput('Border').fill('rgba(255, 255, 255, 0.08)');
  await textInput('Hover').fill('rgba(255, 255, 255, 0.04)');
  await textInput('Primary').fill('rgb(255, 255, 255)');

  await expect(settings(page).getByRole('button', { name: 'Nord White', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
    const result = await (window as any).axe.run(dialog ?? document);
    return result.violations.map((v: any) => ({
      id: v.id,
      nodes: v.nodes.map((n: any) => ({ target: n.target, failureSummary: n.failureSummary })),
    }));
  });
  expect(violations).toEqual([]);
});

test('themeEngine sanitizes rgba/malformed/injection palette inputs, ThemesTab syncs color pickers and closes Edit Theme on mode switch', async ({ page }) => {
  const consoleWarnings: string[] = [];
  page.on('console', msg => {
    if (msg.type() === 'warning' || msg.type() === 'error') consoleWarnings.push(msg.text());
  });

  await desktopFixture(page);
  await page.goto('/');
  await openSettings(page);
  await themes(page);

  await settings(page).getByRole('button', { name: 'Create New Theme', exact: true }).click();
  await settings(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Rgba Light Guard');
  await settings(page).getByRole('group', { name: 'Base', exact: true }).getByRole('button', { name: 'Light Mode', exact: true }).click();

  const textInput = (label: string) =>
    settings(page).locator('input[type=text]').and(settings(page).getByRole('textbox', { name: label, exact: true }));

  // D-01: rgba() background on light theme must preserve >= 4.5:1 text contrast on surface (never #ffffff on #ffffff)
  await textInput('Background').fill('rgba(255, 255, 255, 0.95)');
  await textInput('Surface').fill('#ffffff');
  await textInput('Text').fill('#111111');
  await expect.poll(() => page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const parseHex = (v: string) => {
      const m = v.trim().match(/^#([0-9a-f]{6})$/i);
      if (!m) return null;
      return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
    };
    const text = parseHex(cs.getPropertyValue('--color-app-text'));
    const surface = parseHex(cs.getPropertyValue('--color-app-surface'));
    if (!text || !surface) return 0;
    const lum = (rgb: number[]) => {
      const c = rgb.map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const l1 = lum(text);
    const l2 = lum(surface);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  })).toBeGreaterThanOrEqual(4.5);

  // D-01: Malformed rgb(., 0, 0) and CSS injection strings must not emit NaN or extra rules
  await textInput('Hover').fill('rgb(., 0, 0)');
  await textInput('Background').fill('#12; } body{display:none}');
  const dynamicCss = await page.evaluate(() => document.getElementById('dynamic-theme')?.textContent ?? '');
  expect(dynamicCss).not.toContain('NaN');
  expect(dynamicCss).not.toContain('display:none');
  await expect(page.locator('body')).toBeVisible();

  // D-04: #fff and rgb(255, 255, 255) sync sibling <input type="color"> to #ffffff without console errors
  const primaryColorInput = settings(page).locator('input[type="color"][aria-label="Primary"]');
  await textInput('Primary').fill('#fff');
  await expect(primaryColorInput).toHaveValue('#ffffff');
  await textInput('Primary').fill('rgb(255, 255, 255)');
  await expect(primaryColorInput).toHaveValue('#ffffff');
  expect(consoleWarnings.filter(w => /color|input/i.test(w))).toEqual([]);

  // D-05: Clicking a standard Theme mode button closes the Edit Theme panel
  await expect(settings(page).getByRole('heading', { name: 'Edit Theme', exact: true })).toBeVisible();
  await settings(page).getByRole('group', { name: 'Theme', exact: true }).getByRole('button', { name: 'Light Mode', exact: true }).click();
  await expect(settings(page).getByRole('heading', { name: 'Edit Theme', exact: true })).toHaveCount(0);
  await settings(page).getByRole('button', { name: 'Rgba Light Guard', exact: true }).click();
  await expect(settings(page).getByRole('heading', { name: 'Edit Theme', exact: true })).toBeVisible();
});

test('custom dark accent (#1e3a8a) preserves >= 4.5:1 .viewer-overlay button contrast in PdfViewer', async ({ page }) => {
  await desktopFixture(page, {
    files: [{ id: 78, name: 'Unavailable.pdf', file_ext: 'pdf', mime_type: 'application/pdf', size: 200 * 1024 * 1024, type: 'document' }],
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_stream_info') throw new Error('Fixture stream unavailable');
      return origInvoke(command, args);
    };
    localStorage.setItem('user-themes', JSON.stringify([{
      id: 'dark-blue-viewer',
      name: 'Dark Blue Viewer',
      isDark: true,
      palette: {
        bg: '#000000',
        surface: '#000000',
        primary: '#1e3a8a',
        secondary: '#1e3a8a',
        text: '#f5f6f8',
        subtext: '#9ca3af',
        border: '#2d3139',
        hover: 'rgba(255, 255, 255, 0.06)',
      },
    }]));
    localStorage.setItem('active-custom-theme-id', 'dark-blue-viewer');
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/(^| )custom-theme( |$)/);
  await page.locator('aside').getByRole('group', { name: 'Photos', exact: true }).getByText('Photos', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Actions for Unavailable.pdf', exact: true }).click();
  await page.getByRole('menu', { name: 'Actions for Unavailable.pdf', exact: true }).getByRole('menuitem', { name: 'View PDF', exact: true }).click();

  const openNatively = page.locator('.viewer-overlay').getByRole('button', { name: 'Open Natively', exact: true });
  await expect(openNatively).toBeVisible({ timeout: 15_000 });
  const ratio = await openNatively.evaluate(el => {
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
      const c = [r, g, b].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const cs = getComputedStyle(el);
    const l1 = lum(toRgb(cs.color));
    const l2 = lum(toRgb(cs.backgroundColor));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});

test('light mode range tracks remain visible, FfmpegInstallNotice icon keeps >= 3:1 light contrast, RTL selects align logically, and SettingsModal resets on account switch', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await desktopFixture(page, { platform: 'windows', settings: { autoUpdate: false } });
  await page.addInitScript(() => {
    localStorage.setItem('theme-preference', 'light');
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      if (command === 'cmd_get_transcode_capabilities') return { available: false, variants: [], mode: 'original' };
      if (command === 'cmd_get_detailed_transcode_cache') {
        const owner = (window as any).__desktopTest.owner;
        return owner === '202'
          ? { total_bytes: 5 * 1048576, max_bytes: 2 * 1073741824, entries: [], scan_in_progress: false }
          : { total_bytes: 1048576, max_bytes: 1073741824, entries: [], scan_in_progress: false };
      }
      return origInvoke(command, args);
    };
  });

  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);

  // D-03: TopBarSortPopover range slider track background differs from parent white surface in light mode
  await page.getByRole('button', { name: 'Switch to Grid', exact: true }).click();
  await page.getByRole('button', { name: 'Sort files', exact: true }).click();
  const thumbSlider = page.locator('input[aria-label="Thumbnail size"]');
  await expect(thumbSlider).toBeVisible();
  const thumbBgDiffers = await thumbSlider.evaluate(el => {
    const own = getComputedStyle(el).backgroundColor;
    const parent = getComputedStyle(el.parentElement!).backgroundColor;
    return own !== 'rgba(0, 0, 0, 0)' && own !== 'rgb(255, 255, 255)' && own !== parent;
  });
  expect(thumbBgDiffers).toBe(true);
  await page.keyboard.press('Escape');

  await openSettings(page);
  const dialog = settings(page);

  // F-06: Account-scoped transcode cache displays owner 101 data
  await expect(dialog.getByText('1.0 MB / 1.0 GB', { exact: true })).toBeVisible();

  // E-05: FfmpegInstallNotice warning icon achieves >= 3.0:1 contrast in light mode
  const ffmpegDownload = dialog.getByRole('button', { name: 'Download FFmpeg for Windows', exact: true });
  await expect(ffmpegDownload).toBeVisible();
  const iconContrast = await ffmpegDownload.evaluate(btn => {
    const notice = btn.closest('div.rounded-lg, div.rounded-container, div[class*="border"]') as HTMLElement;
    const svg = notice.querySelector('svg') as SVGElement;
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
      const c = [r, g, b].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    let bg: [number, number, number] = [255, 255, 255];
    const stack: [number, number, number, number][] = [];
    let cur: HTMLElement | null = notice;
    while (cur) {
      const c = toRgba(getComputedStyle(cur).backgroundColor);
      if (c[3] > 0) stack.unshift(c);
      cur = cur.parentElement;
    }
    for (const [r, g, b, a] of stack) bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
    const fg = toRgba(getComputedStyle(svg).color);
    const l1 = lum([fg[0], fg[1], fg[2]]);
    const l2 = lum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  });
  expect(iconContrast).toBeGreaterThanOrEqual(3.0);

  // D-03: VPN range slider track in light mode
  await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
  await dialog.getByRole('button', { name: /VPN/ }).click();
  const vpnSwitch = dialog.getByRole('switch', { name: 'VPN Mode', exact: true });
  await vpnSwitch.click();
  const timeoutSlider = dialog.getByRole('slider', { name: 'Timeout Multiplier', exact: true });
  await expect(timeoutSlider).toBeVisible();
  expect(await timeoutSlider.evaluate(el => {
    const own = getComputedStyle(el).backgroundColor;
    return own !== 'rgba(0, 0, 0, 0)' && own !== 'rgb(255, 255, 255)';
  })).toBe(true);

  // D-07: RTL selects in Proxy and VPN place ChevronDown at inline-end (left side in RTL) with larger left padding
  await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
  const dcSelect = dialog.getByRole('combobox', { name: 'Preferred Data Centre', exact: true });
  const dcLayout = await dcSelect.evaluate(el => {
    const cs = getComputedStyle(el);
    const selRect = el.getBoundingClientRect();
    const chevronRect = el.parentElement!.querySelector('svg')!.getBoundingClientRect();
    return {
      paddingLeft: parseFloat(cs.paddingLeft),
      paddingRight: parseFloat(cs.paddingRight),
      chevronNearLeftEdge: chevronRect.left - selRect.left < selRect.right - chevronRect.right,
    };
  });
  expect(dcLayout.paddingLeft).toBeGreaterThan(dcLayout.paddingRight);
  expect(dcLayout.chevronNearLeftEdge).toBe(true);

  await dialog.getByRole('button', { name: 'Advanced', exact: true }).click();
  await dialog.getByRole('button', { name: /Proxy/ }).click();
  const proxySelect = dialog.getByRole('combobox', { name: 'Proxy Type', exact: true });
  const proxyLayout = await proxySelect.evaluate(el => {
    const cs = getComputedStyle(el);
    const selRect = el.getBoundingClientRect();
    const chevronRect = el.parentElement!.querySelector('svg')!.getBoundingClientRect();
    return {
      paddingLeft: parseFloat(cs.paddingLeft),
      paddingRight: parseFloat(cs.paddingRight),
      chevronNearLeftEdge: chevronRect.left - selRect.left < selRect.right - chevronRect.right,
    };
  });
  expect(proxyLayout.paddingLeft).toBeGreaterThan(proxyLayout.paddingRight);
  expect(proxyLayout.chevronNearLeftEdge).toBe(true);

  // F-06: Switching active account remounts OwnedSettingsModal and reloads account-scoped transcode cache
  await page.evaluate(() => {
    document.documentElement.dir = 'ltr';
    (window as any).__desktopTest.owner = '202';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(dialog.getByText('5.0 MB / 2.0 GB', { exact: true })).toBeVisible();
});
