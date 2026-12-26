import { useId } from 'react';
import { Check, Copy, Link, Loader2, Share2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
    Button,
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    IconButton,
    Input,
} from '../../ui';
import type { TelegramFile } from '../../../types';
import type { ShareLink } from '../../../services/shareLinks';

interface BulkShareDialogProps {
    links: ShareLink[];
    loading: boolean;
    copiedLinks: Set<string>;
    onCopy: (link: string) => void;
    onNativeShare: (file: TelegramFile, link: string) => void;
    onClose: () => void;
}

export function BulkShareDialog({
    links,
    loading,
    copiedLinks,
    onCopy,
    onNativeShare,
    onClose,
}: BulkShareDialogProps) {
    const { t } = useTranslation();
    const titleId = useId();
    const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent zIndexClassName="z-[200]" className="flex max-h-[70vh] flex-col overflow-hidden !p-0">
                <div className="flex items-center justify-between gap-3 border-b border-app-border-subtle px-5 py-4">
                    <DialogHeader className="min-w-0 flex-1">
                        <DialogTitle id={titleId} className="flex items-center gap-2">
                            <Link className="h-5 w-5 shrink-0 text-app-accent-text" aria-hidden="true" />
                            <span className="truncate">
                                {loading
                                    ? t('navigation_copy.generating_links')
                                    : t('common.action_count', { action: t('files.share_link'), count: links.length })}
                            </span>
                        </DialogTitle>
                    </DialogHeader>
                    <IconButton label={t('common.close')} onClick={onClose}>
                        <X className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                </div>

                {loading ? (
                    <div className="flex flex-col items-center justify-center space-y-3 py-16" role="status" aria-live="polite">
                        <Loader2 className="h-8 w-8 animate-spin text-app-accent-text" aria-hidden="true" />
                        <p className="text-sm text-app-text-secondary">{t('navigation_copy.generating_links')}</p>
                    </div>
                ) : (
                    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
                        {links.map(({ file, link }) => {
                            const isCopied = copiedLinks.has(link);
                            return (
                                <div
                                    key={`${file.folder_id ?? 'home'}-${file.id}`}
                                    className="space-y-2 rounded-control border border-app-border-subtle bg-app-surface-sunken/35 p-3"
                                >
                                    <p className="truncate text-xs font-semibold text-app-text">{file.name}</p>
                                    <div className="flex gap-2">
                                        <Input
                                            type="text"
                                            readOnly
                                            value={link}
                                            aria-label={t('common.action_name', { action: t('files.share_link'), name: file.name })}
                                            className="flex-1 select-all truncate text-xs"
                                        />
                                        <IconButton
                                            label={isCopied ? t('operations.link_copied') : t('settings.copy_share_link')}
                                            onClick={() => onCopy(link)}
                                            className={isCopied ? '!bg-app-success !text-app-accent-contrast' : undefined}
                                        >
                                            {isCopied
                                                ? <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                                : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                                        </IconButton>
                                        {canNativeShare && (
                                            <IconButton
                                                label={t('common.action_name', { action: t('files.share'), name: file.name })}
                                                onClick={() => onNativeShare(file, link)}
                                                className="bg-app-selected !text-app-accent-text"
                                            >
                                                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                                            </IconButton>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                <DialogFooter className="border-t border-app-border-subtle bg-app-surface-sunken/20 px-5 py-3.5">
                    <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">
                        {t('settings.done')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
