import { AlertTriangle, CheckCircle2, Clock3, CloudOff, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSync } from '../../../context/SyncContext';

export function SyncStatusBadge({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useTranslation();
  const { status } = useSync();
  const value = status.data;
  const waiting = value?.pairs.some(pair => pair.phase === 'waiting');
  const waitingForTelegram = value?.pairs.some(pair => pair.phase === 'waiting' && pair.waitReason === 'telegram');
  const state = !value?.enabled || value.activePairs === 0 ? 'disabled'
    : value.conflicts > 0 || value.lastError ? 'warning'
      : value.running ? 'syncing' : waiting ? 'waiting' : 'synced';
  const details = {
    disabled: { label: t('sync.status.disabled'), icon: CloudOff, className: 'text-app-text-tertiary' },
    warning: { label: t('sync.status.conflicts'), icon: AlertTriangle, className: 'text-app-warning' },
    syncing: { label: t('sync.status.syncing'), icon: RefreshCw, className: 'text-app-accent-text' },
    waiting: { label: t(waitingForTelegram ? 'syncPreview.waiting_telegram' : 'syncPreview.waiting'), icon: Clock3, className: 'text-app-text-secondary' },
    synced: { label: t('sync.status.synced'), icon: CheckCircle2, className: 'text-app-success' },
  }[state];
  const Icon = details.icon;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent('telegram-drive-open-settings', { detail: { tab: 'sync' } }))}
      className={`quiet-control flex h-8 w-full min-w-0 items-center ${collapsed ? 'justify-center px-0' : 'gap-2 px-2.5'} text-metadata font-medium ${details.className}`}
      title={details.label}
      aria-label={details.label}
    >
      <Icon className={`h-4 w-4 shrink-0 ${state === 'syncing' ? 'animate-spin' : ''}`} aria-hidden="true" />
      {!collapsed && <span className="min-w-0 truncate text-start">{details.label}</span>}
    </button>
  );
}
