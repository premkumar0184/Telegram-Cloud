import { BandwidthStats } from '../../../types';
import { formatBytes } from '../../../utils';

interface BandwidthWidgetProps {
    bandwidth: BandwidthStats | null;
}

export function BandwidthWidget({ bandwidth }: BandwidthWidgetProps) {
    if (!bandwidth) return null;

    const totalBytes = bandwidth.up_bytes + bandwidth.down_bytes;
    const limit = bandwidth.limit_bytes || 250 * 1024 * 1024 * 1024;
    const percent = Math.max(0, Math.min((totalBytes / limit) * 100, 100));

    return (
        <div className="mt-1.5 space-y-1.5 text-metadata text-app-text-secondary">
            <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">Used this week:</span>
            </div>
            <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-app-border"
                role="progressbar"
                aria-label="Used this week"
                aria-valuenow={Math.round(percent)}
                aria-valuemin={0}
                aria-valuemax={100}
            >
                <div
                    className="h-full rounded-full bg-app-accent transition-[width] duration-[var(--motion-slow)] ease-[var(--ease-standard)]"
                    style={{ width: `${percent}%` }}
                />
            </div>
            <div className="flex items-center justify-between gap-2 text-badge tabular-nums text-app-text-tertiary">
                <span className="truncate">{formatBytes(totalBytes)}</span>
                <span className="shrink-0">{formatBytes(limit)}</span>
            </div>
        </div>
    );
}
