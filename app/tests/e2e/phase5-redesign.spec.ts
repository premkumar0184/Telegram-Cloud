import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import axe from 'axe-core';
import { desktopFixture } from './desktop-fixture';
import { desktopFixture as desktop413Fixture } from './desktop-413-fixture';

const appRoot = fileURLToPath(new URL('../..', import.meta.url));
const PALETTE_CHUNK_RE = /commandpalette|cmdk/i;
const PHASE5_CHUNK_EXCLUSION_RE = /commandpalette|cmdk|dialog|dropdownmenu|contextmenu|popover|tooltip|usebaseuiid|overlaydirection|usescrolllock|usepositioner|toolbarrootcontext|usebutton|@base-ui/i;
const DEAD_PHASE5_CLASSES = new Set([
  'animate-in',
  'fade-in',
  'zoom-in-95',
  'slide-in-from-top-1',
  'animate-pulse-slow',
  'glass',
  'animate-progress-indeterminate',
  'ui-enter-sheet',
  'backdrop-blur-lg',
  'backdrop-blur-2xl',
  'backdrop-blur-3xl',
]);

const PHASE5_THEMES = [
  { label: 'dark', customThemeId: null, colorScheme: 'dark' as const },
  { label: 'light', customThemeId: null, colorScheme: 'light' as const },
  { label: 'custom-dark (nord)', customThemeId: 'nord', colorScheme: 'dark' as const },
  { label: 'custom-light (solarized-light)', customThemeId: 'solarized-light', colorScheme: 'light' as const },
] as const;

async function applyTheme(page: Page, theme: (typeof PHASE5_THEMES)[number]) {
  await page.emulateMedia({ colorScheme: theme.colorScheme });
  await page.addInitScript(({ customThemeId, colorScheme }) => {
    if (customThemeId) {
      localStorage.setItem('active-custom-theme-id', customThemeId);
    } else {
      localStorage.setItem('theme-preference', colorScheme);
      localStorage.removeItem('active-custom-theme-id');
    }
  }, theme);
}

async function expectThemeApplied(page: Page, theme: (typeof PHASE5_THEMES)[number]) {
  const html = page.locator('html');
  await expect(html).toHaveClass(new RegExp(`(^| )${theme.colorScheme}( |$)`));
  if (theme.customThemeId) {
    await expect(html).toHaveClass(/(^| )custom-theme( |$)/);
  } else {
    await expect(html).not.toHaveClass(/(^| )custom-theme( |$)/);
  }
}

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

async function findPhase5LegacyOrDeadClasses(page: Page, rootSelector: string) {
  return page.evaluate(
    ({ selector, deadClasses }) => {
      const root = document.querySelector(selector);
      if (!root) throw new Error(`Expected element matching ${selector}`);
      const deadSet = new Set(deadClasses);
      const matches: Array<{ tag: string; classes: string[] }> = [];
      for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
        const cls = el.getAttribute('class') || '';
        const found = cls
          .split(/\s+/)
          .filter(token => token.includes('telegram-') || deadSet.has(token));
        if (found.length > 0) {
          matches.push({ tag: el.tagName.toLowerCase(), classes: found });
        }
      }
      return matches;
    },
    { selector: rootSelector, deadClasses: Array.from(DEAD_PHASE5_CLASSES) },
  );
}

function readablePdf(): string {
  const content = 'BT /F1 18 Tf 20 150 Td (Phase 5 accessible PDF) Tj ET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1').toString('base64');
}

function silentWavBuffer(seconds = 6): Buffer {
  const sampleRate = 8000;
  const numSamples = sampleRate * seconds;
  const buffer = Buffer.alloc(44 + numSamples);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + numSamples, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(numSamples, 40);
  buffer.fill(128, 44);
  return buffer;
}

async function expectDialogHeaderAligned(dialog: ReturnType<Page['getByRole']>, closeLabel: string) {
  await dialog.page().evaluate(async () => {
    await Promise.allSettled(
      document
        .getAnimations()
        .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map(animation => animation.finished),
    );
  });
  const title = dialog.getByRole('heading', { level: 2 });
  const closeBtn = dialog.getByRole('button', { name: closeLabel, exact: true });
  const [titleMetrics, closeMetrics] = await Promise.all([
    title.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { marginBottom: getComputedStyle(el).marginBottom, centerY: rect.top + rect.height / 2, top: rect.top, height: rect.height };
    }),
    closeBtn.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return { centerY: rect.top + rect.height / 2, top: rect.top, height: rect.height };
    }),
  ]);
  expect(titleMetrics.marginBottom).toBe('0px');
  expect(Math.abs(titleMetrics.centerY - closeMetrics.centerY), JSON.stringify({ titleMetrics, closeMetrics })).toBeLessThanOrEqual(4);
}

test('AuthWizard nested showHelp and showDonate ui/Dialog contracts, DOM IDs, aria-pressed toggle, and zero legacy/dead classes', async ({ page }) => {
  await desktopFixture(page, { signedOut: true });
  await page.goto('/');

  await expect(page.locator('#telegram-api-id')).toBeVisible();
  await expect(page.locator('#telegram-api-hash')).toBeVisible();
  expect(await findPhase5LegacyOrDeadClasses(page, '#root')).toEqual([]);

  // 1. showHelp dialog: role="dialog", aria-modal="true", Escape-to-close, focus restoration
  const helpOpener = page.getByRole('button', { name: 'How do I get my API credentials?', exact: true });
  await helpOpener.focus();
  await helpOpener.click();

  const helpDialog = page.getByRole('dialog', { name: 'Getting Started', exact: true });
  await expect(helpDialog).toBeVisible();
  await expect(helpDialog).toHaveAttribute('aria-modal', 'true');
  await expectDialogHeaderAligned(helpDialog, 'Close help');
  await expect(helpDialog.getByRole('button', { name: 'Open my.telegram.org', exact: true })).toBeVisible();
  expect(await findPhase5LegacyOrDeadClasses(page, '[role="dialog"][aria-modal="true"]')).toEqual([]);

  await page.keyboard.press('Escape');
  await expect(helpDialog).toHaveCount(0);
  await expect(helpOpener).toBeFocused();

  await helpOpener.click();
  await expect(helpDialog).toBeVisible();
  await helpDialog.getByRole('button', { name: 'Close help', exact: true }).click();
  await expect(helpDialog).toHaveCount(0);
  await expect(helpOpener).toBeFocused();

  // 2. showDonate dialog: role="dialog", aria-modal="true", Escape-to-close, focus restoration
  const donateOpener = page.getByRole('button', { name: 'Donate', exact: true });
  await donateOpener.focus();
  await donateOpener.click();

  const donateDialog = page.getByRole('dialog', { name: 'Support the Project', exact: true });
  await expect(donateDialog).toBeVisible();
  await expect(donateDialog).toHaveAttribute('aria-modal', 'true');
  await expectDialogHeaderAligned(donateDialog, 'Close donation options');
  await expect(donateDialog.getByRole('img', { name: 'Donate LTC', exact: true })).toBeVisible();
  await expect(donateDialog.getByRole('img', { name: 'Donate BTC', exact: true })).toBeVisible();
  expect(await findPhase5LegacyOrDeadClasses(page, '[role="dialog"][aria-modal="true"]')).toEqual([]);

  await page.keyboard.press('Escape');
  await expect(donateDialog).toHaveCount(0);
  await expect(donateOpener).toBeFocused();

  // 3. Error alert role="alert", primary action hover gradient + Phone/QR method step: Tab order, opaque active hover, aria-pressed toggle, and #telegram-phone-number intact
  const setupContinueBtn = page.getByRole('button', { name: 'Continue to QR sign in', exact: true });
  await setupContinueBtn.click();
  const authError = page.getByRole('alert');
  await expect(authError).toBeVisible();
  await expect(authError).toContainText('Both API ID and Hash are required.');

  await setupContinueBtn.hover();
  await expect.poll(() => setupContinueBtn.evaluate(el => getComputedStyle(el).backgroundImage)).not.toBe('none');

  await page.locator('#telegram-api-id').fill('12345');
  await page.locator('#telegram-api-hash').fill('fixture-client-hash');
  await setupContinueBtn.click();

  const qrToggle = page.getByRole('button', { name: 'QR Code', exact: true });
  const phoneToggle = page.getByRole('button', { name: 'Phone Number', exact: true });
  await expect(qrToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(phoneToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('img', { name: 'QR Code', exact: true })).toBeVisible();

  await expect(qrToggle.locator('..')).not.toHaveClass(/(^| )quiet-control( |$)/);
  await qrToggle.focus();
  await expect(qrToggle).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(phoneToggle).toBeFocused();

  const raisedBg = await qrToggle.evaluate(el => getComputedStyle(el).backgroundColor);
  expect(raisedBg).not.toBe('rgba(0, 0, 0, 0)');
  await qrToggle.hover();
  await expect.poll(() => qrToggle.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(raisedBg);

  await phoneToggle.click();
  await expect(phoneToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(qrToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#telegram-phone-number')).toBeVisible();
  const phoneContinueBtn = page.getByRole('button', { name: 'Continue', exact: true });
  await phoneContinueBtn.hover();
  await expect.poll(() => phoneContinueBtn.evaluate(el => getComputedStyle(el).backgroundImage)).not.toBe('none');
  expect(await findPhase5LegacyOrDeadClasses(page, '#root')).toEqual([]);

  await qrToggle.click();
  await expect(qrToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(phoneToggle).toHaveAttribute('aria-pressed', 'false');

  // 4. AuthThemeToggle switches .dark / .light cleanly and updates accessible label
  const toLightBtn = page.getByRole('button', { name: 'Switch to Light Mode', exact: true });
  await expect(toLightBtn).toBeVisible();
  await toLightBtn.click();
  await expect(page.locator('html')).toHaveClass(/(^| )light( |$)/);
  await expect(page.locator('html')).not.toHaveClass(/(^| )dark( |$)/);
  const toDarkBtn = page.getByRole('button', { name: 'Switch to Dark Mode', exact: true });
  await expect(toDarkBtn).toBeVisible();
  await toDarkBtn.click();
  await expect(page.locator('html')).toHaveClass(/(^| )dark( |$)/);
  await expect(page.locator('html')).not.toHaveClass(/(^| )light( |$)/);
});

for (const theme of PHASE5_THEMES) {
  test(`AuthWizard and nested showHelp/showDonate dialogs pass axe-core audit in ${theme.label} theme`, async ({ page }) => {
    await applyTheme(page, theme);
    await desktopFixture(page, { signedOut: true });
    await page.goto('/');
    await expectThemeApplied(page, theme);
    await expect(page.locator('#telegram-api-id')).toBeVisible();
    const expectedToggleLabel = theme.colorScheme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode';
    await expect(page.getByRole('button', { name: expectedToggleLabel, exact: true })).toBeVisible();

    expect(await audit(page, null), `${theme.label} AuthWizard setup`).toEqual([]);

    await page.getByRole('button', { name: 'How do I get my API credentials?', exact: true }).click();
    const helpDialog = page.getByRole('dialog', { name: 'Getting Started', exact: true });
    await expect(helpDialog).toBeVisible();
    expect(await audit(page), `${theme.label} AuthWizard showHelp`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(helpDialog).toHaveCount(0);

    await page.getByRole('button', { name: 'Donate', exact: true }).click();
    const donateDialog = page.getByRole('dialog', { name: 'Support the Project', exact: true });
    await expect(donateDialog).toBeVisible();
    expect(await audit(page), `${theme.label} AuthWizard showDonate`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(donateDialog).toHaveCount(0);

    await page.locator('#telegram-api-id').fill('12345');
    await page.locator('#telegram-api-hash').fill('fixture-client-hash');
    await page.getByRole('button', { name: 'Continue to QR sign in', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Phone Number', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'QR Code', exact: true })).toBeVisible();
    expect(await audit(page, null), `${theme.label} AuthWizard QR step`).toEqual([]);

    await page.getByRole('button', { name: 'Phone Number', exact: true }).click();
    await expect(page.locator('#telegram-phone-number')).toBeVisible();
    expect(await audit(page, null), `${theme.label} AuthWizard Phone step`).toEqual([]);

    await page.locator('#telegram-phone-number').fill('+15555550123');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.locator('#telegram-auth-code')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Use QR Code Instead', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Change Phone Number', exact: true })).toBeVisible();
    expect(await findPhase5LegacyOrDeadClasses(page, '#root'), `${theme.label} AuthCodeStep legacy/dead classes`).toEqual([]);
    expect(await audit(page, null), `${theme.label} AuthWizard Code step`).toEqual([]);

    await page.locator('#telegram-auth-code').fill('12345');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.locator('#telegram-cloud-password')).toBeVisible();
    expect(await findPhase5LegacyOrDeadClasses(page, '#root'), `${theme.label} AuthPasswordStep legacy/dead classes`).toEqual([]);
    expect(await audit(page, null), `${theme.label} AuthWizard Password step`).toEqual([]);
  });
}

for (const theme of [PHASE5_THEMES[0], PHASE5_THEMES[1]] as const) {
  test(`AuthWizard isBrowser fallback Surface card eliminates legacy/dead classes and passes axe-core in ${theme.label} theme`, async ({ page }) => {
    await applyTheme(page, theme);
    await page.goto('/');
    await expectThemeApplied(page, theme);

    await page.getByRole('button', { name: 'No thanks', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Desktop App Required', exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.auth-gradient .quiet-raised')).toBeVisible();
    expect(await findPhase5LegacyOrDeadClasses(page, '.auth-gradient')).toEqual([]);
    expect(await audit(page, '.auth-gradient'), `${theme.label} AuthWizard isBrowser fallback`).toEqual([]);
  });
}

test('AuthWizard and nested showHelp/showDonate dialogs support RTL (ar), QRCodeSVG localized title, and pass axe-core', async ({ page }) => {
  const ar = JSON.parse(readFileSync(new URL('../../src/i18n/locales/ar.json', import.meta.url), 'utf8'));
  await desktopFixture(page, { signedOut: true, settings: { language: 'ar' } });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('#telegram-api-id')).toBeVisible();
  expect(await audit(page, null), 'ar AuthWizard setup').toEqual([]);

  await page.getByRole('button', { name: ar.auth.how_to_get_credentials, exact: true }).click();
  const helpDialog = page.getByRole('dialog', { name: ar.auth.getting_started, exact: true });
  await expect(helpDialog).toBeVisible();
  await expect(helpDialog).toHaveAttribute('dir', 'rtl');
  expect(await audit(page), 'ar AuthWizard showHelp').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(helpDialog).toHaveCount(0);

  await page.getByRole('button', { name: ar.auth.donate, exact: true }).click();
  const donateDialog = page.getByRole('dialog', { name: ar.supporter_license.auth_title, exact: true });
  await expect(donateDialog).toBeVisible();
  await expect(donateDialog).toHaveAttribute('dir', 'rtl');
  expect(await audit(page), 'ar AuthWizard showDonate').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(donateDialog).toHaveCount(0);

  await page.locator('#telegram-api-id').fill('12345');
  await page.locator('#telegram-api-hash').fill('fixture-client-hash');
  await page.getByRole('button', { name: ar.auth_copy.continue_qr, exact: true }).click();
  await expect(page.getByRole('img', { name: ar.auth.qr_code, exact: true })).toBeVisible();
  expect(await audit(page, null), 'ar AuthWizard QR step').toEqual([]);

  await page.getByRole('button', { name: ar.auth.phone_number, exact: true }).click();
  await expect(page.locator('#telegram-phone-number')).toBeVisible();
  expect(await audit(page, null), 'ar AuthWizard Phone step').toEqual([]);

  await page.locator('#telegram-phone-number').fill('+15555550123');
  await page.getByRole('button', { name: ar.auth.continue, exact: true }).click();
  await expect(page.locator('#telegram-auth-code')).toBeVisible();
  expect(await findPhase5LegacyOrDeadClasses(page, '#root')).toEqual([]);
  expect(await audit(page, null), 'ar AuthWizard Code step').toEqual([]);

  await page.locator('#telegram-auth-code').fill('12345');
  await page.getByRole('button', { name: ar.auth.sign_in, exact: true }).click();
  await expect(page.locator('#telegram-cloud-password')).toBeVisible();
  expect(await findPhase5LegacyOrDeadClasses(page, '#root')).toEqual([]);
  expect(await audit(page, null), 'ar AuthWizard Password step').toEqual([]);
});

for (const theme of PHASE5_THEMES) {
  test(`R1 PreviewModal and PdfViewer eliminate legacy/dead classes, support zoom, and pass axe-core in ${theme.label} theme`, async ({ page }) => {
    await applyTheme(page, theme);
    await desktopFixture(page, { pdfBase64: readablePdf(), settings: { viewMode: 'grid' } });
    await page.goto('/');
    await expectThemeApplied(page, theme);

    await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();

    const photoCard = page.getByRole('group', { name: 'Holiday saved photo.jpg', exact: true });
    await photoCard.hover();
    await photoCard.getByRole('button', { name: 'Preview Holiday saved photo.jpg', exact: true }).click();

    const photoDialog = page.getByRole('dialog', { name: 'Holiday saved photo.jpg', exact: true });
    await expect(photoDialog).toBeVisible({ timeout: 15_000 });
    await expect(photoDialog).toHaveAttribute('tabindex', '-1');
    const previewZIndex = await photoDialog.evaluate(el => Number(getComputedStyle(el).zIndex));
    expect(previewZIndex).toBeGreaterThanOrEqual(200);
    await expect(photoDialog.getByRole('button', { name: 'Zoom in', exact: true })).toBeVisible();
    expect(await findPhase5LegacyOrDeadClasses(page, '.viewer-overlay')).toEqual([]);
    expect(await audit(page, null), `${theme.label} PreviewModal image`).toEqual([]);

    await page.keyboard.press('+');
    await expect(photoDialog.getByText('125%', { exact: true })).toBeVisible();
    await page.keyboard.press('0');
    await expect(photoDialog.getByText('100%', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(photoDialog).toHaveCount(0);

    const pdfCard = page.getByRole('group', { name: 'Fixture report.pdf', exact: true });
    await pdfCard.hover();
    await pdfCard.getByRole('button', { name: 'Preview Fixture report.pdf', exact: true }).click();

    const pdfDialog = page.getByRole('dialog', { name: 'Fixture report.pdf', exact: true });
    await expect(pdfDialog).toBeVisible({ timeout: 15_000 });
    await expect(pdfDialog).toHaveAttribute('tabindex', '-1');
    await expect(pdfDialog.getByRole('region', { name: 'Page 1 of 1', exact: true })).toContainText('Phase 5 accessible PDF', { timeout: 30_000 });
    expect(await findPhase5LegacyOrDeadClasses(page, '.viewer-overlay')).toEqual([]);
    expect(await audit(page, null), `${theme.label} PdfViewer loaded`).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(pdfDialog).toHaveCount(0);
  });
}

test('R1 HEIC PreviewModal actions do not clip on 1280x720 or 640x600 and PdfViewer error state passes axe-core in light theme', async ({ page }) => {
  const heicBase64 = readFileSync(new URL('../../src-tauri/test-support/fixtures/heic/small.heic', import.meta.url)).toString('base64');
  const heicJpegBase64 = readFileSync(new URL('../../src-tauri/test-support/fixtures/heic/small-reference.jpg', import.meta.url)).toString('base64');
  await applyTheme(page, PHASE5_THEMES[1]);
  await desktopFixture(page, { heicBase64, heicJpegBase64, rejectPdfStream: true, settings: { viewMode: 'grid' } });
  await page.goto('/');
  await expectThemeApplied(page, PHASE5_THEMES[1]);

  await page.getByRole('group', { name: 'Holiday folder photo.HEIC', exact: true }).hover();
  await page.getByRole('button', { name: 'Preview Holiday folder photo.HEIC', exact: true }).click();
  const heicDialog = page.getByRole('dialog', { name: 'Holiday folder photo.HEIC', exact: true });
  await expect(heicDialog).toBeVisible({ timeout: 15_000 });
  for (const label of ['Open with External App', 'Download']) {
    const btn = heicDialog.getByRole('button', { name: label, exact: true });
    await expect(btn).toBeVisible();
    expect(await btn.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 640, height: 600 },
  ]) {
    await page.setViewportSize(viewport);
    const heicToolbar = heicDialog.getByRole('button', { name: 'Open with External App', exact: true }).locator('..');
    const closeBtn = heicDialog.getByRole('button', { name: 'Close preview', exact: true });
    const footer = heicDialog.locator('.viewer-toolbar').last();
    const [toolbarBox, closeBox, footerBox] = await Promise.all([
      heicToolbar.boundingBox(),
      closeBtn.boundingBox(),
      footer.boundingBox(),
    ]);
    expect(toolbarBox).not.toBeNull();
    expect(closeBox).not.toBeNull();
    expect(footerBox).not.toBeNull();
    for (const box of [toolbarBox!, closeBox!, footerBox!]) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    }
    const overlaps = (a: NonNullable<typeof toolbarBox>, b: NonNullable<typeof toolbarBox>) =>
      !(a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1);
    expect(overlaps(toolbarBox!, closeBox!)).toBe(false);
    expect(overlaps(toolbarBox!, footerBox!)).toBe(false);
    expect(overlaps(closeBox!, footerBox!)).toBe(false);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await findPhase5LegacyOrDeadClasses(page, '.viewer-overlay')).toEqual([]);
  expect(await audit(page, null), 'light PreviewModal HEIC').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(heicDialog).toHaveCount(0);

  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  const unavailablePdfCard = page.getByRole('group', { name: 'Unavailable.pdf', exact: true });
  await expect(unavailablePdfCard).toBeVisible({ timeout: 15_000 });
  await unavailablePdfCard.hover();
  await unavailablePdfCard.getByRole('button', { name: 'Preview Unavailable.pdf', exact: true }).click();
  const pdfErrorDialog = page.getByRole('dialog', { name: 'Unavailable.pdf', exact: true });
  await expect(pdfErrorDialog.getByRole('alert')).toContainText('Unable to open PDF');
  for (const label of ['Zoom out', 'Zoom in', 'Fit width', 'Close PDF', 'Previous file', 'Next file']) {
    await expect(pdfErrorDialog.getByRole('button', { name: label, exact: true })).toHaveAttribute('type', 'button');
  }
  expect(await findPhase5LegacyOrDeadClasses(page, '.viewer-overlay')).toEqual([]);
  expect(await audit(page, null), 'light PdfViewer error').toEqual([]);
});

test('R1 PreviewModal suppresses ArrowRight/ArrowLeft/+/- while higher Dialog is open and regains control after Escape', async ({ page }) => {
  const heicBase64 = readFileSync(new URL('../../src-tauri/test-support/fixtures/heic/small.heic', import.meta.url)).toString('base64');
  const heicJpegBase64 = readFileSync(new URL('../../src-tauri/test-support/fixtures/heic/small-reference.jpg', import.meta.url)).toString('base64');
  await desktopFixture(page, { heicBase64, heicJpegBase64, extraPhoto: true, settings: { viewMode: 'grid' } });
  await page.goto('/');

  await page.getByRole('group', { name: 'Photos', exact: true }).click();
  const heicCard = page.getByRole('group', { name: 'Holiday folder photo.HEIC', exact: true });
  await expect(heicCard).toBeVisible({ timeout: 15_000 });
  await heicCard.hover();
  await heicCard.getByRole('button', { name: 'Preview Holiday folder photo.HEIC', exact: true }).click();
  const heicDialog = page.getByRole('dialog', { name: 'Holiday folder photo.HEIC', exact: true });
  await expect(heicDialog).toBeVisible({ timeout: 15_000 });
  await expect(heicDialog.getByText('100%', { exact: true })).toBeVisible();

  await heicDialog.getByRole('button', { name: 'Download', exact: true }).click();
  const confirmDialog = page.getByRole('dialog', { name: 'Confirm download', exact: true });
  await expect(confirmDialog).toBeVisible({ timeout: 15_000 });

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('+');
  await page.keyboard.press('-');
  await expect(confirmDialog).toBeVisible();
  await expect(page.locator('[role="dialog"][aria-label="Holiday folder photo.HEIC"]')).toBeVisible();
  await expect(page.locator('[role="dialog"][aria-label="Holiday second photo.jpg"]')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(confirmDialog).toHaveCount(0);
  await expect(heicDialog).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Holiday second photo.jpg', exact: true })).toHaveCount(0);
  await expect(heicDialog.getByText('100%', { exact: true })).toBeVisible();

  await page.keyboard.press('+');
  await expect(heicDialog.getByText('125%', { exact: true })).toBeVisible();
  await page.keyboard.press('0');
  await expect(heicDialog.getByText('100%', { exact: true })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  const secondDialog = page.getByRole('dialog', { name: 'Holiday second photo.jpg', exact: true });
  await expect(secondDialog).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Escape');
  await expect(secondDialog).toHaveCount(0);
});

test('R1 PdfViewer header wraps cleanly without horizontal overflow at 360x720 narrow viewport', async ({ page }) => {
  await desktopFixture(page, { pdfBase64: readablePdf(), settings: { viewMode: 'grid' } });
  await page.goto('/');

  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  const pdfCard = page.getByRole('group', { name: 'Fixture report.pdf', exact: true });
  await expect(pdfCard).toBeVisible({ timeout: 15_000 });
  await pdfCard.hover();
  await pdfCard.getByRole('button', { name: 'Preview Fixture report.pdf', exact: true }).click();

  const pdfDialog = page.getByRole('dialog', { name: 'Fixture report.pdf', exact: true });
  await expect(pdfDialog).toBeVisible({ timeout: 15_000 });
  await expect(pdfDialog.getByRole('region', { name: 'Page 1 of 1', exact: true })).toContainText('Phase 5 accessible PDF', { timeout: 30_000 });

  await page.setViewportSize({ width: 360, height: 720 });
  const docOverflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(docOverflow.scrollWidth).toBeLessThanOrEqual(docOverflow.clientWidth);

  const dialogOverflow = await pdfDialog.evaluate(el => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  }));
  expect(dialogOverflow.scrollWidth).toBeLessThanOrEqual(dialogOverflow.clientWidth);

  const openNativeBtn = pdfDialog.getByRole('button', { name: 'Open Natively', exact: true });
  const zoomOutBtn = pdfDialog.getByRole('button', { name: 'Zoom out', exact: true });
  const zoomInBtn = pdfDialog.getByRole('button', { name: 'Zoom in', exact: true });
  const fitWidthBtn = pdfDialog.getByRole('button', { name: 'Fit width', exact: true });
  const closePdfBtn = pdfDialog.getByRole('button', { name: 'Close PDF', exact: true });
  const leftGroup = openNativeBtn.locator('..');
  const rightGroup = closePdfBtn.locator('..');

  const boxes = await Promise.all([
    openNativeBtn.boundingBox(),
    zoomOutBtn.boundingBox(),
    zoomInBtn.boundingBox(),
    fitWidthBtn.boundingBox(),
    closePdfBtn.boundingBox(),
    leftGroup.boundingBox(),
    rightGroup.boundingBox(),
  ]);
  for (const box of boxes) {
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  }
  const [leftBox, rightBox] = [boxes[5]!, boxes[6]!];
  const overlaps = !(
    leftBox.x + leftBox.width <= rightBox.x + 1 ||
    rightBox.x + rightBox.width <= leftBox.x + 1 ||
    leftBox.y + leftBox.height <= rightBox.y + 1 ||
    rightBox.y + rightBox.height <= leftBox.y + 1
  );
  expect(overlaps).toBe(false);

  await page.keyboard.press('Escape');
  await expect(pdfDialog).toHaveCount(0);
});

for (const theme of PHASE5_THEMES) {
  test(`R1 PreviewModal error and unsupported file states eliminate legacy/dead classes and pass axe-core in ${theme.label} theme`, async ({ page }) => {
    const heicBase64 = readFileSync(new URL('../../src-tauri/test-support/fixtures/heic/small.heic', import.meta.url)).toString('base64');
    const heicJpegBase64 = readFileSync(new URL('../../src-tauri/test-support/fixtures/heic/small-reference.jpg', import.meta.url)).toString('base64');
    await applyTheme(page, theme);
    await desktopFixture(page, { heicBase64, heicJpegBase64, settings: { viewMode: 'grid' } });
    await page.addInitScript(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      tauri.invoke = async (command: string, args: any = {}) => {
        if (command === 'cmd_get_display_preview' && args?.messageId === 42) {
          throw new Error('HEIC_PREVIEW_UNAVAILABLE');
        }
        const result = await origInvoke(command, args);
        if (command === 'cmd_get_files' && result && Array.isArray(result.files)) {
          const extra = {
            id: 79,
            folder_id: args?.folderId ?? 9,
            ownerId: args?.ownerId ?? '101',
            name: 'Sample notes.bin',
            size: 512,
            mime_type: 'application/octet-stream',
            file_ext: 'bin',
            created_at: '2026-09-07T12:00:00Z',
            folderName: 'Photos',
            encryption_state: 'plain',
            is_favorite: false,
            type: 'document',
          };
          const files = [...result.files, extra];
          (window as any).__desktopTest.emit('folder-load-chunk', { ...result, files });
          return { ...result, files };
        }
        return result;
      };
    });

    await page.goto('/');
    await expectThemeApplied(page, theme);
    await page.getByRole('group', { name: 'Photos', exact: true }).click();

    const heicCard = page.getByRole('group', { name: 'Holiday folder photo.HEIC', exact: true });
    await expect(heicCard).toBeVisible({ timeout: 15_000 });
    await heicCard.hover();
    await heicCard.getByRole('button', { name: 'Preview Holiday folder photo.HEIC', exact: true }).click();
    const errorDialog = page.getByRole('dialog', { name: 'Holiday folder photo.HEIC', exact: true });
    await expect(errorDialog).toBeVisible({ timeout: 15_000 });
    await expect(errorDialog.getByText('Preview Error', { exact: true })).toBeVisible();
    expect(await findPhase5LegacyOrDeadClasses(page, '.viewer-overlay')).toEqual([]);
    expect(await audit(page, null), `${theme.label} PreviewModal error`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(errorDialog).toHaveCount(0);

    const binCard = page.getByRole('group', { name: 'Sample notes.bin', exact: true });
    await expect(binCard).toBeVisible();
    await binCard.hover();
    await binCard.getByRole('button', { name: 'Preview Sample notes.bin', exact: true }).click();
    const unsupportedDialog = page.getByRole('dialog', { name: 'Sample notes.bin', exact: true });
    await expect(unsupportedDialog).toBeVisible({ timeout: 15_000 });
    await expect(unsupportedDialog.getByText('Preview not supported in app.', { exact: true })).toBeVisible();
    expect(await findPhase5LegacyOrDeadClasses(page, '.viewer-overlay')).toEqual([]);
    expect(await audit(page, null), `${theme.label} PreviewModal unsupported`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(unsupportedDialog).toHaveCount(0);
  });
}

for (const theme of [PHASE5_THEMES[0], PHASE5_THEMES[3]] as const) {
  test(`R1 MediaPlayer (audio & non-MP4 video) and AdaptiveMediaPlayer (QualitySelector & Debug) eliminate legacy/dead classes and pass axe-core in ${theme.label} theme`, async ({ page }) => {
    await applyTheme(page, theme);
    await desktopFixture(page, { video: true, platform: 'windows' });
    const wav = silentWavBuffer();
    await page.route('http://localhost:14201/stream/**', async route => {
      if (route.request().url().includes('/42')) {
        await route.fulfill({ status: 200, contentType: 'audio/wav', body: wav });
      }
    });
    await page.addInitScript(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      const files = [
        {
          id: 42, folder_id: 9, ownerId: '101', name: 'Sample track.mp3', size: 1024,
          mime_type: 'audio/mpeg', file_ext: 'mp3', created_at: '2026-09-07T12:00:00Z',
          folderName: 'Photos', encryption_state: 'plain', is_favorite: false, type: 'audio',
        },
        {
          id: 43, folder_id: 9, ownerId: '101', name: 'Sample clip.mkv', size: 1024,
          mime_type: 'video/x-matroska', file_ext: 'mkv', created_at: '2026-09-07T12:00:00Z',
          folderName: 'Photos', encryption_state: 'plain', is_favorite: false, type: 'video',
        },
        {
          id: 44, folder_id: 9, ownerId: '101', name: 'Adaptive sample.mp4', size: 1024,
          mime_type: 'video/mp4', file_ext: 'mp4', created_at: '2026-09-07T12:00:00Z',
          folderName: 'Photos', encryption_state: 'plain', is_favorite: false, type: 'video',
        },
      ];
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'plugin:window|set_fullscreen') {
          (window as any).__tauriFsActive = Boolean(args?.value);
          return null;
        }
        if (command === 'plugin:window|is_fullscreen') {
          return Boolean((window as any).__tauriFsActive);
        }
        if (command === 'cmd_get_files') {
          const result = { ownerId: args?.ownerId ?? '101', folderId: args?.folderId ?? 9, requestId: args?.requestId ?? 'req', files };
          (window as any).__desktopTest.emit('folder-load-chunk', result);
          return { ...result, complete: true };
        }
        if (command === 'cmd_get_file_activity') return files;
        if (command === 'cmd_get_transcode_capabilities') {
          return { available: true, variants: ['360p', '720p'], mode: 'hls' };
        }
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
    await expectThemeApplied(page, theme);
    await expect(page.getByText('Sample track.mp3', { exact: true })).toBeVisible({ timeout: 30_000 });

    for (const name of ['Sample track.mp3', 'Sample clip.mkv', 'Adaptive sample.mp4']) {
      await page.getByRole('button', { name: `Actions for ${name}`, exact: true }).click();
      await page.getByRole('menu', { name: `Actions for ${name}`, exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
      const dialog = page.getByRole('dialog', { name, exact: true });
      await expect(dialog).toBeVisible({ timeout: 15_000 });
      const detailsBtn = dialog.getByRole('button', { name: 'Bookmarks & queue', exact: true });
      await expect(detailsBtn).toBeVisible();
      for (const label of ['Enter fullscreen', 'Close media player', 'Previous file', 'Next file']) {
        await expect(dialog.getByRole('button', { name: label, exact: true })).toHaveAttribute('type', 'button');
      }
      if (name === 'Sample track.mp3') {
        await detailsBtn.click();
        await expect(dialog.getByLabel('Bookmark label', { exact: true })).toBeVisible();
      }
      if (name === 'Adaptive sample.mp4') {
        const btn720 = dialog.getByRole('button', { name: '720p', exact: true });
        const btnOriginal = dialog.getByRole('button', { name: 'Original', exact: true });
        await expect(btn720).toBeVisible({ timeout: 15_000 });
        await expect(btn720).toHaveAttribute('type', 'button');
        await expect(btn720).toHaveAttribute('aria-pressed', 'false');
        await expect(btnOriginal).toHaveAttribute('type', 'button');
        await expect(btnOriginal).toHaveAttribute('aria-pressed', 'true');
        await page.keyboard.press('d');
        await expect(dialog.getByText('Debug', { exact: true })).toBeVisible();
        await dialog.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
        await expect(dialog.getByRole('button', { name: 'Play/Pause', exact: true })).toHaveAttribute('type', 'button');
        await expect(dialog.getByRole('button', { name: 'Mute', exact: true })).toHaveAttribute('type', 'button');
        await dialog.getByRole('button', { name: 'Exit fullscreen', exact: true }).first().click();
      }
      expect(await findPhase5LegacyOrDeadClasses(page, '.viewer-overlay'), `${theme.label} ${name} legacy/dead classes`).toEqual([]);
      expect(await audit(page, null), `${theme.label} ${name} axe-core`).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }
  });
}

for (const theme of [PHASE5_THEMES[0], PHASE5_THEMES[1]] as const) {
  test(`R1 AdaptiveMediaPlayer HLS loading status, error alert, Retry/Cancel, and QualitySelector aria-pressed pass axe-core in ${theme.label} theme`, async ({ page }) => {
    await applyTheme(page, theme);
    await desktopFixture(page, { video: true, platform: 'windows' });
    await page.addInitScript(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      (window as any).__transcodeMode = 'loading';
      const files = [
        {
          id: 44, folder_id: 9, ownerId: '101', name: 'Adaptive sample.mp4', size: 1024,
          mime_type: 'video/mp4', file_ext: 'mp4', created_at: '2026-09-07T12:00:00Z',
          folderName: 'Photos', encryption_state: 'plain', is_favorite: false, type: 'video',
        },
      ];
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'cmd_get_files') {
          const result = { ownerId: args?.ownerId ?? '101', folderId: args?.folderId ?? 9, requestId: args?.requestId ?? 'req', files };
          (window as any).__desktopTest.emit('folder-load-chunk', result);
          return { ...result, complete: true };
        }
        if (command === 'cmd_get_file_activity') return files;
        if (command === 'cmd_get_transcode_capabilities') {
          return { available: true, variants: ['360p', '720p'], mode: 'hls' };
        }
        if (command === 'cmd_prepare_transcoded_stream') {
          if ((window as any).__transcodeMode === 'error') {
            return { status: 'error', job_id: '', playlist_url: null, error: 'Controlled transcode failure' };
          }
          return { status: 'preparing', job_id: 'job-720', playlist_url: null, error: null };
        }
        if (command === 'cmd_get_transcode_status') {
          return { job_id: 'job-720', status: 'transcoding', progress: 0.45, error: null, playlist_url: null };
        }
        if (command === 'cmd_cancel_transcode') return null;
        if (command === 'cmd_playback_read' || command === 'cmd_playback_mutate') {
          return { ownerId: args?.ownerId ?? '101', items: [], queue: [], preferences: { volume: 1, speed: 1 } };
        }
        return origInvoke(command, args);
      };
    });

    await page.goto('/');
    await expectThemeApplied(page, theme);
    await expect(page.getByText('Adaptive sample.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });

    await page.getByRole('button', { name: 'Actions for Adaptive sample.mp4', exact: true }).click();
    await page.getByRole('menu', { name: 'Actions for Adaptive sample.mp4', exact: true }).getByRole('menuitem', { name: 'Play', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Adaptive sample.mp4', exact: true });
    await expect(dialog).toBeVisible({ timeout: 15_000 });

    const btn360 = dialog.getByRole('button', { name: '360p', exact: true });
    const btn720 = dialog.getByRole('button', { name: '720p', exact: true });
    const btnOriginal = dialog.getByRole('button', { name: 'Original', exact: true });
    await expect(btnOriginal).toHaveAttribute('aria-pressed', 'true');
    await expect(btn720).toHaveAttribute('aria-pressed', 'false');
    await expect(btn360).toHaveAttribute('aria-pressed', 'false');

    // 1. Trigger isHlsLoading -> role="status" on text only, Cancel button outside status live region
    await btn720.click();
    await expect(btn720).toHaveAttribute('aria-pressed', 'true');
    await expect(btnOriginal).toHaveAttribute('aria-pressed', 'false');
    const hlsStatus = dialog.locator('[role="status"]').filter({ hasText: /Preparing 720p|Transcoding to 720p/ });
    await expect(hlsStatus).toBeVisible({ timeout: 15_000 });
    const cancelBtn = dialog.getByRole('button', { name: 'Cancel', exact: true });
    await expect(cancelBtn).toBeVisible();
    await expect(cancelBtn).toHaveAttribute('type', 'button');
    await expect(hlsStatus.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0);
    expect(await findPhase5LegacyOrDeadClasses(page, '.viewer-overlay'), `${theme.label} AdaptiveMediaPlayer isHlsLoading legacy/dead classes`).toEqual([]);
    expect(await audit(page, null), `${theme.label} AdaptiveMediaPlayer isHlsLoading axe-core`).toEqual([]);

    await cancelBtn.click();
    await expect(btnOriginal).toHaveAttribute('aria-pressed', 'true');
    await expect(btn720).toHaveAttribute('aria-pressed', 'false');

    // 2. Trigger HLS error -> role="alert" + Retry type="button"
    await page.evaluate(() => { (window as any).__transcodeMode = 'error'; });
    await btn720.click();
    const errorAlert = dialog.getByRole('alert');
    await expect(errorAlert).toBeVisible({ timeout: 15_000 });
    await expect(errorAlert).toContainText('Playback Error');
    await expect(errorAlert).toContainText('Controlled transcode failure');
    const retryBtn = errorAlert.getByRole('button', { name: 'Retry', exact: true });
    await expect(retryBtn).toHaveAttribute('type', 'button');
    expect(await findPhase5LegacyOrDeadClasses(page, '.viewer-overlay'), `${theme.label} AdaptiveMediaPlayer error legacy/dead classes`).toEqual([]);
    expect(await audit(page, null), `${theme.label} AdaptiveMediaPlayer error axe-core`).toEqual([]);

    await page.evaluate(() => { (window as any).__transcodeMode = 'loading'; });
    await retryBtn.click();
    await expect(dialog.locator('[role="status"]').filter({ hasText: /Preparing 720p|Transcoding to 720p/ })).toBeVisible({ timeout: 15_000 });

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
}

test('R1 PreviewModal, PdfViewer, and MediaPlayer mirror ArrowRight/ArrowLeft in RTL and disable omitted nav buttons', async ({ page }) => {
  await desktopFixture(page, { pdfBase64: readablePdf(), settings: { viewMode: 'grid' } });
  const wav = silentWavBuffer();
  await page.route('http://localhost:14201/stream/**', async route => {
    if (route.request().url().includes('/45')) {
      await route.fulfill({ status: 200, contentType: 'audio/wav', body: wav });
    }
  });
  await page.addInitScript(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const origInvoke = tauri.invoke.bind(tauri);
    tauri.invoke = async (command: string, args?: any) => {
      const result = await origInvoke(command, args);
      if (command === 'cmd_get_files' && args?.folderId == null && result && Array.isArray(result.files)) {
        const audioFile = {
          id: 45, folder_id: null, ownerId: '101', name: 'RTL track.mp3', size: 1024,
          mime_type: 'audio/mpeg', file_ext: 'mp3', created_at: '2026-09-07T12:00:00Z',
          folderName: 'Saved Messages', encryption_state: 'plain', is_favorite: false, type: 'audio',
        };
        const files = [...result.files, audioFile];
        (window as any).__desktopTest.emit('folder-load-chunk', { ...result, files });
        return { ...result, files };
      }
      if (command === 'cmd_playback_read' || command === 'cmd_playback_mutate') {
        return { ownerId: args?.ownerId ?? '101', items: [], queue: [], preferences: { volume: 1, speed: 1 } };
      }
      return result;
    };
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Saved Messages', exact: true }).click();
  const pdfCard = page.getByRole('group', { name: 'Fixture report.pdf', exact: true });
  await expect(pdfCard).toBeVisible({ timeout: 15_000 });

  await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
  await pdfCard.hover();
  await pdfCard.getByRole('button', { name: 'Preview Fixture report.pdf', exact: true }).click();
  const pdfDialog = page.getByRole('dialog', { name: 'Fixture report.pdf', exact: true });
  await expect(pdfDialog).toBeVisible({ timeout: 15_000 });

  // RTL ArrowLeft advances forward across PdfViewer -> PreviewModal -> MediaPlayer, ArrowRight moves back
  await page.keyboard.press('ArrowLeft');
  const photoDialog = page.getByRole('dialog', { name: 'Holiday saved photo.jpg', exact: true });
  await expect(photoDialog).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('ArrowLeft');
  const audioDialog = page.getByRole('dialog', { name: 'RTL track.mp3', exact: true });
  await expect(audioDialog).toBeVisible({ timeout: 15_000 });

  await page.keyboard.press('ArrowRight');
  await expect(photoDialog).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('ArrowRight');
  await expect(pdfDialog).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Escape');
  await expect(pdfDialog).toHaveCount(0);
});

for (const theme of PHASE5_THEMES) {
  test(`R1 ArchiveViewerModal and [data-archive-folder-menu] eliminate legacy/dead classes, handle Escape/nav, and pass axe-core in ${theme.label} theme`, async ({ page }) => {
    await applyTheme(page, theme);
    await desktop413Fixture(page, {
      files: [
        { id: 42, name: 'Research.zip', file_ext: 'zip', mime_type: 'application/zip', type: 'archive' },
        { id: 43, name: 'Backup.zip', file_ext: 'zip', mime_type: 'application/zip', type: 'archive' },
      ],
    });
    await page.addInitScript(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      tauri.invoke = async (command: string, args?: any) => {
        if (command === 'cmd_get_enriched_folders' || command === 'cmd_scan_folders') {
          return [
            { id: 9, name: 'Photos', file_count: 2 },
            { id: 10, name: 'Archive', file_count: 0 },
          ];
        }
        return origInvoke(command, args);
      };
      Element.prototype.requestFullscreen = async function () {
        throw new Error('DOM FS rejected');
      };
    });

    await page.goto('/');
    await expectThemeApplied(page, theme);
    await page.getByText('Research.zip', { exact: true }).dblclick();
    const archiveDialog = page.getByRole('dialog', { name: 'Archive contents: Research.zip', exact: true });
    await expect(archiveDialog.getByText('one.txt', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next file', exact: true })).toBeVisible();
    expect(await findPhase5LegacyOrDeadClasses(page, 'div.fixed.inset-0:has(> [role="dialog"][aria-modal="true"])')).toEqual([]);
    expect(await audit(page), `${theme.label} ArchiveViewerModal list`).toEqual([]);

    const bulkTargetBtn = archiveDialog.locator('button[aria-haspopup="menu"][title^="Bulk target:"]');
    await bulkTargetBtn.click();
    await expect(bulkTargetBtn).toHaveAttribute('aria-expanded', 'true');
    const folderMenu = archiveDialog.locator('[data-archive-folder-menu]');
    await expect(folderMenu).toBeVisible();
    expect(await findPhase5LegacyOrDeadClasses(page, 'div.fixed.inset-0:has(> [role="dialog"][aria-modal="true"])')).toEqual([]);
    expect(await audit(page), `${theme.label} ArchiveViewerModal folder menu`).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(folderMenu).toHaveCount(0);
    await expect(bulkTargetBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(bulkTargetBtn).toBeFocused();
    await expect(archiveDialog).toBeVisible();

    // Keyboard selection inside [data-archive-folder-menu] closes the menu and restores focus to trigger
    await bulkTargetBtn.click();
    await expect(folderMenu).toBeVisible();
    await folderMenu.getByRole('button', { name: 'Archive', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(folderMenu).toHaveCount(0);
    await expect(bulkTargetBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(bulkTargetBtn).toHaveAttribute('title', 'Bulk target: Archive');
    await expect(bulkTargetBtn).toBeFocused();

    // Keyboard ArrowRight/ArrowLeft (with defaultPrevented) and l/j shortcuts navigate between archives
    await page.evaluate(() => {
      const records: Array<{ key: string; defaultPrevented: boolean }> = [];
      (window as any).__archiveNavKeys = records;
      (window as any).__archiveNavListener = (e: KeyboardEvent) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          setTimeout(() => {
            records.push({ key: e.key, defaultPrevented: e.defaultPrevented });
          }, 0);
        }
      };
      window.addEventListener('keydown', (window as any).__archiveNavListener);
    });
    const secondDialog = page.getByRole('dialog', { name: 'Archive contents: Backup.zip', exact: true });
    await page.keyboard.press('ArrowRight');
    await expect(secondDialog).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(archiveDialog).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as any).__archiveNavKeys)).toEqual([
      { key: 'ArrowRight', defaultPrevented: true },
      { key: 'ArrowLeft', defaultPrevented: true },
    ]);
    await page.evaluate(() => {
      window.removeEventListener('keydown', (window as any).__archiveNavListener);
    });

    await page.keyboard.press('l');
    await expect(secondDialog).toBeVisible();
    await page.keyboard.press('j');
    await expect(archiveDialog).toBeVisible();

    await page.getByRole('button', { name: 'Next file', exact: true }).click();
    await expect(secondDialog).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous file', exact: true })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(secondDialog).toHaveCount(0);
  });
}

for (const theme of PHASE5_THEMES) {
  test(`R1 ContinueWatchingShelf eliminates legacy/dead classes and passes axe-core in ${theme.label} theme`, async ({ page }) => {
    await applyTheme(page, theme);
    await desktopFixture(page, { video: true });
    await page.addInitScript(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      const now = Date.now();
      tauri.invoke = async (command: string, args: any = {}) => {
        if (command === 'cmd_playback_read') {
          return {
            ownerId: args.ownerId ?? '101',
            items: [
              {
                mediaId: '101:9:42', ownerId: args.ownerId ?? '101', folderId: 9, messageId: 42,
                name: 'Holiday folder video.mp4', size: 1024, mimeType: 'video/mp4', encryptionState: 'plain',
                positionMs: 15_000, durationMs: 60_000, completed: false, volume: 1, speed: 1, updatedAt: now,
                bookmarks: [{ positionMs: 5_000, label: 'Intro' }],
              },
              {
                mediaId: '101:9:43', ownerId: args.ownerId ?? '101', folderId: 9, messageId: 43,
                name: 'Finished clip.mp4', size: 1024, mimeType: 'video/mp4', encryptionState: 'plain',
                positionMs: 60_000, durationMs: 60_000, completed: true, volume: 1, speed: 1, updatedAt: now - 1000,
                bookmarks: [],
              },
            ],
            queue: [{ folderId: 9, messageId: 44, name: 'Queued clip.mp4', size: 2048, mimeType: 'video/mp4', encryptionState: 'plain' }],
            preferences: { volume: 1, speed: 1 },
          };
        }
        return origInvoke(command, args);
      };
      Element.prototype.requestFullscreen = async function () {
        throw new Error('DOM FS rejected');
      };
    });

    await page.goto('/');
    await expectThemeApplied(page, theme);
    await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });

    await page.getByRole('button', { name: 'Your library', exact: true }).click();
    const hub = page.getByTestId('workspace-hub');
    await hub.getByRole('navigation', { name: 'Library views', exact: true }).getByRole('button', { name: 'Continue watching & listening', exact: true }).click();

    const progressbar = hub.getByRole('progressbar', { name: 'Holiday folder video.mp4 progress', exact: true });
    await expect(progressbar).toBeVisible();
    await expect(progressbar).toHaveAttribute('aria-valuenow', '25');
    await expect(hub.getByText('Queued clip.mp4', { exact: true })).toBeVisible();

    expect(await findPhase5LegacyOrDeadClasses(page, '[data-testid="workspace-hub"]')).toEqual([]);
    expect(await audit(page, '[data-testid="workspace-hub"]'), `${theme.label} ContinueWatchingShelf`).toEqual([]);

    await expect(hub.getByRole('checkbox', { name: 'Show finished', exact: true })).toBeVisible();
    await hub.getByRole('checkbox', { name: 'Show finished', exact: true }).check();
    await expect(hub.getByText('Finished clip.mp4', { exact: true })).toBeVisible();
    expect(await audit(page, '[data-testid="workspace-hub"]'), `${theme.label} ContinueWatchingShelf finished`).toEqual([]);
  });
}

for (const theme of [PHASE5_THEMES[0], PHASE5_THEMES[1]] as const) {
  test(`R1 ContinueWatchingShelf error/retry, mutations, and empty states eliminate legacy/dead classes and pass axe-core in ${theme.label} theme`, async ({ page }) => {
    await applyTheme(page, theme);
    await desktopFixture(page, { video: true });
    await page.addInitScript(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      const origInvoke = tauri.invoke.bind(tauri);
      const now = Date.now();
      (window as any).__failPlaybackRead = true;
      const snapshot = {
        ownerId: '101',
        items: [
          {
            mediaId: '101:9:42', ownerId: '101', folderId: 9, messageId: 42,
            name: 'Holiday folder video.mp4', size: 1024, mimeType: 'video/mp4', encryptionState: 'plain',
            positionMs: 15_000, durationMs: 60_000, completed: false, volume: 1, speed: 1, updatedAt: now,
            bookmarks: [],
          },
        ],
        queue: [
          { folderId: 9, messageId: 44, name: 'Queued clip.mp4', size: 2048, mimeType: 'video/mp4', encryptionState: 'plain' },
        ],
        preferences: { volume: 1, speed: 1 },
      };
      tauri.invoke = async (command: string, args: any = {}) => {
        if (command === 'cmd_playback_read') {
          if ((window as any).__failPlaybackRead) throw new Error('PLAYBACK_READ_FAILED');
          return structuredClone(snapshot);
        }
        if (command === 'cmd_playback_mutate') {
          const m = args.mutation;
          if (m.type === 'finish') {
            snapshot.items = snapshot.items.map(item =>
              item.messageId === m.file.messageId ? { ...item, completed: true, positionMs: m.durationMs } : item,
            );
          } else if (m.type === 'forget') {
            snapshot.items = snapshot.items.filter(item => item.messageId !== m.file.messageId);
          } else if (m.type === 'clear_queue') {
            snapshot.queue = [];
          }
          return structuredClone(snapshot);
        }
        return origInvoke(command, args);
      };
    });

    await page.goto('/');
    await expectThemeApplied(page, theme);
    await expect(page.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible({ timeout: 30_000 });

    await page.getByRole('button', { name: 'Your library', exact: true }).click();
    const hub = page.getByTestId('workspace-hub');
    await hub.getByRole('navigation', { name: 'Library views', exact: true }).getByRole('button', { name: 'Continue watching & listening', exact: true }).click();

    const errorAlert = hub.getByRole('alert');
    await expect(errorAlert).toContainText('Playback history could not be loaded.');
    expect(await findPhase5LegacyOrDeadClasses(page, '[data-testid="workspace-hub"]')).toEqual([]);
    expect(await audit(page, '[data-testid="workspace-hub"]'), `${theme.label} ContinueWatchingShelf error`).toEqual([]);

    await page.evaluate(() => { (window as any).__failPlaybackRead = false; });
    await hub.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(hub.getByRole('progressbar', { name: 'Holiday folder video.mp4 progress', exact: true })).toBeVisible();

    await hub.getByRole('button', { name: 'Finished', exact: true }).click();
    await expect(hub.getByText('Open a video or audio file to save your place here.', { exact: true })).toBeVisible();
    await hub.getByRole('button', { name: 'Clear queue', exact: true }).click();
    await expect(hub.getByText('Queued clip.mp4', { exact: true })).toHaveCount(0);
    expect(await findPhase5LegacyOrDeadClasses(page, '[data-testid="workspace-hub"]')).toEqual([]);
    expect(await audit(page, '[data-testid="workspace-hub"]'), `${theme.label} ContinueWatchingShelf empty active`).toEqual([]);

    await hub.getByRole('checkbox', { name: 'Show finished', exact: true }).check();
    await expect(hub.getByText('Holiday folder video.mp4', { exact: true })).toBeVisible();
    await hub.getByRole('button', { name: 'Forget playback history for Holiday folder video.mp4', exact: true }).click();
    await expect(hub.getByText('No finished media yet.', { exact: true })).toBeVisible();
    expect(await audit(page, '[data-testid="workspace-hub"]'), `${theme.label} ContinueWatchingShelf empty finished`).toEqual([]);
  });
}

test('browser network requests exclude @base-ui and cmdk modules on initial unauthenticated boot and initial DesktopDashboard load', async ({ browser }, testInfo) => {
  test.setTimeout(180_000);

  // 1. Dev server check (matching phase4-redesign.spec.ts): CommandPalette/cmdk is not requested on unauthenticated boot
  const devContext = await browser.newContext();
  try {
    const page = await devContext.newPage();
    const devPaletteRequests: string[] = [];
    page.on('request', req => {
      if (PALETTE_CHUNK_RE.test(req.url())) devPaletteRequests.push(req.url());
    });

    await desktopFixture(page, { signedOut: true });
    await page.goto('/');
    await expect(page.locator('#telegram-api-id')).toBeVisible({ timeout: 30_000 });
    expect(devPaletteRequests, 'cmdk/CommandPalette must not load on unauthenticated boot').toEqual([]);
  } finally {
    await devContext.close();
  }

  // 2. Built production asset network check: neither @base-ui nor cmdk chunks are fetched on initial unauthenticated boot or initial DesktopDashboard load.
  // Never reuse app/dist/ when TELEGRAM_DRIVE_E2E_DIST is unset so source edits are always tested against a fresh build.
  const verifiedDist = process.env.TELEGRAM_DRIVE_E2E_DIST;
  const dist = verifiedDist ? resolve(appRoot, verifiedDist) : testInfo.outputPath('production');
  if (!verifiedDist) {
    const buildEnv = { ...process.env };
    delete buildEnv.NODE_ENV;
    execFileSync(process.execPath, [resolve(appRoot, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist], {
      cwd: appRoot,
      env: buildEnv,
      timeout: 120_000,
      stdio: 'pipe',
    });
  }
  await readFile(resolve(dist, 'index.html'));

  const manifestPath = resolve(dist, '.vite/manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, { file: string; src?: string; isEntry?: boolean; imports?: string[] }>;
  const collectStaticImports = (startKey: string): string[] => {
    const files = new Set<string>();
    const visited = new Set<string>();
    const visit = (key: string) => {
      if (visited.has(key)) return;
      visited.add(key);
      const entry = manifest[key];
      if (!entry) return;
      if (entry.file.endsWith('.js')) files.add(entry.file);
      for (const imp of entry.imports ?? []) visit(imp);
    };
    visit(startKey);
    return [...files].sort();
  };
  const entryKey = Object.keys(manifest).find(key => manifest[key]?.isEntry);
  if (!entryKey) throw new Error('Missing entry in .vite/manifest.json');
  const initialStaticFiles = collectStaticImports(entryKey);
  expect(
    initialStaticFiles.filter(file => PHASE5_CHUNK_EXCLUSION_RE.test(file) || /authwizard/i.test(file)),
    'initial entry static imports must exclude @base-ui, cmdk, and lazy AuthWizard chunks',
  ).toEqual([]);

  const dashboardKey = Object.keys(manifest).find(
    key => manifest[key]?.src === 'src/components/desktop/DesktopDashboard.tsx' || manifest[key]?.name === 'DesktopDashboard',
  );
  if (!dashboardKey) throw new Error('Missing DesktopDashboard.tsx entry in .vite/manifest.json');
  const dashboardStaticFiles = collectStaticImports(dashboardKey);
  expect(
    dashboardStaticFiles.filter(file => PHASE5_CHUNK_EXCLUSION_RE.test(file) || /authwizard/i.test(file)),
    'DesktopDashboard static imports must exclude @base-ui, cmdk, and AuthWizard chunks',
  ).toEqual([]);

  const reportPath = resolve(dist, 'bundle-report.json');
  if (existsSync(reportPath)) {
    const report = JSON.parse(await readFile(reportPath, 'utf8'));
    expect(report.initialFiles.filter((file: string) => PHASE5_CHUNK_EXCLUSION_RE.test(file) || /authwizard/i.test(file))).toEqual([]);
    expect(
      report.routeJavaScript['src/components/desktop/DesktopDashboard.tsx'].files.filter(
        (file: string) => PHASE5_CHUNK_EXCLUSION_RE.test(file) || /authwizard/i.test(file),
      ),
    ).toEqual([]);
    expect(report.summary.initialJavaScriptBytes).toBeLessThanOrEqual(513_000);
    expect(report.routeJavaScript['src/components/desktop/DesktopDashboard.tsx'].bytes).toBeLessThanOrEqual(311_753);
    expect(report.featureChunks['src/components/desktop/dashboard/MediaPlayer.tsx'].bytes).toBeLessThanOrEqual(250_000);
    expect(report.summary.totalCssBytes).toBeLessThanOrEqual(140_000);
  }

  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url!, 'http://localhost').pathname);
      const file = resolve(dist, pathname === '/' ? 'index.html' : '.' + pathname);
      if (!file.startsWith(dist + sep)) {
        response.writeHead(403).end();
        return;
      }
      const body = await readFile(file);
      const extension = file.split('.').at(-1);
      response.setHeader(
        'Content-Type',
        ({ html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' } as Record<string, string>)[extension!] ??
          'application/octet-stream',
      );
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing production server port');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    // 2a. Initial unauthenticated boot (startup check held before AuthWizard mounts)
    const unauthContext = await browser.newContext();
    try {
      const page = await unauthContext.newPage();
      const blockedRequests: string[] = [];
      const paletteRequests: string[] = [];
      page.on('request', req => {
        const url = req.url();
        if (PHASE5_CHUNK_EXCLUSION_RE.test(url)) blockedRequests.push(url);
        if (PALETTE_CHUNK_RE.test(url)) paletteRequests.push(url);
      });

      await desktopFixture(page, { signedOut: true, holdStartupHealth: true });
      await page.goto(origin);
      await expect(page.getByText('Checking local services', { exact: true })).toBeVisible({ timeout: 30_000 });
      expect(blockedRequests, 'initial unauthenticated boot must not fetch @base-ui or cmdk chunks').toEqual([]);

      await page.evaluate(() => (window as any).__desktopTest.releaseStartupHealth());
      await expect(page.locator('#telegram-api-id')).toBeVisible({ timeout: 30_000 });
      expect(paletteRequests, 'AuthWizard must not fetch cmdk/CommandPalette chunks').toEqual([]);
    } finally {
      await unauthContext.close();
    }

    // 2b. Initial DesktopDashboard load before opening any dialog or CommandPalette
    const dashContext = await browser.newContext();
    try {
      const page = await dashContext.newPage();
      const blockedRequests: string[] = [];
      page.on('request', req => {
        const url = req.url();
        if (PHASE5_CHUNK_EXCLUSION_RE.test(url)) blockedRequests.push(url);
      });

      await desktopFixture(page);
      await page.goto(origin);
      await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
      expect(blockedRequests, 'initial DesktopDashboard load must not fetch @base-ui or cmdk chunks').toEqual([]);

      await page.keyboard.press('Control+k');
      await expect(page.getByRole('dialog', { name: 'File actions', exact: true })).toBeVisible({ timeout: 15_000 });
      await expect.poll(() => blockedRequests.length).toBeGreaterThan(0);
    } finally {
      await dashContext.close();
    }
  } finally {
    await new Promise<void>((done, reject) => server.close(error => (error ? reject(error) : done())));
  }
});
