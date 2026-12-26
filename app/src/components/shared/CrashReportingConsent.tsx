import { Bug, ShieldCheck } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui';

export function CrashReportingConsent() {
  const { settings, setCrashReportingConsent: decide } = useSettings();

  if (settings.crashReportingConsentSeen) return null;

  return (
    <Dialog open disablePointerDismissal onOpenChange={(open) => { if (!open) decide(false); }}>
      <DialogContent zIndexClassName="z-[300]" className="max-w-[460px] p-6">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-app-accent/10 text-app-accent-text">
          <Bug className="h-5 w-5" aria-hidden="true" />
        </div>
        <DialogHeader className="space-y-0">
          <DialogTitle id="crash-consent-title" className="text-lg font-semibold text-app-text">
            Help improve crash reliability?
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm leading-6 text-app-text-secondary">
            With your permission, Telegram Drive can send a small technical report only when the app crashes.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4 flex gap-3 rounded-lg border border-app-border-subtle bg-app-surface-sunken/30 p-3 text-xs leading-5 text-app-text-secondary">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-app-success" aria-hidden="true" />
          <span>
            Reports never include file names, file paths, file contents, Telegram messages, credentials, or personal identifiers. You can turn this off at any time in Settings.
          </span>
        </div>
        <DialogFooter className="mt-6 gap-3">
          <Button variant="ghost" size="lg" onClick={() => decide(false)} className="h-auto min-h-11 px-4">
            No thanks
          </Button>
          <Button variant="primary" size="lg" onClick={() => decide(true)} className="h-auto min-h-11 px-4">
            Allow crash reports
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
