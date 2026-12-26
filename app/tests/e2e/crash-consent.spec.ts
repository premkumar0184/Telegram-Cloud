import { expect, test } from '@playwright/test';
import { desktopFixture, openSettings } from './desktop-fixture';
import { exerciseCrashConsent } from './crash-consent-fixture';

test('Desktop crash report consent discards pending reports across withdrawal, re-enabling and restart', async ({ page }) => {
  await desktopFixture(page, { settings: { crashReportingConsentSeen: false } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Allow crash reports' }).click();
  const openPrivacy = async () => {
    await openSettings(page);
    await page.getByRole('button', { name: 'Privacy', exact: true }).click();
  };
  await openPrivacy();
  const reporting = page.getByRole('switch', { name: 'Send anonymous crash reports' });
  await expect(reporting).toBeChecked();
  await reporting.click();
  await expect(reporting).not.toBeChecked();
  await page.reload();
  await exerciseCrashConsent(page, openPrivacy);
});

test('Crash reporting consent resolves before What\'s New opens without concurrent inert portals', async ({ page }) => {
  await desktopFixture(page, { settings: { crashReportingConsentSeen: false } });
  await page.addInitScript(() => {
    if (!localStorage.getItem('telegram-drive.last-seen-version')) {
      localStorage.setItem('telegram-drive.last-seen-version', '0.0.0-prev');
    }
  });
  await page.goto('/');

  const consentDialog = page.getByRole('dialog', { name: 'Help improve crash reliability?', exact: true });
  await expect(consentDialog).toBeVisible();
  await expect(consentDialog).toHaveAttribute('aria-modal', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.locator('[data-base-ui-portal][data-base-ui-inert]')).toHaveCount(0);

  await consentDialog.getByRole('button', { name: 'No thanks', exact: true }).click();
  await expect(consentDialog).toHaveCount(0);

  const whatsNewDialog = page.getByRole('dialog', { name: /^What's new in / });
  await expect(whatsNewDialog).toBeVisible();
  await expect(whatsNewDialog).toHaveAttribute('aria-modal', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.locator('[data-base-ui-portal][data-base-ui-inert]')).toHaveCount(0);

  await whatsNewDialog.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(whatsNewDialog).toHaveCount(0);
});

test('Triple startup flow serializes CrashReportingConsent -> WhatsNewDialog -> DriveConceptTour without inert portals', async ({ page }) => {
  await desktopFixture(page, {
    settings: {
      crashReportingConsentSeen: false,
      driveTourSeen: false,
    },
  });
  await page.addInitScript(() => {
    if (!localStorage.getItem('telegram-drive.last-seen-version')) {
      localStorage.setItem('telegram-drive.last-seen-version', '0.0.0-prev');
    }
  });
  await page.goto('/');

  // 1. CrashReportingConsent opens alone
  const consentDialog = page.getByRole('dialog', { name: 'Help improve crash reliability?', exact: true });
  await expect(consentDialog).toBeVisible();
  await expect(consentDialog).toHaveAttribute('aria-modal', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.locator('[data-base-ui-portal][data-base-ui-inert]')).toHaveCount(0);

  await consentDialog.getByRole('button', { name: 'No thanks', exact: true }).click();
  await expect(consentDialog).toHaveCount(0);

  // 2. WhatsNewDialog opens alone after crash consent
  const whatsNewDialog = page.getByRole('dialog', { name: /^What's new in / });
  await expect(whatsNewDialog).toBeVisible();
  await expect(whatsNewDialog).toHaveAttribute('aria-modal', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.locator('[data-base-ui-portal][data-base-ui-inert]')).toHaveCount(0);

  await whatsNewDialog.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(whatsNewDialog).toHaveCount(0);

  // 3. DriveConceptTour opens alone after What's New without mutual inert portals
  const tourDialog = page.getByRole('dialog');
  await expect(tourDialog).toBeVisible();
  await expect(tourDialog.getByRole('heading', { name: 'Your Telegram account becomes the drive', exact: true })).toBeVisible();
  await expect(tourDialog).toHaveAttribute('aria-modal', 'true');
  await expect(tourDialog).toHaveCount(1);
  await expect(page.locator('[data-base-ui-portal][data-base-ui-inert]')).toHaveCount(0);

  await tourDialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(tourDialog.getByRole('heading', { name: 'Folders are private channels', exact: true })).toBeVisible();
  await tourDialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(tourDialog.getByRole('heading', { name: 'Store normally or protect first', exact: true })).toBeVisible();

  await expect(tourDialog.getByRole('button', { name: 'Open Help & FAQ', exact: true })).toBeEnabled();
  await tourDialog.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(tourDialog).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-base-ui-portal][data-base-ui-inert]')).toHaveCount(0);
  await expect(page.getByText('Holiday folder photo.jpg', { exact: true })).toBeVisible();
});


