import { type FormEvent, useId, useRef, useState } from 'react';
import { Globe, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TelegramFolder } from '../../../types';
import { toast } from 'sonner';
import {
    Button,
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    IconButton,
    Input,
    Select,
} from '../../ui';

interface RemoteUploadModalProps {
    isOpen: boolean;
    onClose: () => void;
    folders: TelegramFolder[];
    onUpload: (url: string, folderId: number | null) => void;
}

export function RemoteUploadModal({ isOpen, onClose, folders, onUpload }: RemoteUploadModalProps) {
    const [url, setUrl] = useState('');
    const [folderId, setFolderId] = useState<number | null>(null);
    const { t } = useTranslation();
    const urlInputRef = useRef<HTMLInputElement>(null);
    const urlInputId = useId();
    const folderSelectId = useId();

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        const trimmed = url.trim();
        if (!trimmed) {
            toast.error(t('files.please_enter_url'));
            return;
        }
        if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
            toast.error(t('files.url_must_start'));
            return;
        }
        onUpload(trimmed, folderId);
        setUrl('');
        setFolderId(null);
        onClose();
    };

    return (
        <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent zIndexClassName="z-[200]" initialFocus={urlInputRef} className="max-w-md">
                <form onSubmit={handleSubmit}>
                    <div className="flex items-center justify-between gap-3">
                        <DialogHeader className="min-w-0 flex-1">
                            <DialogTitle id="remote-upload-title" className="flex items-center gap-2">
                                <Globe className="h-5 w-5 shrink-0 text-app-accent-text" aria-hidden="true" />
                                <span>{t('files.remote_upload_url')}</span>
                            </DialogTitle>
                        </DialogHeader>
                        <IconButton label={t('common.close')} onClick={onClose}>
                            <X className="h-4 w-4" aria-hidden="true" />
                        </IconButton>
                    </div>

                    <div className="mt-4 space-y-4">
                        <div className="space-y-1.5">
                            <label htmlFor={urlInputId} className="block text-xs font-medium text-app-text-secondary">
                                {t('files.remote_file_url')}
                            </label>
                            <Input
                                ref={urlInputRef}
                                id={urlInputId}
                                type="text"
                                placeholder="https://example.com/file.zip"
                                value={url}
                                onChange={(e) => setUrl(e.target.value)}
                                autoFocus
                                className="h-9 px-3 text-sm"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor={folderSelectId} className="block text-xs font-medium text-app-text-secondary">
                                {t('files.destination_folder')}
                            </label>
                            <Select
                                id={folderSelectId}
                                value={folderId === null ? '' : String(folderId)}
                                onChange={(e) => setFolderId(e.target.value === '' ? null : Number(e.target.value))}
                                className="h-9 w-full text-sm"
                            >
                                <option value="">{t('common.saved_messages')}</option>
                                {folders.map((folder) => (
                                    <option key={folder.id} value={folder.id}>
                                        {folder.name}
                                    </option>
                                ))}
                            </Select>
                        </div>
                    </div>

                    <DialogFooter className="mt-5">
                        <Button variant="secondary" onClick={onClose}>
                            {t('common.cancel')}
                        </Button>
                        <Button type="submit" variant="primary">
                            {t('files.start_upload')}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
