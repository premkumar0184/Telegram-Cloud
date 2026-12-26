import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Pencil, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
    Button,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    IconButton,
    Input,
} from '../../ui';

interface RenameFolderModalProps {
    folderId: number;
    currentName: string;
    onRename: (folderId: number, oldName: string, newName: string) => Promise<void>;
    onClose: () => void;
}

export function RenameFolderModal({ folderId, currentName, onRename, onClose }: RenameFolderModalProps) {
    const [name, setName] = useState(currentName);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const titleId = useId();
    const { t } = useTranslation();

    useEffect(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
    }, []);

    const handleSubmit = async () => {
        if (isSubmitting) return;
        const trimmed = name.trim();
        if (!trimmed || trimmed === currentName) {
            onClose();
            return;
        }
        setIsSubmitting(true);
        try {
            await onRename(folderId, currentName, trimmed);
            onClose();
        } catch {
            // error handled by parent
            setIsSubmitting(false);
        }
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            void handleSubmit();
        }
    };

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !isSubmitting) onClose(); }}>
            <DialogContent zIndexClassName="z-[250]" initialFocus={inputRef} className="max-w-sm">
                <div className="flex items-start justify-between gap-3">
                    <DialogHeader className="min-w-0 flex-1">
                        <DialogTitle id={titleId} className="flex items-center gap-2">
                            <Pencil className="h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
                            <span>{t('files.rename_folder')}</span>
                        </DialogTitle>
                        <DialogDescription>{t('files.enter_new_name', { name: currentName })}</DialogDescription>
                    </DialogHeader>
                    <IconButton label={t('common.close')} onClick={onClose} disabled={isSubmitting}>
                        <X className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                </div>

                <div className="mt-4">
                    <Input
                        ref={inputRef}
                        data-modal-autofocus
                        type="text"
                        aria-label={t('files.folder_name')}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        onKeyDown={handleKeyDown}
                        maxLength={100}
                        placeholder={t('files.folder_name')}
                        disabled={isSubmitting}
                        className="h-9 px-3 text-sm"
                    />
                </div>

                <DialogFooter className="mt-5">
                    <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
                        {t('common.cancel')}
                    </Button>
                    <Button
                        variant="primary"
                        onClick={() => void handleSubmit()}
                        disabled={isSubmitting || !name.trim() || name.trim() === currentName}
                    >
                        {isSubmitting ? t('files.renaming') : t('files.rename')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
