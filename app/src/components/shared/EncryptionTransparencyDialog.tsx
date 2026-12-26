import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { AlertTriangle, KeyRound, ShieldCheck, X } from 'lucide-react';
import type { EncryptionState } from '../../types';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  IconButton,
} from '../ui';

interface EncryptionTransparencyDialogProps {
  onClose: () => void;
  state?: EncryptionState;
}

export function EncryptionTransparencyDialog({ onClose, state }: EncryptionTransparencyDialogProps) {
  useTranslation();
  const locked = state === 'encrypted_locked' || state === 'encrypted_key_missing';

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent zIndexClassName="z-[290]" className="max-w-[520px] overflow-hidden !p-0">
        <div className="flex items-center justify-between gap-3 border-b border-app-border-subtle px-5 py-4">
          <DialogHeader className="min-w-0 flex-1">
            <DialogTitle id="protection-info-title" className="flex items-center gap-2 text-base font-semibold text-app-text">
              <ShieldCheck className="h-5 w-5 shrink-0 text-app-accent-text" aria-hidden="true" />
              <span>{state ? i18n.t('protection_copy.why') : i18n.t('protection_copy.how')}</span>
            </DialogTitle>
          </DialogHeader>
          <IconButton label={i18n.t('protection_copy.close')} onClick={onClose} className="min-h-11 min-w-11">
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>

        <div className="space-y-4 p-5 text-sm leading-6 text-app-text-secondary">
          {state && (
            <p className="rounded-lg border border-app-border-subtle bg-app-surface-sunken/30 p-3">
              <strong className="text-app-text">{i18n.t('protection_copy.current')}</strong>{' '}
              {locked
                ? i18n.t('protection_copy.locked')
                : state === 'encrypted_corrupt'
                  ? i18n.t('protection_copy.corrupt')
                  : i18n.t('protection_copy.unlocked')}
            </p>
          )}
          <div className="flex gap-3">
            <KeyRound className="mt-1 h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
            <p>{i18n.t('protection_copy.before_upload')}</p>
          </div>
          <div className="flex gap-3">
            <ShieldCheck className="mt-1 h-4 w-4 shrink-0 text-app-success" aria-hidden="true" />
            <p>{i18n.t('protection_copy.integrity')}</p>
          </div>
          <div className="flex gap-3 rounded-lg border border-app-warning/20 bg-app-warning/5 p-3">
            <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-app-warning" aria-hidden="true" />
            <p>
              <strong className="text-app-text">{i18n.t('protection_copy.limitations')}</strong>{' '}
              {i18n.t('protection_copy.recovery_warning')}
            </p>
          </div>
        </div>

        <DialogFooter className="border-t border-app-border-subtle px-5 py-4">
          <Button variant="primary" size="lg" onClick={onClose} className="h-auto min-h-11 px-4">
            {i18n.t('ui_copy.understood')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
