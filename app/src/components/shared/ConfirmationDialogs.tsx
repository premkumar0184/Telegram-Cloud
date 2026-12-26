import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    Button,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    Input,
} from '../ui';
import type { ConfirmOptions, SecretPromptOptions } from '../../context/ConfirmContext';
import type { DownloadCollisionPolicy } from '../../types/transfers';

interface Props {
    isOpen: boolean;
    collisionOpen: boolean;
    options: ConfirmOptions;
    onConfirm: () => void;
    onCancel: () => void;
    onCollision: (policy: DownloadCollisionPolicy | null) => void;
    secretOptions: SecretPromptOptions | null;
    onSecret: (value: string | null) => void;
}

/** Masked passphrase entry. Passphrase state is cleared as soon as the dialog closes. */
function SecretPromptDialog({ options, onSecret }: { options: SecretPromptOptions | null; onSecret: (value: string | null) => void }) {
    const { t } = useTranslation();
    const secretInputRef = useRef<HTMLInputElement>(null);
    const lastOptionsRef = useRef<SecretPromptOptions>({ title: '' });
    if (options) lastOptionsRef.current = options;
    const activeOptions = options ?? lastOptionsRef.current;
    const [secret, setSecret] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [problem, setProblem] = useState<string | null>(null);

    useEffect(() => {
        setSecret('');
        setConfirmation('');
        setProblem(null);
    }, [options]);

    // Drop the typed value if the provider ever unmounts while open.
    useEffect(() => () => { setSecret(''); setConfirmation(''); }, []);

    const minBytes = activeOptions.minBytes ?? 1;
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!options) return;
        if (new TextEncoder().encode(secret).length < minBytes) {
            setProblem(t('settings.min_passphrase_length'));
            return;
        }
        if (options.confirmEntry && confirmation !== secret) {
            setProblem(t('settings.passphrases_no_match'));
            return;
        }
        onSecret(secret);
    };

    return (
        <Dialog open={Boolean(options)} onOpenChange={(open) => { if (!open && options) onSecret(null); }}>
            <DialogContent zIndexClassName="z-[280]" initialFocus={secretInputRef} className="max-w-sm">
                <form onSubmit={submit}>
                    <DialogHeader>
                        <DialogTitle id="secret-prompt-title">{activeOptions.title}</DialogTitle>
                        {activeOptions.message && (
                            <DialogDescription id="secret-prompt-message" className="whitespace-pre-line">
                                {activeOptions.message}
                            </DialogDescription>
                        )}
                    </DialogHeader>
                    <Input
                        ref={secretInputRef}
                        type="password"
                        data-modal-autofocus
                        autoComplete="off"
                        spellCheck={false}
                        aria-labelledby="secret-prompt-title"
                        value={secret}
                        onChange={(event) => { setSecret(event.target.value); setProblem(null); }}
                        className="mt-4 h-10"
                    />
                    {activeOptions.confirmEntry && (
                        <Input
                            type="password"
                            autoComplete="off"
                            spellCheck={false}
                            aria-label={t('settings.confirm_passphrase')}
                            placeholder={t('settings.confirm_passphrase')}
                            value={confirmation}
                            onChange={(event) => { setConfirmation(event.target.value); setProblem(null); }}
                            className="mt-3 h-10"
                        />
                    )}
                    {problem && <p role="alert" className="mt-3 text-ui text-app-danger">{problem}</p>}
                    <DialogFooter className="mt-6">
                        <Button variant="secondary" className="h-auto min-h-11 px-4" onClick={() => onSecret(null)}>
                            {t('common.cancel')}
                        </Button>
                        <Button type="submit" variant="primary" disabled={!secret} className="h-auto min-h-11 px-4">
                            {activeOptions.confirmText || t('common.confirm')}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Loaded when an operation needs a decision, keeping dialogs out of startup. */
export default function ConfirmationDialogs({ isOpen, collisionOpen, options, onConfirm, onCancel, onCollision, secretOptions, onSecret }: Props) {
    const { t } = useTranslation();
    const [collisionPolicy, setCollisionPolicy] = useState<DownloadCollisionPolicy>('keep_both');

    useEffect(() => {
        if (collisionOpen) setCollisionPolicy('keep_both');
    }, [collisionOpen]);

    return (
        <>
            <SecretPromptDialog options={secretOptions} onSecret={onSecret} />
            <Dialog open={collisionOpen} onOpenChange={(open) => { if (!open && collisionOpen) onCollision(null); }}>
                <DialogContent zIndexClassName="z-[270]" className="max-h-[90vh] max-w-md overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle id="download-collision-title">{t('downloadCollision.title')}</DialogTitle>
                        <DialogDescription>{t('downloadCollision.description')}</DialogDescription>
                    </DialogHeader>
                    <fieldset className="my-4 space-y-2">
                        <legend className="sr-only">{t('downloadCollision.title')}</legend>
                        {(['keep_both', 'skip', 'replace'] as const).map((policy) => (
                            <label
                                key={policy}
                                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-control border p-3 transition-colors ${
                                    collisionPolicy === policy
                                        ? 'border-app-accent/60 bg-app-selected'
                                        : 'border-app-border hover:border-app-border-strong'
                                }`}
                            >
                                <input
                                    type="radio"
                                    name="download-collision"
                                    value={policy}
                                    checked={collisionPolicy === policy}
                                    onChange={() => setCollisionPolicy(policy)}
                                    className="mt-1 accent-[var(--color-app-accent)]"
                                />
                                <span>
                                    <span className="block text-sm font-medium text-app-text">{t(`downloadCollision.${policy}`)}</span>
                                    <span className="mt-1 block text-xs leading-relaxed text-app-text-secondary">{t(`downloadCollision.${policy}_description`)}</span>
                                </span>
                            </label>
                        ))}
                    </fieldset>
                    <DialogFooter>
                        <Button variant="secondary" className="h-auto min-h-11 px-4" onClick={() => onCollision(null)}>
                            {t('common.cancel')}
                        </Button>
                        <Button
                            variant={collisionPolicy === 'replace' ? 'danger' : 'primary'}
                            className="h-auto min-h-11 px-4"
                            onClick={() => onCollision(collisionPolicy)}
                        >
                            {t(collisionPolicy === 'replace' ? 'downloadCollision.replace_confirm' : 'downloadCollision.continue')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <AlertDialog open={isOpen} onOpenChange={(open) => { if (!open && isOpen) onCancel(); }}>
                <AlertDialogContent role="dialog" zIndexClassName="z-[260]">
                    <AlertDialogHeader>
                        <AlertDialogTitle id="confirm-dialog-title">{options.title}</AlertDialogTitle>
                        <AlertDialogDescription className="whitespace-pre-line">{options.message}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="mt-6">
                        <AlertDialogCancel className="h-auto min-h-11 px-4">
                            {options.cancelText || t('common.cancel')}
                        </AlertDialogCancel>
                        <AlertDialogAction
                            variant={options.variant === 'danger' ? 'danger' : 'primary'}
                            className="h-auto min-h-11 px-4"
                            onClick={onConfirm}
                        >
                            {options.confirmText || t('common.confirm')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
