import { CheckCircle2, Sparkles, X } from 'lucide-react';
import type { WhatsNewDetails } from '../../services/updateReliability';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  IconButton,
} from '../ui';

export function WhatsNewDialog({ details, onClose }: { details: WhatsNewDetails; onClose: () => void }) {
  const { t } = useTranslation();

  return (
    <Dialog open disablePointerDismissal onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent zIndexClassName="z-[250]" className="max-w-lg p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-app-selected p-2 text-app-accent-text">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <DialogHeader className="min-w-0 flex-1 space-y-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-app-accent-text">
                {t('runtime.update_complete')}
              </p>
              <DialogTitle id="whats-new-title" className="mt-1 text-xl font-semibold">
                {t('runtime.update_whats_new', { version: details.version })}
              </DialogTitle>
            </DialogHeader>
          </div>
          <IconButton label={t('common.close')} onClick={onClose} className="min-h-11 min-w-11">
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>

        <div className="mt-5 whitespace-pre-wrap rounded-control border border-app-border-subtle bg-app-surface-sunken p-4 text-sm leading-6 text-app-text-secondary">
          {details.body?.trim() || t('runtime.update_fallback')}
        </div>

        <div className="mt-4 flex items-center gap-2 text-xs text-app-text-secondary">
          <CheckCircle2 className="h-4 w-4 text-app-success" aria-hidden="true" />
          {t('runtime.update_verified')}
        </div>

        <DialogFooter className="mt-6">
          <Button variant="primary" size="lg" onClick={onClose} className="h-auto min-h-11 w-full">
            {t('auth.continue')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
