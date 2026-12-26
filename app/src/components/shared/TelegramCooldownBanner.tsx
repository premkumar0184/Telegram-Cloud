import { useEffect, useMemo, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { isTauri } from '@tauri-apps/api/core';
import { Clock3 } from 'lucide-react';

interface CooldownPayload {
    operation: string;
    retryAt: number;
    seconds: number;
    active: boolean;
}

export function TelegramCooldownBanner() {
    const [cooldown, setCooldown] = useState<CooldownPayload | null>(null);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (!isTauri()) return;
        let dispose: (() => void) | undefined;
        let cancelled = false;
        void listen<CooldownPayload>('telegram-cooldown', ({ payload }) => {
            if (cancelled) return;
            setCooldown(payload.active ? payload : null);
            setNow(Date.now());
        }).then((fn) => {
            if (cancelled) fn();
            else dispose = fn;
        }).catch(() => {
            // The banner is optional; a listener failure must never affect app startup.
        });
        return () => {
            cancelled = true;
            dispose?.();
        };
    }, []);

    useEffect(() => {
        if (!cooldown) return;
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [cooldown]);

    const remaining = useMemo(() => cooldown ? Math.max(0, Math.ceil((cooldown.retryAt - now) / 1000)) : 0, [cooldown, now]);
    useEffect(() => {
        if (cooldown && remaining === 0) setCooldown(null);
    }, [cooldown, remaining]);
    if (!cooldown) return null;

    return (
        <div className="fixed left-1/2 top-3 z-[240] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-full border border-app-warning/35 bg-app-surface-raised px-3.5 py-2 text-ui text-app-text shadow-[var(--shadow-floating)]" role="status" aria-live="polite">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-app-warning-soft text-app-warning" aria-hidden="true">
                <Clock3 className="h-3.5 w-3.5" />
            </span>
            <span className="min-w-0">Telegram is cooling down. {cooldown.operation} resumes automatically in <strong className="tabular-nums text-app-text">{remaining}s</strong>.</span>
        </div>
    );
}
