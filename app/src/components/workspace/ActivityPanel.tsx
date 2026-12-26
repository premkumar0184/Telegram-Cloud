import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Activity, Copy, Pause, Play, RefreshCw, RotateCcw } from 'lucide-react';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import { usePlatform } from '../../hooks/usePlatform';
import { useConfirm } from '../../context/ConfirmContext';
import { invoke } from '@tauri-apps/api/core';
import type { VaultStatus } from '../../types';
import { supplyTransferPromptToken, transferItemAction } from '../../services/desktopTransferEngine';
import { adoptLegacyTransfers, discardLegacyTransfers, readTransferActivity, redactedTransferReport, protectedActivityMetadata, type ActivityJob } from '../../services/transferActivity';
import { userFacingError } from '../../services/userFacingError';
import { formatBytes } from '../../utils';
import { Button } from '../ui';

const button = 'min-h-11 rounded-xl';
const attention = (job: ActivityJob) => job.persistencePending || ['failed', 'paused', 'waiting_for_unlock', 'waiting_for_network', 'cooldown'].includes(job.status);

export function ActivityPanel({ ownerId }: { ownerId: string }) {
  const { t } = useTranslation();
  const { promptSecret } = useConfirm();
  const { isDesktop } = usePlatform();
  const query = useQuery({ queryKey: ['transfer-activity', ownerId], queryFn: () => readTransferActivity(ownerId), enabled: isDesktop, refetchInterval: 5_000 });
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showLegacy, setShowLegacy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const owner = useRef(ownerId);
  owner.current = ownerId;
  const mountedRef = useRef(true);
  const epoch = useRef(0);
  const sequence = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      epoch.current++;
    };
  }, []);
  useEffect(() => {
    epoch.current++;
    setSelected([]);
    setConfirmed(false);
    setShowLegacy(false);
    setShowReport(false);
    setMessage('');
    setFailed(false);
    setBusy(false);
    setFilter('all');
  }, [ownerId]);
  const accountRejected = query.isError && String(query.error).includes('ACCOUNT_');
  const data = !accountRejected && query.data?.ownerId === ownerId ? query.data : undefined;
  const jobs = (data?.jobs ?? []).filter(job => filter === 'all' || (filter === 'uploads' && job.direction === 'upload') || (filter === 'downloads' && job.direction === 'download') || (filter === 'completed' && job.status === 'completed') || (filter === 'attention' && attention(job)));
  const selectedLegacy = (data?.legacy ?? []).filter(job => selected.includes(job.id));
  const report = redactedTransferReport(data?.jobs ?? []);
  const perform = async (operation: (isCurrent: () => boolean) => Promise<unknown>, success?: string) => {
    const expectedOwner = ownerId;
    const expectedEpoch = epoch.current;
    const token = ++sequence.current;
    const isCurrent = () => mountedRef.current && owner.current === expectedOwner && epoch.current === expectedEpoch;
    setBusy(true); setMessage(''); setFailed(false);
    try {
      await operation(isCurrent);
      if (!isCurrent()) return;
      await query.refetch();
      if (!isCurrent()) return;
      if (success) setMessage(success);
      setSelected([]); setConfirmed(false);
    } catch (error) {
      if (isCurrent()) { setFailed(true); setMessage(userFacingError(error, t)); }
    } finally { if (isCurrent() && token === sequence.current) setBusy(false); }
  };
  const retry = async (job: ActivityJob, action: 'resume' | 'retry', isCurrent: () => boolean) => {
    if (!isCurrent()) throw new Error('ACCOUNT_CHANGED');
    if (!job.persistencePending) {
      const mode = job.protectionMode;
      const vault = mode === 'vault' || mode === 'vault_and_passphrase'
        ? await invoke<VaultStatus>('cmd_get_vault_status') : undefined;
      if (!isCurrent()) throw new Error('ACCOUNT_CHANGED');
      if ((mode === 'vault' || (mode === 'vault_and_passphrase' && job.direction === 'upload')) && !vault?.is_unlocked) {
        window.dispatchEvent(new CustomEvent('telegram-drive-open-settings', { detail: { tab: 'encryption' } }));
        throw new Error('VAULT_LOCKED');
      }
      if (mode === 'passphrase' || (mode === 'vault_and_passphrase' && (job.direction === 'upload' || !vault?.is_unlocked))) {
        const secret = await promptSecret({ title: t('settings.encryption_mode_passphrase') });
        if (!isCurrent()) throw new Error('ACCOUNT_CHANGED');
        if (!secret) return;
        const token = await invoke<number>('cmd_stage_file_passphrase', { passphrase: secret });
        if (!isCurrent()) throw new Error('ACCOUNT_CHANGED');
        await supplyTransferPromptToken(job.id, token);
      }
    }
    if (!isCurrent()) throw new Error('ACCOUNT_CHANGED');
    await transferItemAction(action, job.id, ownerId);
  };
  if (!isDesktop) return <p className="text-sm leading-relaxed text-app-text-secondary">{t('activity.desktop_only')}</p>;

  return <section className="space-y-5">
    <header className="flex flex-wrap items-start gap-3"><Activity className="mt-1 h-6 w-6 text-app-accent-text" /><div className="min-w-0 flex-1"><h2 className="text-xl font-semibold">{t('activity.title')}</h2><p className="mt-2 text-sm text-app-text-secondary">{t('activity.description')}</p></div><Button variant="secondary" className={button} disabled={busy || query.isFetching} onClick={() => void query.refetch()} leadingIcon={<RefreshCw className={`h-4 w-4 ${query.isFetching ? 'animate-spin' : ''}`} />}>{t('activity.refresh')}</Button></header>
    {query.isLoading && <p role="status" className="text-sm text-app-text-secondary">{t('activity.loading')}</p>}
    {(message || query.isError) && <p role={failed || query.isError ? 'alert' : 'status'} className={`rounded-xl border p-3 text-sm ${failed || query.isError ? 'border-app-danger/30 bg-app-danger/10 text-app-danger' : 'border-app-border bg-app-surface text-app-text'}`}>{query.isError ? userFacingError(query.error, t) : message}</p>}
    <div className="flex flex-wrap gap-2">{['all', 'uploads', 'downloads', 'attention', 'completed'].map(value => <Button variant="secondary" key={value} className={`${button} ${filter === value ? 'border-app-accent bg-app-selected text-app-accent-text' : ''}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>{t(`activity.${value}`)}</Button>)}</div>
    {data && jobs.length === 0 && <p className="rounded-xl border border-app-border bg-app-surface p-6 text-center text-sm text-app-text-secondary">{t('activity.empty')}</p>}
    <div className="space-y-3">{jobs.map(job => <article key={job.id} className="space-y-3 rounded-2xl border border-app-border bg-app-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-all font-medium">{protectedActivityMetadata(job) || !job.filename ? t('settings.protected') : job.filename}</h3><p className="mt-1 text-xs text-app-text-secondary">{t(job.direction === 'upload' ? 'activity.uploads' : 'activity.downloads')}{!protectedActivityMetadata(job) && ` · ${formatBytes(job.totalBytes)}`} · {t(job.downloadOutcome === 'skipped' ? 'downloadCollision.skipped' : `activity.status_${job.status}`)}</p></div><span className="text-xs text-app-text-secondary">{t('activity.progress', { progress: job.progress })}</span></div>
      {job.errorCategory && <p className="text-sm text-app-warning">{t(`activity.category_${job.errorCategory}`)}</p>}
      {job.persistencePending && <p className="text-sm leading-relaxed text-app-text-secondary">{t('activity.waiting_save')}</p>}
      {!protectedActivityMetadata(job) && job.error && <details className="text-xs text-app-text-secondary"><summary className="cursor-pointer">{t('activity.details')}</summary><p className="mt-2 break-all leading-relaxed">{job.error}</p></details>}
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-app-text-secondary">{job.retryAt ? t('activity.retry_at', { time: new Date(job.retryAt).toLocaleString() }) : t('activity.updated_at', { time: new Date(job.updatedAt).toLocaleString() })}</p><div className="flex gap-2">
        {job.persistencePending ? <Button variant="secondary" disabled={busy} className={button} onClick={() => void perform(isCurrent => retry(job, 'retry', isCurrent))} leadingIcon={<RotateCcw className="h-4 w-4" />}>{t('activity.retry_save')}</Button> : job.status === 'paused' ? <Button variant="secondary" disabled={busy} className={button} onClick={() => void perform(isCurrent => retry(job, 'resume', isCurrent))} leadingIcon={<Play className="h-4 w-4" />}>{t('activity.resume')}</Button> : ['failed', 'cancelled', 'waiting_for_unlock', 'waiting_for_network', 'cooldown'].includes(job.status) ? <Button variant="secondary" disabled={busy} className={button} onClick={() => void perform(isCurrent => retry(job, 'retry', isCurrent))} leadingIcon={<RotateCcw className="h-4 w-4" />}>{t('activity.retry')}</Button> : job.status !== 'completed' && <Button variant="secondary" disabled={busy} className={button} onClick={() => void perform(() => transferItemAction('pause', job.id, ownerId))} leadingIcon={<Pause className="h-4 w-4" />}>{t('activity.pause')}</Button>}
      </div></div>
    </article>)}</div>
    {data && data.jobs.length >= 500 && <p className="text-xs text-app-text-secondary">{t('activity.recent_limit')}</p>}
    {Boolean(data?.legacy.length) && <section className="space-y-3 rounded-2xl border border-app-warning/30 bg-app-surface p-4"><h3 className="font-semibold">{t('activity.legacy_title')}</h3><p className="text-sm leading-relaxed text-app-text-secondary">{t('activity.legacy_description')}</p><Button variant="secondary" className={button} onClick={() => setShowLegacy(value => !value)}>{t('activity.legacy_show', { count: data?.legacy.length })}</Button>{showLegacy && <>
      <p className="text-sm text-app-text-secondary">{t('activity.legacy_download')}</p>
      <div className="max-h-72 space-y-2 overflow-auto">{data?.legacy.map(job => <label key={job.id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" className="accent-app-accent" disabled={busy} aria-label={t('activity.legacy_select', { filename: job.filename || t('settings.protected') })} checked={selected.includes(job.id)} onChange={event => setSelected(current => event.target.checked ? [...current, job.id] : current.filter(id => id !== job.id))} /><span className="min-w-0 break-all">{job.filename || t('settings.protected')}<span className="ms-2 text-xs text-app-text-secondary">{t(job.direction === 'upload' ? 'activity.uploads' : 'activity.downloads')}</span></span></label>)}</div>
      <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} className="mt-1 accent-app-accent" />{t('activity.legacy_confirm')}</label><div className="flex flex-wrap gap-3"><Button variant="secondary" className={button} disabled={busy || !confirmed || selectedLegacy.length === 0 || selectedLegacy.some(job => !job.canAdopt)} onClick={() => void perform(() => adoptLegacyTransfers(ownerId, selected, confirmed), t('activity.legacy_saved'))}>{t('activity.legacy_adopt')}</Button><Button variant="secondary" className={button} disabled={busy || selectedLegacy.length === 0} onClick={() => void perform(() => discardLegacyTransfers(ownerId, selected), t('activity.legacy_removed'))}>{t('activity.legacy_discard')}</Button></div><p className="text-xs text-app-text-secondary">{t('activity.legacy_files_preserved')}</p>
    </>}</section>}
    {data && <section className="space-y-3"><Button variant="secondary" className={button} onClick={() => setShowReport(value => !value)}>{t('activity.diagnostics')}</Button>{showReport && <><p className="max-w-3xl text-sm leading-relaxed text-app-text-secondary">{t('activity.diagnostics_description')}</p><textarea readOnly rows={8} value={report} aria-label={t('activity.report_label')} className="w-full rounded-xl border border-app-border bg-app-surface p-3 font-mono text-xs text-app-text" /><Button variant="secondary" disabled={busy} className={button} onClick={() => void perform(() => writeText(report), t('activity.report_copied'))} leadingIcon={<Copy className="h-4 w-4" />}>{t('activity.copy_report')}</Button></>}</section>}
  </section>;
}
