import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { AlertTriangle, KeyRound, Network, ShieldCheck, X } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  IconButton,
} from '../ui';

export type LocalAccessService = 'webdav' | 'rest';

export function AccessTransparencyDialog({ service, onClose }: { service: LocalAccessService; onClose: () => void }) {
  useTranslation();
  const isWebDav = service === 'webdav';

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent zIndexClassName="z-[290]" className="max-w-[540px] overflow-hidden !p-0">
        <div className="flex items-center justify-between gap-3 border-b border-app-border-subtle px-5 py-4">
          <DialogHeader className="min-w-0 flex-1">
            <DialogTitle id="local-access-title" className="flex items-center gap-2 text-base font-semibold text-app-text">
              <Network className="h-5 w-5 shrink-0 text-app-accent-text" aria-hidden="true" />
              <span>{isWebDav ? i18n.t('access_copy.webdav_title') : i18n.t('access_copy.rest_title')}</span>
            </DialogTitle>
          </DialogHeader>
          <IconButton label={i18n.t('access_copy.close')} onClick={onClose} className="min-h-11 min-w-11">
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>

        <div className="space-y-4 p-5 text-sm leading-6 text-app-text-secondary">
          <div className="flex gap-3">
            <Network className="mt-1 h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
            <p>{i18n.t('access_copy.server_scope')}</p>
          </div>
          <div className="flex gap-3">
            <KeyRound className="mt-1 h-4 w-4 shrink-0 text-app-warning" aria-hidden="true" />
            <p>{isWebDav ? i18n.t('access_copy.webdav_token') : i18n.t('access_copy.rest_key')}</p>
          </div>
          <div className="flex gap-3">
            <ShieldCheck className="mt-1 h-4 w-4 shrink-0 text-app-success" aria-hidden="true" />
            <p>{isWebDav ? i18n.t('access_copy.webdav_changes') : i18n.t('access_copy.rest_changes')}</p>
          </div>
          <div className="flex gap-3 rounded-lg border border-app-warning/20 bg-app-warning/5 p-3">
            <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-app-warning" aria-hidden="true" />
            <p>
              <strong className="text-app-text">{i18n.t('access_copy.protection_label')}</strong>{' '}
              {i18n.t('access_copy.protection_warning')}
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
