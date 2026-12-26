import { SupporterRecoveryReceipt } from '../../../shared/SupporterRecoveryReceipt';
import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, CreditCard, Heart, KeyRound, Megaphone } from 'lucide-react';
import { open } from '@tauri-apps/plugin-shell';
import { toast } from 'sonner';
import { useSupporter } from '../../../../context/SupporterContext';
import { shouldOfferNewSupporterPurchase } from '../../../../services/supporterVisibility';
import { supporterErrorMessage, supporterPaymentMessage, supporterStatusMessage } from '../../../../services/supporterMessages';
import { Badge, Button, Input, Surface } from '../../../ui';

export function SupporterSettingsSection() {
  const { t } = useTranslation();
  const { status, beginCheckout, pollCheckout, activate, refreshEntitlement } = useSupporter();
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [checkoutPending, setCheckoutPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const termsUrl = status.terms_url ?? 'https://github.com/caamer20/Telegram-Drive/blob/main/SUPPORTER_TERMS.md';
  const supportUrl = 'https://github.com/caamer20/Telegram-Drive/issues/new/choose';
  const canPurchase = shouldOfferNewSupporterPurchase(status) && !status.checkout_pending;
  const canRefresh = ['active', 'needs_refresh', 'expired'].includes(status.state);
  const canRestore = !status.ad_free && !['loading', 'unavailable', 'revoked'].includes(status.state);
  const isReturningSupporter = !status.ad_free && !canPurchase
    && (status.state === 'expired' || status.recovery_code_saved);
  const statusTitle = status.state === 'loading'
    ? t('supporter_license.checking')
    : status.state === 'revoked'
      ? t('supporter_license.revoked')
      : status.state === 'expired'
        ? t('supporter_license.expired')
        : status.state === 'unavailable'
          ? t('supporter_license.unavailable')
          : status.recovery_code_saved
            ? t('supporter_license.previous_purchase')
            : t('supporter_license.inactive');

  const checkPayment = async (quiet = false) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await pollCheckout();
      if (!mountedRef.current) return;
      if (result.status === 'completed') {
        toast.success(supporterPaymentMessage(result, t));
      } else if (!quiet) {
        toast.info(supporterPaymentMessage(result, t));
      }
    } catch (error) {
      if (mountedRef.current && !quiet) toast.error(supporterErrorMessage(error, t));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  useEffect(() => {
    setCheckoutPending(Boolean(status.checkout_pending));
  }, [status.ad_free, status.checkout_pending]);

  const startCheckout = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const checkout = await beginCheckout(status.terms_version);
      if (!mountedRef.current) return;
      await open(checkout.approval_url);
      if (mountedRef.current) setCheckoutPending(true);
    } catch (error) {
      if (mountedRef.current) toast.error(supporterErrorMessage(error, t));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const recoverPurchase = async () => {
    if (!recoveryCode.trim() || busy) return;
    setBusy(true);
    try {
      await activate(recoveryCode.trim(), status.terms_version);
      if (!mountedRef.current) return;
      setRecoveryCode('');
      toast.success(t('supporter_license.purchase_restored'));
    } catch (error) {
      if (mountedRef.current) toast.error(supporterErrorMessage(error, t));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleRefreshEntitlement = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await refreshEntitlement();
      if (mountedRef.current) toast.success(t('supporter_license.verification_refreshed'));
    } catch (error) {
      if (mountedRef.current) toast.error(supporterErrorMessage(error, t));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const recoveryNotice = (status.ad_free || status.recovery_code_saved)
    ? <SupporterRecoveryReceipt deliveryPending={Boolean(status.checkout_pending)} storageHelp={t('supporter_license.recovery_storage_desktop')} />
    : null;

  if (status.ad_free) {
    return (
      <section id="desktop-supporter-section" tabIndex={-1} className="rounded-container border border-app-success/25 bg-app-success/5 p-4" aria-labelledby="supporter-settings-title">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-app-success" aria-hidden="true" />
          <h3 id="supporter-settings-title" className="text-sm font-semibold text-app-text">{t('supporter_license.purchased_title')}</h3>
        </div>
        {recoveryNotice}
        <details className="mt-4 text-xs leading-5 text-app-text-secondary">
          <summary className="cursor-pointer font-medium text-app-text">{t('supporter_license.manage_license')}</summary>
          <p className="mt-3">{supporterStatusMessage(status, t)}</p>
          <p className="mt-2">{t('supporter_license.updates_preserved')}</p>
          <p className="mt-3"><strong className="text-app-text">{t('supporter_license.step_recovery_title')}</strong>{' '}{t('supporter_license.recovery_storage_desktop')}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {checkoutPending && <Button type="button" variant="secondary" disabled={busy} onClick={() => void checkPayment()} className="h-auto px-4 py-2.5 text-xs font-medium">{t('supporter_license.check_payment')}</Button>}
            {canRefresh && <Button type="button" variant="secondary" disabled={busy} onClick={() => void handleRefreshEntitlement()} className="h-auto px-4 py-2.5 text-xs font-medium">{t('supporter_license.refresh_verification')}</Button>}
            <Button type="button" variant="ghost" onClick={() => void open(termsUrl).catch(() => {})} className="h-auto px-3 py-2.5 text-xs">{t('supporter_license.terms_action')}</Button>
            <Button type="button" variant="ghost" onClick={() => void open(supportUrl).catch(() => {})} className="h-auto px-3 py-2.5 text-xs">{t('supporter_license.help_action')}</Button>
          </div>
        </details>
      </section>
    );
  }

  return (
    <section id="desktop-supporter-section" tabIndex={-1} className="rounded-container border border-app-accent/20 bg-app-accent/5 p-4" aria-labelledby="supporter-settings-title">
      <div className="flex items-start gap-3">
        <Heart className="mt-0.5 h-5 w-5 shrink-0 text-app-accent-text" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h3 id="supporter-settings-title" className="text-sm font-semibold text-app-text">{t('supporter_license.nav_title')}</h3>
          <p className="mt-1 text-xs leading-5 text-app-text-secondary">{t('supporter_license.description')}</p>
          <Surface className={`mt-3 p-3 text-xs leading-5 text-app-text-secondary ${status.state === 'revoked' ? 'border-app-danger/25 bg-app-danger/5' : 'border-app-border-subtle bg-app-surface-sunken/25'}`}>
            <strong className={status.state === 'revoked' ? 'text-app-danger' : 'text-app-text'}>{statusTitle}</strong>
            <span className="mt-1 block">{supporterStatusMessage(status, t)}</span>
            {isReturningSupporter && <span className="mt-1 block font-medium text-app-text">{t('supporter_license.returning_warning')}</span>}
          </Surface>
        </div>
      </div>

      {canPurchase && (
        <div className="mt-5 space-y-4">
          <Surface raised className="border-app-accent/30 bg-app-surface p-5 text-center">
            <Badge tone="accent" className="uppercase tracking-[0.14em] text-app-accent-text">{t('supporter_license.ad_free_life')}</Badge>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-app-text">$5 <span className="text-sm font-medium text-app-text-secondary">{t('supporter_offer.price_suffix')}</span></div>
            <p className="mt-2 text-sm font-medium text-app-text">{t('supporter_license.single_payment')}</p>
            <p className="mt-1 text-xs leading-5 text-app-text-secondary">{t('supporter_license.devices_updates')}</p>
          </Surface>

          <div className="grid gap-3 sm:grid-cols-2" aria-label={t('supporter_license.comparison_label')}>
            <Surface className="border-app-border-subtle bg-app-surface-sunken/20 p-4">
              <strong className="text-sm text-app-text">{t('supporter_license.free_forever')}</strong>
              <ul className="mt-3 space-y-2 text-xs leading-5 text-app-text-secondary">
                <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-app-success" />{t('supporter_license.all_features')}</li>
                <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-app-success" />{t('supporter_license.no_account_subscription')}</li>
                <li className="flex gap-2"><Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-app-text-tertiary" />{t('supporter_license.sponsors_labeled')}</li>
              </ul>
            </Surface>
            <Surface className="border-app-accent/30 bg-app-accent/5 p-4">
              <strong className="text-sm text-app-text">{t('supporter_license.supporter_tier')}</strong>
              <ul className="mt-3 space-y-2 text-xs leading-5 text-app-text-secondary">
                <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-app-success" />{t('supporter_license.all_features')}</li>
                <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-app-success" />{t('supporter_license.sponsors_removed')}</li>
                <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-app-success" />{t('supporter_license.updates_activated')}</li>
              </ul>
            </Surface>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-app-text-secondary">{t('supporter_license.activation_heading')}</h4>
            <ol className="mt-3 grid gap-3 sm:grid-cols-3">
              {([
                [CreditCard, '1', t('supporter_license.step_pay_title'), t('supporter_license.step_pay_description')],
                [CheckCircle2, '2', t('supporter_license.step_return_title'), t('supporter_license.step_return_description')],
                [KeyRound, '3', t('supporter_license.step_recovery_title'), t('supporter_license.step_recovery_description')],
              ] as const).map(([Icon, number, title, description]) => (
                <li key={number} className="quiet-surface border-app-border-subtle bg-app-surface-sunken/20 p-3">
                  <div className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-app-selected text-xs font-semibold text-app-accent-text">{number}</span><Icon className="h-4 w-4 text-app-accent-text" /></div>
                  <strong className="mt-2 block text-xs text-app-text">{title}</strong>
                  <p className="mt-1 text-xs leading-5 text-app-text-secondary">{description}</p>
                </li>
              ))}
            </ol>
          </div>

          <Surface className="border-app-success/20 bg-app-success/5 p-3 text-xs leading-5 text-app-text-secondary"><strong className="text-app-text">{t('supporter_license.privacy_heading')}</strong>{' '}{t('supporter_license.privacy_description')}</Surface>
        </div>
      )}

      {recoveryNotice}

      {checkoutPending && (
        <Surface role="status" className="mt-4 border-app-accent/25 bg-app-accent/5 p-3 text-xs leading-5 text-app-text-secondary">
          <strong className="text-app-text">{t('supporter_license.waiting_payment')}</strong>
          <p className="mt-1">{t('supporter_license.waiting_payment_desktop')}</p>
        </Surface>
      )}

      {canPurchase && (
        <details className="mt-4 rounded-container border border-app-warning/25 bg-app-warning/5 p-3 text-xs leading-5 text-app-text-secondary">
          <summary className="cursor-pointer font-medium text-app-text"><span className="inline-flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-app-warning" />{t('supporter_license.purchase_info')}</span></summary>
          <p className="mt-2">{t('supporter_license.purchase_policy_desktop')}</p>
        </details>
      )}

      {(canPurchase || canRestore) && (
        <label className="mt-4 flex cursor-pointer items-start gap-3 text-xs leading-5 text-app-text-secondary">
          <input type="checkbox" checked={acceptedTerms} onChange={event => setAcceptedTerms(event.target.checked)} className="mt-1 accent-app-accent" />
          <span><Trans t={t} i18nKey="supporter_license.consent_desktop" components={{ terms: <button type="button" onClick={event => { event.preventDefault(); void open(termsUrl).catch(() => {}); }} className="text-app-accent-text underline underline-offset-2" /> }} /></span>
        </label>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {canPurchase && (
          <Button type="button" variant="primary" size="lg" disabled={!acceptedTerms || busy || checkoutPending} onClick={() => void startCheckout()} className="h-auto px-5 py-3 text-sm font-semibold">{busy ? t('supporter_license.preparing_checkout') : checkoutPending ? t('supporter_license.checkout_opened') : t('supporter_license.purchase_action')}</Button>
        )}
        {checkoutPending && <Button type="button" variant="secondary" disabled={busy} onClick={() => void startCheckout()} className="h-auto px-4 py-2.5 text-xs font-medium">{t('supporter_offer.resume_checkout')}</Button>}
        {checkoutPending && <Button type="button" variant="secondary" disabled={busy} onClick={() => void checkPayment()} className="h-auto px-4 py-2.5 text-xs font-medium">{t('supporter_license.check_payment')}</Button>}
        {canRefresh && <Button type="button" variant="secondary" disabled={busy} onClick={() => void handleRefreshEntitlement()} className="h-auto px-4 py-2.5 text-xs font-medium">{t('supporter_license.refresh_verification')}</Button>}
        <Button type="button" variant="ghost" onClick={() => void open(termsUrl).catch(() => {})} className="h-auto px-3 py-2.5 text-xs">{t('supporter_license.terms_action')}</Button>
        <Button type="button" variant="ghost" onClick={() => void open(supportUrl).catch(() => {})} className="h-auto px-3 py-2.5 text-xs">{t('supporter_license.help_action')}</Button>
      </div>

      {canRestore && (
        <details className="mt-4 rounded-container border border-app-border-subtle bg-app-surface-sunken/20 p-3">
          <summary className="cursor-pointer text-xs font-medium text-app-text">{t('supporter_license.restore_heading_desktop')}</summary>
          <p className="mt-2 text-xs leading-5 text-app-text-secondary">{t('supporter_license.restore_description_desktop')}</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Input dir="ltr" aria-label={t('supporter_license.recovery_code_label')} value={recoveryCode} onChange={event => setRecoveryCode(event.target.value)} placeholder={t('supporter_license.recovery_example')} autoComplete="off" spellCheck={false} className="h-auto min-w-0 flex-1 bg-app-surface px-3 py-2 text-xs" />
            <Button type="button" variant="secondary" disabled={!acceptedTerms || !recoveryCode.trim() || busy} onClick={() => void recoverPurchase()} className="h-auto px-4 py-2 text-xs font-medium">{t('supporter_license.restore_action_desktop')}</Button>
          </div>
          <p className="mt-2 text-xs leading-5 text-app-text-tertiary">{t('supporter_license.restore_help')}</p>
        </details>
      )}
    </section>
  );
}
