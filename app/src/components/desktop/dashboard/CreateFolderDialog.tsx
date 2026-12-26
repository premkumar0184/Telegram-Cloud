import { useTranslation } from 'react-i18next';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { FolderPlus, Info, X } from 'lucide-react';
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
import i18n from '../../../i18n';

interface CreateFolderDialogProps {
    onClose: () => void;
    onCreate: (name: string) => Promise<void>;
}

export function CreateFolderDialog({ onClose, onCreate }: CreateFolderDialogProps) {
    useTranslation();
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const mountedRef = useRef(true);
    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        const cleanName = name.trim();
        if (!cleanName || saving) return;
        setSaving(true);
        try {
            await onCreate(cleanName);
            onClose();
        } catch {
            // The caller reports the backend error and the dialog stays open for correction/retry.
        } finally {
            if (mountedRef.current) setSaving(false);
        }
    };

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
            <DialogContent zIndexClassName="z-[210]" initialFocus={inputRef} className="max-w-md">
                <form onSubmit={submit}>
                    <div className="flex items-center justify-between gap-3">
                        <DialogHeader className="min-w-0 flex-1">
                            <DialogTitle id="create-folder-title" className="flex items-center gap-2">
                                <FolderPlus className="h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
                                <span>{i18n.t('common.create_folder')}</span>
                            </DialogTitle>
                        </DialogHeader>
                        <IconButton label={i18n.t('common.close')} disabled={saving} onClick={onClose}>
                            <X className="h-4 w-4" aria-hidden="true" />
                        </IconButton>
                    </div>

                    <div className="mt-4 space-y-4">
                        <label className="block text-sm font-medium text-app-text">
                            {i18n.t('files.folder_name')}
                            <Input
                                ref={inputRef}
                                autoFocus
                                data-modal-autofocus
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                maxLength={120}
                                placeholder="e.g. Project files"
                                className="mt-2 h-10 px-3 text-sm"
                            />
                        </label>
                        <div className="flex gap-3 rounded-control border border-app-border-subtle bg-app-surface-sunken/35 p-3 text-xs leading-5 text-app-text-secondary">
                            <Info className="mt-0.5 h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
                            <span>This creates a private Telegram channel that Telegram Drive presents as a folder. Its files remain in your Telegram account.</span>
                        </div>
                    </div>

                    <DialogFooter className="mt-5">
                        <Button variant="ghost" disabled={saving} onClick={onClose}>
                            {i18n.t('common.cancel')}
                        </Button>
                        <Button type="submit" variant="primary" disabled={!name.trim() || saving}>
                            {saving ? i18n.t('ui_copy.creating') : i18n.t('ui_copy.create_private_folder')}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
