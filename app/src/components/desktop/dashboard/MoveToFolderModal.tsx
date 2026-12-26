import { Folder, HardDrive, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TelegramFolder } from '../../../types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, IconButton } from '../../ui';

interface MoveToFolderModalProps {
    folders: TelegramFolder[];
    onClose: () => void;
    onSelect: (id: number | null) => void;
    activeFolderId: number | null;
    fileName?: string;
}

export function MoveToFolderModal({ folders, onClose, onSelect, activeFolderId, fileName }: MoveToFolderModalProps) {
    const { t } = useTranslation();

    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent zIndexClassName="z-[250]" className="flex max-h-[80vh] max-w-xs flex-col overflow-hidden !p-0">
                <div className="flex items-center justify-between gap-2 border-b border-app-border-subtle px-4 py-3.5">
                    <DialogHeader className="min-w-0 flex-1">
                        <DialogTitle id="move-to-folder-title" className="truncate">
                            {fileName ? t('files.move_file_to_folder', { name: fileName }) : t('files.move_to_folder')}
                        </DialogTitle>
                    </DialogHeader>
                    <IconButton label={t('common.close')} onClick={onClose}>
                        <X className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                </div>
                <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
                    {activeFolderId !== null && (
                        <button
                            type="button"
                            onClick={() => onSelect(null)}
                            className="quiet-control flex w-full items-center gap-3 px-3 py-2.5 text-start text-sm text-app-text"
                        >
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-app-selected text-app-accent-text">
                                <HardDrive className="h-4 w-4" aria-hidden="true" />
                            </div>
                            <span className="truncate font-medium">{t('common.saved_messages')}</span>
                        </button>
                    )}

                    {folders.map((folder) => {
                        if (folder.id === activeFolderId) return null;
                        return (
                            <button
                                key={folder.id}
                                type="button"
                                onClick={() => onSelect(folder.id)}
                                className="quiet-control flex w-full items-center gap-3 px-3 py-2.5 text-start text-sm text-app-text"
                            >
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-app-surface-sunken text-app-text-secondary">
                                    <Folder className="h-4 w-4" aria-hidden="true" />
                                </div>
                                <span className="truncate font-medium">{folder.name}</span>
                            </button>
                        );
                    })}

                    {folders.length === 0 && activeFolderId === null && (
                        <div className="p-4 text-center text-xs text-app-text-secondary">{t('files.no_other_folders')}</div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
