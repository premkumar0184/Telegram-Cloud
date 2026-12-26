import { Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../ui/Dialog';

interface ExternalDropFallbackDialogProps {
    onClose: () => void;
    onUploadClick?: () => void;
}

export default function ExternalDropFallbackDialog({ onClose, onUploadClick }: ExternalDropFallbackDialogProps) {
    const { t } = useTranslation();

    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent zIndexClassName="z-[200]" className="max-w-md p-8">
                <div className="flex flex-col items-center gap-4 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-app-accent-soft text-app-accent-text">
                        <Upload className="h-8 w-8" aria-hidden="true" />
                    </div>
                    <div>
                        <DialogTitle id="drop-fallback-title" className="mb-2 text-lg font-semibold text-app-text">
                            {t('files.drop_not_available')}
                        </DialogTitle>
                        <DialogDescription className="text-sm text-app-text-secondary">
                            {t('files.drop_browser_help')}
                        </DialogDescription>
                    </div>
                    <div className="flex gap-3">
                        <Button
                            variant="secondary"
                            size="lg"
                            onClick={onClose}
                        >
                            {t('common.cancel')}
                        </Button>
                        <Button
                            variant="primary"
                            size="lg"
                            onClick={() => {
                                onClose();
                                onUploadClick?.();
                            }}
                        >
                            {t('files.open_upload_dialog')}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
