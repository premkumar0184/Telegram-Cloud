import { motion } from 'framer-motion';
import { useMotionPolicy } from '../../context/MotionContext';
import { Download, X, RefreshCw } from 'lucide-react';
import type { UpdateInstallPhase } from '../../services/updateReliability';
import { useTranslation } from 'react-i18next';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';

interface UpdateBannerProps {
    available: boolean;
    version: string | null;
    downloading: boolean;
    progress: number;
    phase: UpdateInstallPhase | null;
    managedByPackageManager: boolean;
    onUpdate: () => void;
    onDismiss: () => void;
}

export function UpdateBanner({
    available,
    version,
    downloading,
    progress,
    phase,
    managedByPackageManager,
    onUpdate,
    onDismiss
}: UpdateBannerProps) {
    const { t } = useTranslation();
    const { reducedMotion, transition } = useMotionPolicy();
    return (
        <>
            {available && (
                <motion.div
                    data-ui-motion
                    initial={reducedMotion ? false : { opacity: 0, y: -50 }}
                    transition={transition(160)}
                    animate={{ opacity: 1, y: 0 }}
                    className="fixed inset-x-0 top-0 z-50 border-b border-app-border bg-app-surface-raised px-4 py-2.5 text-app-text shadow-[var(--shadow-raised)]"
                >
                    <div className="mx-auto flex max-w-screen-lg items-center justify-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-app-accent text-app-accent-contrast" aria-hidden="true">
                            <Download className="h-3.5 w-3.5" />
                        </span>

                        <span className="text-ui font-medium text-app-text">
                            {downloading ? (
                                <>{phase === 'verifying' ? t('runtime.update_verifying') : phase === 'installing' ? t('runtime.update_installing') : t('runtime.update_downloading', {percent: progress})}</>
                            ) : (
                                <>{t('runtime.update_available', {version})}</>
                            )}
                        </span>

                        {downloading ? (
                            <div className="flex items-center gap-2.5">
                                <RefreshCw className="h-4 w-4 animate-spin text-app-accent-text" aria-hidden="true" />
                                <div
                                    className="h-1.5 w-32 overflow-hidden rounded-full bg-app-border"
                                    role="progressbar"
                                    aria-label={t('runtime.update_downloading', { percent: progress })}
                                    aria-valuenow={Math.min(100, Math.max(0, progress))}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                >
                                    <motion.div
                                        className="h-full rounded-full bg-app-accent"
                                        data-ui-motion
                                        initial={reducedMotion ? false : { width: 0 }}
                                        transition={transition(120)}
                                        animate={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                                    />
                                </div>
                            </div>
                        ) : (
                            <Button
                                variant="primary"
                                size="sm"
                                onClick={onUpdate}
                                leadingIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                {managedByPackageManager ? t('files.open') : t('settings.update_restart')}
                            </Button>
                        )}

                        {!downloading && (
                            <IconButton
                                label={t('common.close')}
                                size="sm"
                                onClick={onDismiss}
                            >
                                <X className="h-4 w-4" aria-hidden="true" />
                            </IconButton>
                        )}
                    </div>
                </motion.div>
            )}
        </>
    );
}
