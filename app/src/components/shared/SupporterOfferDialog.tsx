import { useRef } from 'react';
import { ArrowRight, CheckCircle2, Heart, MegaphoneOff, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SupporterPromptTrigger } from '../../services/supporterVisibility';
import { Button } from '../ui/Button';
import { Dialog, DialogContent } from '../ui/Dialog';
import { IconButton } from '../ui/IconButton';

interface SupporterOfferDialogProps {
  trigger: SupporterPromptTrigger;
  presentation?: 'dialog' | 'bottom-sheet' | 'tv-dialog';
  onClose: () => void;
  onOpenSupporter: () => void;
}

export function SupporterOfferDialog({
  trigger,
  presentation = 'dialog',
  onClose,
  onOpenSupporter,
}: SupporterOfferDialogProps) {
  const { t } = useTranslation();
  const initialFocusRef = useRef<HTMLButtonElement>(null);

  if (trigger === 'weekly') {
    return (
      <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogContent
          zIndexClassName="z-[260]"
          backdropClassName="backdrop-blur-none"
          initialFocus={initialFocusRef}
          aria-labelledby="supporter-offer-title"
          aria-describedby="supporter-offer-description"
          className="relative max-h-[calc(100dvh-2rem)] max-w-sm overflow-y-auto p-6"
        >
          <IconButton label={t('supporter_offer.close_label')} onClick={onClose} className="absolute end-2 top-2 min-h-11 min-w-11">
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
          <Heart className="h-7 w-7 text-app-accent-text" aria-hidden="true" />
          <h2 id="supporter-offer-title" className="mt-4 pe-3 text-lg font-semibold text-app-text">{t('supporter_offer.weekly_title')}</h2>
          <p id="supporter-offer-description" className="mt-3 text-sm leading-6 text-app-text-secondary">{t('supporter_offer.weekly_description')}</p>
          <p className="mt-3 text-xs leading-5 text-app-text-secondary">{t('supporter_offer.weekly_note')}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button ref={initialFocusRef} type="button" data-modal-autofocus variant="secondary" onClick={onClose} className="h-auto min-h-11 px-4 py-2 text-sm text-app-text-secondary">{t('supporter_offer.secondary_action')}</Button>
            <Button type="button" variant="primary" onClick={onOpenSupporter} className="h-auto min-h-11 px-4 py-2 text-sm font-semibold">{t('supporter_offer.primary_action')}</Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  const isBottomSheet = presentation === 'bottom-sheet';
  const titleKey = trigger === 'ad_dismissed'
    ? 'supporter_offer.ad_dismissed_title'
    : trigger === 'upload_completed'
      ? 'supporter_offer.upload_completed_title'
      : 'supporter_offer.download_completed_title';

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        zIndexClassName="z-[260]"
        initialFocus={initialFocusRef}
        aria-labelledby="supporter-offer-title"
        viewportClassName={isBottomSheet ? 'items-end sm:items-center' : undefined}
        className={`max-h-[calc(100dvh-2rem)] !w-[min(560px,calc(100vw-2rem))] !max-w-[560px] overflow-y-auto !p-0 ${isBottomSheet ? 'rounded-b-none sm:rounded-overlay' : ''}`}
      >
        <header className="flex items-center justify-between border-b border-app-border-subtle px-5 py-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-app-accent-text">
            {t('supporter_offer.eyebrow')}
          </span>
          <IconButton label={t('supporter_offer.close_label')} onClick={onClose} className="min-h-11 min-w-11">
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </header>

        <div className="p-6 text-center">
          <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-container bg-app-selected text-app-accent-text">
            <Heart className="h-8 w-8" aria-hidden="true" />
            <span className="absolute -bottom-1 -end-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-app-surface-raised bg-app-success text-app-accent-contrast">
              <MegaphoneOff className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>

          <h2 id="supporter-offer-title" className="mt-5 text-xl font-semibold text-app-text">
            {t(titleKey)}
          </h2>
          <div className="mt-3 text-3xl font-semibold tracking-tight text-app-text">
            {t('supporter_offer.price')}{' '}
            <span className="text-sm font-medium text-app-text-secondary">{t('supporter_offer.price_suffix')}</span>
          </div>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-app-text-secondary">
            {t('supporter_offer.description')}
          </p>
          <p className="mt-1 text-xs font-medium text-app-text">{t('supporter_offer.free_features')}</p>

          <div className="mx-auto mt-5 grid max-w-lg gap-2 text-start text-xs leading-5 text-app-text-secondary sm:grid-cols-3">
            {([
              'supporter_offer.benefit_lifetime',
              'supporter_offer.benefit_devices',
              'supporter_offer.benefit_updates',
            ] as const).map(key => (
              <span key={key} className="flex items-start gap-2 rounded-lg bg-app-surface-sunken/35 p-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-app-success" aria-hidden="true" />
                {t(key)}
              </span>
            ))}
          </div>

          <p className="mx-auto mt-4 max-w-md text-xs leading-5 text-app-text-secondary">
            {t('supporter_offer.project_support')}
          </p>
          <p className="mx-auto mt-2 max-w-md text-[11px] leading-5 text-app-text-tertiary">
            {t('supporter_offer.privacy_note')}
          </p>
        </div>

        <footer className="flex flex-col-reverse gap-2 border-t border-app-border-subtle px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <Button type="button" variant="ghost" onClick={onClose} className="h-auto min-h-11 px-4 py-2.5 text-sm font-medium">
            {t('supporter_offer.secondary_action')}
          </Button>
          <Button
            ref={initialFocusRef}
            type="button"
            data-modal-autofocus
            variant="primary"
            onClick={onOpenSupporter}
            trailingIcon={<ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />}
            className="h-auto min-h-11 px-5 py-3 text-sm font-semibold"
          >
            {t('supporter_offer.primary_action')}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
