import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { Download, FolderOpen, Pause, Play, RefreshCw, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { actOnOfflinePack, createOfflinePack, type OfflinePackMessageKey, offlinePackPath, offlinePackTotals, readOfflinePacks, type OfflinePack, type OfflinePackAction, type OfflinePackSnapshot } from '../../services/offlinePacks';
import type { WorkspaceFile } from '../../services/workspace';
import { formatBytes } from '../../utils';
import { Badge, Button, IconButton, Input, Progress, Select } from '../ui';

export interface OfflinePacksPanelProps {
  ownerId: string;
  selectedFiles: WorkspaceFile[];
  collectionName?: string;
  onOpen: (file: WorkspaceFile, path?: string, isCurrent?: () => boolean) => void | Promise<void>;
}
const control = 'min-h-11 rounded-xl';

export function OfflinePacksPanel({ ownerId, selectedFiles, collectionName, onOpen }: OfflinePacksPanelProps) {
  const { t } = useTranslation();
  const text = (key: OfflinePackMessageKey, values?: Record<string, string | number>) => t(`offlinePacks.${key}`, values);
  const [snapshot, setSnapshot] = useState<OfflinePackSnapshot | null>(null);
  const [name, setName] = useState(collectionName || text('default_name'));
  const [wifiOnly, setWifiOnly] = useState(true);
  const [expiryDays, setExpiryDays] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [remove, setRemove] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [limit, setLimit] = useState(100);
  const dialogId = useId();
  const mountedRef = useRef(true);
  const generation = useRef(0);
  const owner = useRef(ownerId);
  const ownerEpoch = useRef(0);
  const performSeq = useRef(0);
  const confirmRemoveRef = useRef<HTMLElement>(null);
  const removeTriggersRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  if (owner.current !== ownerId) { owner.current = ownerId; ownerEpoch.current++; }
  const files = useMemo(() => [...new Map(selectedFiles.map(file => [file.key, file])).values()], [selectedFiles]);
  const required = files.filter(file => !file.encryption_state || file.encryption_state === 'plain').reduce((sum, file) => sum + file.size, 0);
  const protectedFiles = files.some(file => file.encryption_state && file.encryption_state !== 'plain');
  const data = snapshot?.ownerId === ownerId ? snapshot : null;
  const refresh = useCallback(async () => {
    const expectedOwner = ownerId;
    const expectedEpoch = ownerEpoch.current;
    const request = ++generation.current;
    const isCurrent = () =>
      mountedRef.current
      && request === generation.current
      && owner.current === expectedOwner
      && ownerEpoch.current === expectedEpoch;
    try {
      const result = await readOfflinePacks(expectedOwner);
      if (isCurrent()) setSnapshot(result);
    } catch {
      if (isCurrent()) setError(true);
    }
  }, [ownerId]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    setSnapshot(null); setError(false); setBusy(null); setExpanded(null); setRemove(null);
    void refresh();
    const timer = window.setInterval(() => void refresh(), 3000);
    let disposed = false; let unlisten: (() => void) | undefined;
    void listen<{ ownerId: string }>('offline-pack-changed', event => {
      if (!disposed && mountedRef.current && event.payload.ownerId === ownerId) void refresh();
    }).then(stop => {
      if (disposed || !mountedRef.current) stop();
      else unlisten = stop;
    }).catch(() => {});
    return () => {
      disposed = true;
      generation.current++;
      ownerEpoch.current++;
      window.clearInterval(timer);
      unlisten?.();
    };
  }, [ownerId, refresh]);
  useEffect(() => {
    if (remove) {
      confirmRemoveRef.current?.scrollIntoView?.({ block: 'nearest' });
      confirmRemoveRef.current?.focus({ preventScroll: true });
    }
  }, [remove]);
  useEffect(() => {
    if (remove && data && !data.packs.some(pack => pack.id === remove)) {
      setRemove(null);
    }
  }, [data, remove]);

  const dismissRemove = (packId: string) => {
    setRemove(null);
    const trigger = removeTriggersRef.current.get(packId);
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  };
  const perform = async (key: string, action: (isCurrent: () => boolean) => Promise<unknown>) => {
    if (busy) return;
    const expectedOwner = ownerId;
    const expectedEpoch = ownerEpoch.current;
    const token = ++performSeq.current;
    const isCurrent = () =>
      mountedRef.current
      && owner.current === expectedOwner
      && ownerEpoch.current === expectedEpoch;
    setBusy(key); setError(false);
    try {
      await action(isCurrent);
      if (isCurrent()) await refresh();
    } catch {
      if (isCurrent()) setError(true);
    } finally {
      if (isCurrent() && token === performSeq.current) setBusy(null);
    }
  };
  const packAction = (pack: OfflinePack, action: OfflinePackAction, fileKey?: string) => void perform(pack.id, () => actOnOfflinePack(ownerId, pack.id, action, fileKey));
  const status = (value: string) => text((value === 'error' ? 'failed' : value) as OfflinePackMessageKey);
  const waiting = (reason: string | null) => text(reason === 'WAITING_FOR_WIFI' ? 'waiting_wifi' : reason === 'WAITING_FOR_STORAGE' ? 'waiting_storage' : reason === 'NETWORK_STATUS_UNKNOWN' ? 'network_unknown' : 'waiting_network');

  return <section className="space-y-4" aria-label={text('title')}>
    <header><h2 className="text-lg font-semibold">{text('title')}</h2><p className="mt-1 text-sm text-app-text-secondary">{text('description')}</p></header>
    <form className="space-y-3 rounded-2xl border border-app-border bg-app-surface p-4" onSubmit={event => { event.preventDefault(); void perform('create', async isCurrent => {
      const pack = await createOfflinePack(ownerId, name.trim(), files, wifiOnly, expiryDays ? Date.now() + expiryDays * 86_400_000 : null);
      if (isCurrent()) await actOnOfflinePack(ownerId, pack.id, 'start');
    }); }}>
      <label className="block text-sm">{text('name')}<Input required maxLength={120} value={name} onChange={event => setName(event.target.value)} className={`${control} mt-1 w-full text-sm`} /></label>
      <p className="text-sm font-medium">{files.length ? text('selection', { count: files.length, size: formatBytes(required) }) : text('select_files')}</p>
      {files.length > 0 && <details className="text-xs"><summary className="min-h-11 cursor-pointer py-3">{text('selected_list')}</summary><ol className="max-h-48 space-y-1 overflow-auto rounded-lg border border-app-border-subtle bg-app-canvas p-2">{files.map(file => <li key={file.key} className="flex justify-between gap-3"><span className="truncate">{file.folderName} / {file.name}</span><span className="shrink-0 text-app-text-secondary">{formatBytes(file.size)}</span></li>)}</ol></details>}
      {data && <p className="text-xs text-app-text-secondary">{text('free_space', { size: formatBytes(data.freeBytes), reserve: formatBytes(data.reserveBytes) })}</p>}
      {data && required + data.reserveBytes > data.freeBytes && <p className="text-xs text-app-warning">{text('low_space')}</p>}
      {protectedFiles && <p className="text-xs text-app-warning">{text('protected_note')}</p>}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="accent-app-accent" checked={wifiOnly} onChange={event => setWifiOnly(event.target.checked)} />{text('wifi_only')}</label>
      <label className="flex flex-wrap items-center gap-2 text-sm">{text('expires')}<Select value={expiryDays} onChange={event => setExpiryDays(Number(event.target.value))} className={`${control} text-sm`}><option value={0}>{text('never')}</option>{[7, 14, 30, 90].map(days => <option key={days} value={days}>{text('days', { count: days })}</option>)}</Select></label>
      <p className="text-xs text-app-text-secondary">{text('expiry_note')}</p>
      <Button type="submit" variant="primary" disabled={busy !== null || !files.length || !name.trim()} leadingIcon={<Download className="h-4 w-4" />} className={control}>{text(busy === 'create' ? 'creating' : 'download')}</Button>
    </form>
    {error && <p role="alert" className="rounded-xl border border-app-danger/30 bg-app-danger/10 p-3 text-sm text-app-danger">{text('error')}</p>}
    <p className="text-xs text-app-text-secondary">{text('ready_note')} {text('resume_note')}</p>
    {data?.packs.length === 0 && <p className="py-6 text-center text-sm text-app-text-secondary">{text('no_packs')}</p>}
    {data?.packs.map(pack => {
      const totals = offlinePackTotals(pack);
      const active = ['running', 'queued', 'waiting'].includes(pack.status);
      const percent = totals.totalBytes > 0 ? Math.round((totals.downloadedBytes / totals.totalBytes) * 100) : 0;
      return <article key={pack.id} className="space-y-3 rounded-2xl border border-app-border bg-app-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="break-words font-semibold">{pack.name}</h3><Badge tone={pack.status === 'ready' ? 'success' : pack.status === 'error' ? 'danger' : pack.status === 'waiting' ? 'warning' : 'neutral'}>{status(pack.status)}</Badge></div>
        <p className="text-xs text-app-text-secondary">{text('progress', { ready: totals.readyFiles, count: totals.totalFiles, size: formatBytes(totals.downloadedBytes) })}</p>
        <Progress value={percent} label={pack.name} className="h-2 w-full" />
        {pack.status === 'waiting' && <p role="status" className="text-xs text-app-warning">{waiting(pack.waitingReason)}</p>}
        {pack.expiresAt && <p className="text-xs text-app-text-secondary">{text('expires_at', { date: new Date(pack.expiresAt).toLocaleString() })}</p>}
        <div className="flex flex-wrap gap-2">
          {active ? <><Button variant="secondary" disabled={busy !== null} onClick={() => packAction(pack, 'pause')} leadingIcon={<Pause className="h-4 w-4" />} className={control}>{text('pause')}</Button><Button variant="secondary" disabled={busy !== null} onClick={() => packAction(pack, 'cancel')} className={control}>{text('cancel')}</Button></>
            : pack.status !== 'ready' && pack.status !== 'expired' && <Button variant="secondary" disabled={busy !== null} onClick={() => packAction(pack, 'retry')} leadingIcon={<Play className="h-4 w-4" />} className={control}>{text(pack.status === 'error' ? 'retry' : 'resume')}</Button>}
          <Button variant="secondary" onClick={() => { setExpanded(expanded === pack.id ? null : pack.id); setLimit(100); }} className={control}>{text('files')}</Button>
          <Button
            ref={node => {
              if (node) removeTriggersRef.current.set(pack.id, node);
              else removeTriggersRef.current.delete(pack.id);
            }}
            variant="secondary"
            disabled={busy !== null}
            onClick={() => setRemove(pack.id)}
            leadingIcon={<Trash2 className="h-4 w-4" />}
            className={control}
          >
            {text('remove')}
          </Button>
        </div>
        {remove === pack.id && (
          <section
            ref={confirmRemoveRef}
            tabIndex={-1}
            role="alertdialog"
            aria-modal="false"
            aria-labelledby={`${dialogId}-remove-title`}
            aria-describedby={`${dialogId}-remove-desc`}
            onKeyDown={event => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.stopPropagation();
                dismissRemove(pack.id);
              }
            }}
            className="space-y-2 rounded-xl border border-app-warning/25 bg-app-warning/10 p-3 outline-none"
          >
            <h4 id={`${dialogId}-remove-title`} className="text-sm font-semibold">{text('remove_title')}</h4>
            <p id={`${dialogId}-remove-desc`} className="text-xs text-app-text-secondary">{text('remove_description')}</p>
            <div className="flex gap-2">
              <Button variant="danger" disabled={busy !== null} onClick={() => { packAction(pack, 'remove'); setRemove(null); }} className={control}>{text('remove_confirm')}</Button>
              <Button variant="secondary" onClick={() => dismissRemove(pack.id)} className={control}>{text('back')}</Button>
            </div>
          </section>
        )}
        {expanded === pack.id && <><ul className="space-y-2">{pack.files.slice(0, limit).map(item => <li key={item.file.key} className="rounded-xl border border-app-border-subtle bg-app-canvas p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="break-words text-sm">{item.file.name}</p><p className="mt-1 text-xs text-app-text-secondary">{status(item.status)} · {formatBytes(item.downloadedBytes)} / {formatBytes(item.file.size)}</p></div><div className="flex shrink-0 flex-wrap gap-1">
          {item.status === 'ready' && <Button variant="secondary" disabled={busy !== null} aria-label={`${text('open')} ${item.file.name}`} onClick={() => void perform(pack.id, async isCurrent => { const path = await offlinePackPath(ownerId, pack.id, item.file.key); if (isCurrent()) await onOpen(item.file, path, isCurrent); })} leadingIcon={<FolderOpen className="h-4 w-4" />} className={control}>{text('open')}</Button>}
          {['error', 'cancelled'].includes(item.status) && <IconButton disabled={busy !== null} onClick={() => packAction(pack, 'retry_file', item.file.key)} className="min-h-11 min-w-11 rounded-xl border border-app-border bg-app-surface-raised" label={`${text('file_retry')} ${item.file.name}`}><RefreshCw className="h-4 w-4" /></IconButton>}
          {['pending', 'downloading'].includes(item.status) && <Button variant="secondary" disabled={busy !== null} onClick={() => packAction(pack, 'cancel_file', item.file.key)} className={control} aria-label={`${text('file_cancel')} ${item.file.name}`}>{text('file_cancel')}</Button>}
        </div></div>{item.status === 'unsupported' && <p className="mt-2 text-xs text-app-warning">{text('protected_note')}</p>}</li>)}</ul>{pack.files.length > limit && <Button variant="secondary" className={control} onClick={() => setLimit(value => value + 100)}>{text('load_more')}</Button>}</>}
      </article>;
    })}
  </section>;
}
