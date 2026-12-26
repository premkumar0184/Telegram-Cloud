import { useTranslation } from 'react-i18next';
import { Command, X } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    IconButton,
} from '../../ui';

const shortcuts = [
    { keys: '⌘/Ctrl F', labelKey: 'shortcut_labels.search' },
    { keys: '⌘/Ctrl A', labelKey: 'shortcut_labels.select_all' },
    { keys: 'Enter', labelKey: 'shortcut_labels.open' },
    { keys: 'F2', labelKey: 'shortcut_labels.rename' },
    { keys: '⌘/Ctrl D', labelKey: 'shortcut_labels.download' },
    { keys: '⌘/Ctrl ⇧ S', labelKey: 'shortcut_labels.share' },
    { keys: 'Delete / Backspace', labelKey: 'shortcut_labels.delete' },
    { keys: 'Esc', labelKey: 'shortcut_labels.close' },
    { keys: '?', labelKey: 'shortcut_labels.show' },
];

export function KeyboardShortcutsDialog({ onClose }: { onClose: () => void }) {
    const { t } = useTranslation();
    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent
                zIndexClassName="z-[220]"
                className="flex max-h-[85vh] max-w-[520px] flex-col overflow-hidden !p-0"
            >
                <div className="flex items-center justify-between gap-3 border-b border-app-border-subtle px-5 py-4">
                    <DialogHeader className="min-w-0 flex-1">
                        <DialogTitle id="shortcut-title" className="flex items-center gap-2">
                            <Command className="h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
                            <span>{t('ui_copy.keyboard_shortcuts')}</span>
                        </DialogTitle>
                    </DialogHeader>
                    <IconButton label={t('ui_copy.close_shortcuts')} onClick={onClose}>
                        <X className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                </div>
                <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-5">
                    <div className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1">
                        {shortcuts.map(({ keys, labelKey }) => (
                            <div key={keys} className="contents">
                                <kbd className="my-1 justify-self-end rounded border border-app-border bg-app-surface-sunken px-2 py-1 font-mono text-xs text-app-text">{keys}</kbd>
                                <span className="my-1 self-center text-sm text-app-text-secondary">{t(labelKey)}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
