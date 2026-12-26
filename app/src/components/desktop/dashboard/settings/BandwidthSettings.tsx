import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { useSettings } from '../../../../context/SettingsContext';
import { formatBytes } from '../../../../utils';
import type { BandwidthWindow } from '../../../../types/settings';
import { SettingsToggle } from './SettingsControls';
import { Button, Input } from '../../../ui';

const time = (minute: number) => {
  const safe = Number.isFinite(minute) && minute >= 0 ? Math.floor(minute) : 0;
  return `${String(Math.floor((safe % 1440) / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
};
const minutes = (value: string): number | null => {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return hour * 60 + minute;
};

export function BandwidthSettings() {
  const { t, i18n } = useTranslation();
  const { settings, updateSetting, isLoaded } = useSettings();
  const [quota, setQuota] = useState('');
  const [savedQuota, setSavedQuota] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const quotaInputId = useId();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;
    void invoke<{ limit_bytes: number }>('cmd_get_bandwidth').then(stats => {
      if (cancelled) return;
      const value = String(stats.limit_bytes / 1024 ** 3);
      setQuota(value); setSavedQuota(value); setFailed(false);
    }, () => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [isLoaded]);
  const save = async () => {
    const bytes = Math.round(Number(quota) * 1024 ** 3);
    if (!Number.isSafeInteger(bytes) || bytes <= 0) { setFailed(true); return; }
    setSaving(true);
    try {
      const stats = await invoke<{ limit_bytes: number }>('cmd_set_weekly_quota', { limitBytes: bytes });
      if (!mountedRef.current) return;
      const value = String(stats.limit_bytes / 1024 ** 3);
      setQuota(value); setSavedQuota(value); setFailed(false);
    } catch {
      if (mountedRef.current) setFailed(true);
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };
  const windows = settings.bandwidthWindows;
  const edit = (index: number, patch: Partial<BandwidthWindow>) => updateSetting('bandwidthWindows', windows.map((window, i) => i === index ? { ...window, ...patch } : window));
  const rate = (label: string, value: number, change: (value: number) => void) => <label className="block text-xs text-app-text-secondary space-y-1">
    <span className="flex justify-between"><span>{label}</span><span>{value === 0 ? t('settings.unlimited') : `${formatBytes(value * 1024)}/s`}</span></span>
    <input type="range" min={0} max={5120} step={128} value={value} onChange={event => change(Number(event.target.value))} className="w-full h-1.5 rounded-full appearance-none bg-app-border accent-app-accent cursor-pointer" />
  </label>;
  return <section className="rounded-lg border border-app-border-subtle bg-app-hover/50 p-3 space-y-3" aria-label={t('settings.bandwidth_throttle')}>
    <div className="flex items-center justify-between gap-2 text-sm text-app-text">
      <label htmlFor={quotaInputId}>{t('settings.weekly_quota')}</label>
      <div className="flex items-center gap-2">
        <Input id={quotaInputId} type="number" min="0" step="any" value={quota} disabled={saving} onChange={event => setQuota(event.target.value)} className="!w-24" />
        <Button variant="secondary" size="sm" onClick={() => void save()} disabled={saving || quota === '' || quota === savedQuota}>{t('common.save')}</Button>
      </div>
    </div>
    {failed && <p role="alert" className="text-xs text-app-danger">{t('common.operation_failed')}</p>}
    {rate(t('settings.download_limit'), settings.bandwidthLimitDownKBs, value => updateSetting('bandwidthLimitDownKBs', value))}
    <div className="flex items-center justify-between gap-2 text-sm text-app-text">
      <span>{t('settings.bandwidth_schedule')}</span>
      <SettingsToggle label={t('settings.bandwidth_schedule')} checked={settings.bandwidth_schedule} onChange={() => updateSetting('bandwidth_schedule', !settings.bandwidth_schedule)} />
    </div>
    {settings.bandwidth_schedule && <>
      {rate(t('settings.upload_limit'), settings.bandwidthLimitUpKBs, value => updateSetting('bandwidthLimitUpKBs', value))}
      {windows.map((window, index) => <fieldset key={index} className="rounded-control border border-app-border bg-app-surface p-2.5 space-y-2 text-xs text-app-text-secondary">
        <legend>{t('settings.bandwidth_schedule')} {index + 1}</legend>
        <div role="group" aria-label={t('settings.window_days')} className="flex flex-wrap gap-2">
          {Array.from({ length: 7 }, (_, day) => <label key={day} className="inline-flex gap-1 items-center">
            <input type="checkbox" disabled={window.days.length === 1 && window.days.includes(day)} checked={window.days.includes(day)} onChange={() => edit(index, { days: window.days.includes(day) ? window.days.filter(value => value !== day) : [...window.days, day] })} className="accent-app-accent" />
            {new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 10, 2 + day)))}
          </label>)}
        </div>
        <div className="flex flex-wrap gap-3">
          <label>{t('settings.window_start')} <input type="time" value={time(window.start_minute)} onChange={event => { const parsed = minutes(event.target.value); if (parsed !== null) edit(index, { start_minute: parsed }); }} className="quiet-control rounded-control border border-app-border bg-app-surface-sunken/45 px-2 py-1 text-app-text" /></label>
          <label>{t('settings.window_end')} <input type="time" value={time(window.end_minute)} onChange={event => { const parsed = minutes(event.target.value); if (parsed !== null) edit(index, { end_minute: parsed || 1440 }); }} className="quiet-control rounded-control border border-app-border bg-app-surface-sunken/45 px-2 py-1 text-app-text" /></label>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={window.pause} onChange={event => edit(index, { pause: event.target.checked })} className="accent-app-accent" />{t('settings.window_pause')}</label>
        {!window.pause && <>
          {rate(t('settings.upload_limit'), window.up_kbs, up_kbs => edit(index, { up_kbs }))}
          {rate(t('settings.download_limit'), window.down_kbs, down_kbs => edit(index, { down_kbs }))}
        </>}
        <Button variant="secondary" size="xs" onClick={() => updateSetting('bandwidthWindows', windows.filter((_, i) => i !== index))}>{t('settings.window_remove')}</Button>
      </fieldset>)}
      <Button variant="secondary" size="xs" disabled={windows.length >= 32} onClick={() => updateSetting('bandwidthWindows', [...windows, { days: [0, 1, 2, 3, 4], start_minute: 480, end_minute: 1080, up_kbs: 0, down_kbs: 0, pause: false }])}>{t('settings.window_add')}</Button>
    </>}
  </section>;
}
