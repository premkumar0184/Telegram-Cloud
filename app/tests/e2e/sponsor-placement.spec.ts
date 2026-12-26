import { expect, test } from '@playwright/test';
import { desktopFixture, nativeCalls } from './desktop-fixture';
import { SPONSOR_AD_INTERVAL_MS } from '../../src/services/supporterVisibility';

for (const supporterState of ['inactive', 'active', 'needs_refresh'] as const) {
  test(`desktop client stays ad-free for ${supporterState} accounts, including on first launch and after the legacy interval`, async ({ page }) => {
    await page.clock.install();
    await desktopFixture(page, {
      supporterState,
      gatewaySeen: false,
      settings: { supporterPromptLastShownAt: 0 },
    });
    const adRequests: string[] = [];
    page.on('request', request => {
      if (request.url().includes('/ad-banner')) adRequests.push(request.url());
    });

    await page.goto('/');
    await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });

    // No post-login ad gateway, no floating sponsor banner, no upsell dialog, and no /ad-banner requests.
    await expect(page.getByRole('dialog', { name: 'A quick message from our sponsor' })).toHaveCount(0);
    await expect(page.getByRole('complementary', { name: /Sponsored advertisement/ })).toHaveCount(0);
    await expect(page.locator('iframe[src*="/ad-banner"]')).toHaveCount(0);

    await page.clock.fastForward(SPONSOR_AD_INTERVAL_MS + 60_000);
    await expect(page.getByRole('complementary', { name: /Sponsored advertisement/ })).toHaveCount(0);
    await expect(page.locator('iframe[src*="/ad-banner"]')).toHaveCount(0);
    expect(adRequests).toEqual([]);
  });
}

for (const [language, expected] of [['en', 'Sponsored — View offer'], ['es', 'Patrocinado — Ver oferta'], ['bn-BD', 'স্পন্সর — অফার দেখুন']] as const) {
  test(`TV sponsor button preserves its short offer meaning in ${language}`, async ({ page }) => {
    await desktopFixture(page, { platform: 'android', isTelevision: true, supporterState: 'inactive', settings: { language } });
    await page.goto('/?a11y-fixture=sponsor-mobile');
    const button = page.getByRole('button', { name: expected, exact: true });
    await expect(button).toBeVisible();
    await button.click();
    await expect.poll(async () => (await nativeCalls(page, 'plugin:shell|open')).some(call => call.args.path?.includes('psid=android_banner'))).toBe(true);
    expect(await nativeCalls(page, 'cmd_begin_supporter_checkout')).toHaveLength(0);
  });
}
