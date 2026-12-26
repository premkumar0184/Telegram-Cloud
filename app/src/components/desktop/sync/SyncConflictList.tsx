import { AlertTriangle, X } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { useSync } from '../../../context/SyncContext';
import type { ConflictResolution } from '../../../types/sync';
import { userFacingError } from '../../../services/userFacingError';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';

export function SyncConflictList({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { conflicts, resolveConflict } = useSync();
  const resolve = async (pairId: number, path: string, resolution: ConflictResolution) => {
    try { await resolveConflict(pairId, path, resolution); }
    catch (error) { toast.error(userFacingError(error, t)); }
  };

  return (
    <div
      className="ui-enter-pop fixed inset-x-6 bottom-6 z-[180] mx-auto max-w-3xl overflow-hidden rounded-overlay border border-app-warning/30 bg-app-surface-raised shadow-[var(--shadow-floating)]"
      role="region"
      aria-labelledby="sync-conflict-title"
    >
      <div className="flex items-center justify-between border-b border-app-border-subtle px-4 py-3">
        <h2 id="sync-conflict-title" className="flex items-center gap-2 text-sm font-semibold text-app-text">
          <AlertTriangle className="h-4 w-4 text-app-warning" aria-hidden="true" />
          {t('sync.conflict.title')}
        </h2>
        <IconButton size="sm" label={t('common.close')} onClick={onClose}>
          <X className="h-4 w-4" aria-hidden="true" />
        </IconButton>
      </div>
      <div className="max-h-72 space-y-2 overflow-y-auto p-3">
        {(conflicts.data ?? []).map((conflict) => (
          <div key={`${conflict.pairId}:${conflict.relativePath}`} className="quiet-surface flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-app-text">{conflict.relativePath}</p>
              <p className="truncate text-xs text-app-text-tertiary">{conflict.label ?? conflict.localPath}</p>
            </div>
            <div className="flex gap-1.5">
              <Button size="xs" variant="secondary" onClick={() => void resolve(conflict.pairId, conflict.relativePath, 'keep_local')}>
                {t('sync.conflict.keep_local')}
              </Button>
              <Button size="xs" variant="secondary" onClick={() => void resolve(conflict.pairId, conflict.relativePath, 'keep_remote')}>
                {t('sync.conflict.keep_remote')}
              </Button>
              <Button size="xs" variant="primary" onClick={() => void resolve(conflict.pairId, conflict.relativePath, 'keep_both')}>
                {t('sync.conflict.keep_both')}
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
