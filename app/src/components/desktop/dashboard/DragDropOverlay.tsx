import { UploadCloud } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function DragDropOverlay({ currentFolderName, fileCount }: { currentFolderName: string; fileCount: number }) {
    const { t } = useTranslation();

    return (
        <div
            data-ui-motion
            className="fixed inset-0 z-50 flex items-center justify-center bg-app-overlay backdrop-blur-sm pointer-events-none"
        >
            <div
                data-ui-motion
                className="ui-enter-pop flex flex-col items-center gap-4 rounded-overlay border border-app-accent/45 bg-app-surface-raised p-8 text-app-text shadow-[var(--shadow-floating)]"
            >
                <div className="rounded-full bg-app-accent-soft p-4">
                    <UploadCloud className="h-12 w-12 text-app-accent-text animate-bounce motion-reduce:animate-none" aria-hidden="true" />
                </div>
                <div className="text-center">
                    <h3 className="text-xl font-bold text-app-text">
                        {t('files.drop_to_upload', { folder: currentFolderName })}
                    </h3>
                    <p className="mt-1 text-sm text-app-text-secondary">
                        {t('files.drop_hint', { count: fileCount })}
                    </p>
                </div>
            </div>
        </div>
    );
}
