import { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Clock, Copy, ExternalLink, Globe2, KeyRound, Link, Loader2, MessageCircle, Server, Shield, X } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { TelegramFile, TelegramFolder, ShareInfo } from '../../../types';
import { nativeShareOrCopy } from '../../../utils';
import { useTranslation } from 'react-i18next';
import { userFacingError } from '../../../services/userFacingError';
import { sourceFolder as resolveSourceFolder } from '../../../services/fileIdentity';
import { createOwnedShare } from '../../../services/shareLinks';
import { useActionScope } from '../../../hooks/useActionScope';
import {
    Button,
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    IconButton,
    Input,
} from '../../ui';

interface ShareDialogProps {
    ownerId?: string;
    file: TelegramFile;
    folders?: TelegramFolder[];
    activeFolderId?: number | null;
    onClose: () => void;
    onOpenSettings?: () => void;
}

type ShareMode = 'telegram' | 'local' | 'power';

export function ShareDialog(props: ShareDialogProps) {
    const key = JSON.stringify([props.ownerId ?? '', resolveSourceFolder(props.file, props.activeFolderId ?? null), props.file.id]);
    return <OwnedShareDialog key={key} {...props} />;
}

function OwnedShareDialog({ ownerId = '', file, folders = [], activeFolderId = null, onClose, onOpenSettings }: ShareDialogProps) {
    const { t } = useTranslation();
    const [mode, setMode] = useState<ShareMode | null>(null);
    const [password, setPassword] = useState('');
    const [expiryType, setExpiryType] = useState<'1h' | '1d' | '7d' | 'never'>('1d');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [shareInfo, setShareInfo] = useState<ShareInfo | null>(null);
    const [copied, setCopied] = useState(false);
    const [webDav, setWebDav] = useState<{ supported: boolean; enabled: boolean; running: boolean; port: number; token_set: boolean } | null>(null);
    const capture = useActionScope(ownerId || null);

    const sourceFolderId = resolveSourceFolder(file, activeFolderId);
    const sourceFolder = folders.find((folder) => folder.id === sourceFolderId);
    const telegramLink = sourceFolder?.username ? `https://t.me/${sourceFolder.username}/${file.id}` : null;

    useEffect(() => {
        if (mode !== 'power') return;
        const isCurrent = capture();
        invoke<{ supported: boolean; enabled: boolean; running: boolean; port: number; token_set: boolean }>('cmd_get_webdav_settings')
            .then(value => { if (isCurrent()) setWebDav(value); })
            .catch(() => { if (isCurrent()) setWebDav(null); });
    }, [capture, mode]);

    const copy = async (value: string) => {
        const isCurrent = capture();
        if (!isCurrent()) return;
        try {
            await navigator.clipboard.writeText(value);
            if (!isCurrent()) return;
            setError(null);
            setCopied(true);
            window.setTimeout(() => { if (isCurrent()) setCopied(false); }, 1800);
        } catch {
            if (isCurrent()) setError(t('common.operation_failed'));
        }
    };

    const generateLocalLink = async () => {
        const isCurrent = capture();
        if (!isCurrent()) return;
        if (password.trim().length < 4 || password.trim().length > 128 || new TextEncoder().encode(password.trim()).length > 72) {
            setError(t('common.operation_failed'));
            return;
        }
        setLoading(true);
        setError(null);
        try {
            const expiryHours = expiryType === '1h' ? 1 : expiryType === '1d' ? 24 : expiryType === '7d' ? 168 : null;
            const result = await createOwnedShare(ownerId, file, sourceFolderId, password.trim(), expiryHours);
            if (isCurrent()) setShareInfo(result);
        } catch (reason) {
            if (isCurrent()) setError(userFacingError(reason, t));
        } finally {
            if (isCurrent()) setLoading(false);
        }
    };

    const renderModePicker = () => (
        <div className="space-y-3">
            <p className="text-sm text-app-text-secondary">Choose the kind of access you want to give.</p>
            <button type="button" disabled={!telegramLink} onClick={() => setMode('telegram')} className="quiet-surface flex w-full items-start gap-3 p-4 text-start hover:border-app-accent/40 hover:bg-app-hover disabled:cursor-not-allowed disabled:opacity-45">
                <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#2AABEE]" aria-hidden="true" />
                <span><strong className="block text-sm text-app-text">Telegram link</strong><span className="mt-1 block text-xs leading-5 text-app-text-secondary">Direct link for Telegram users. Available when the source folder is a public channel.</span>{!telegramLink && <span className="mt-1 block text-xs text-app-warning">This folder is private, so it has no Telegram link.</span>}</span>
            </button>
            <button type="button" onClick={() => setMode('local')} className="quiet-surface flex w-full items-start gap-3 p-4 text-start hover:border-app-accent/40 hover:bg-app-hover">
                <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-app-success" aria-hidden="true" />
                <span><strong className="block text-sm text-app-text">Local password link</strong><span className="mt-1 block text-xs leading-5 text-app-text-secondary">Create an expiring link protected by a password you choose.</span></span>
            </button>
            <button type="button" onClick={() => setMode('power')} className="quiet-surface flex w-full items-start gap-3 p-4 text-start hover:border-app-accent/40 hover:bg-app-hover">
                <Server className="mt-0.5 h-5 w-5 shrink-0 text-app-accent-text" aria-hidden="true" />
                <span><strong className="block text-sm text-app-text">WebDAV / REST</strong><span className="mt-1 block text-xs leading-5 text-app-text-secondary">Mount the drive or connect an automation using capability-token access.</span></span>
            </button>
        </div>
    );

    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent
                zIndexClassName="z-[200]"
                className="flex max-h-[85vh] max-w-[480px] flex-col overflow-hidden !p-0"
            >
                <div className="flex items-center justify-between gap-3 border-b border-app-border-subtle px-5 py-4">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                        {mode && (
                            <IconButton
                                size="sm"
                                label="Back to sharing options"
                                onClick={() => { setMode(null); setShareInfo(null); setError(null); }}
                            >
                                <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                            </IconButton>
                        )}
                        <DialogHeader className="min-w-0 flex-1">
                            <DialogTitle id="share-title" className="truncate">
                                {t('files.share_link')}: “{file.name}”
                            </DialogTitle>
                        </DialogHeader>
                    </div>
                    <IconButton label={t('common.close')} onClick={onClose}>
                        <X className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                </div>
                <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-5">
                    {!mode && renderModePicker()}

                    {mode === 'telegram' && telegramLink && (
                        <div className="space-y-4">
                            <div className="rounded-control border border-[#2AABEE]/20 bg-[#2AABEE]/5 p-4"><MessageCircle className="mb-2 h-5 w-5 text-[#2AABEE]" aria-hidden="true" /><h3 className="text-sm font-semibold text-app-text">Open in Telegram</h3><p className="mt-1 text-xs leading-5 text-app-text-secondary">Anyone who can access this public channel can open the message containing this file.</p></div>
                            <div className="flex gap-2">
                                <Input
                                    readOnly
                                    value={telegramLink}
                                    aria-label={t('files.share_link')}
                                    className="h-10 flex-1 select-all bg-app-surface-sunken px-3 text-sm"
                                />
                                <IconButton
                                    size="lg"
                                    label={t('files.copy_telegram_link')}
                                    onClick={() => void copy(telegramLink)}
                                    className="h-10 w-10 border-app-border bg-app-surface-sunken text-app-text hover:bg-app-hover"
                                >
                                    {copied
                                        ? <Check className="h-4 w-4 text-app-success" aria-hidden="true" />
                                        : <Copy className="h-4 w-4" aria-hidden="true" />}
                                </IconButton>
                            </div>
                            {typeof navigator.share === 'function' && (
                                <Button
                                    variant="primary"
                                    onClick={() => nativeShareOrCopy(file.name, file.sizeStr, telegramLink, () => void copy(telegramLink))}
                                    leadingIcon={<ExternalLink className="h-4 w-4" aria-hidden="true" />}
                                    className="h-10 w-full"
                                >
                                    Share with another app
                                </Button>
                            )}
                        </div>
                    )}

                    {mode === 'local' && (
                        <div className="space-y-4">
                            <div className="rounded-control border border-app-success/20 bg-app-success/5 p-4"><Shield className="mb-2 h-5 w-5 text-app-success" aria-hidden="true" /><h3 className="text-sm font-semibold text-app-text">Password-protected local link</h3><p className="mt-1 text-xs leading-5 text-app-text-secondary">This link opens only on this computer while Telegram Drive is running. It is not a hosted internet link.</p></div>
                            {!shareInfo ? <>
                                <label className="block text-sm font-medium text-app-text">
                                    {t('common.password')}
                                    <Input
                                        type="password"
                                        autoComplete="new-password"
                                        minLength={4}
                                        maxLength={128}
                                        value={password}
                                        onChange={(event) => setPassword(event.target.value)}
                                        placeholder={t('share.enter_password')}
                                        className="mt-2 h-10 px-3 text-sm"
                                    />
                                </label>
                                <div>
                                    <span className="mb-2 flex items-center gap-2 text-sm font-medium text-app-text"><Clock className="h-4 w-4 text-app-warning" aria-hidden="true" />{t('share.expiration')}</span>
                                    <div className="grid grid-cols-4 gap-2">
                                        {(['1h', '1d', '7d', 'never'] as const).map((value) => (
                                            <button
                                                key={value}
                                                type="button"
                                                aria-pressed={expiryType === value}
                                                onClick={() => setExpiryType(value)}
                                                className={`quiet-control border px-2 py-2 text-xs font-medium ${expiryType === value ? 'border-app-accent/30 bg-app-selected text-app-accent-text' : 'border-app-border bg-app-surface-sunken/35 text-app-text-secondary hover:text-app-text'}`}
                                            >
                                                {t(value === '1h' ? 'share.one_hour' : value === '1d' ? 'share.one_day' : value === '7d' ? 'share.seven_days' : 'share.never')}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                {error && <div className="flex gap-2 rounded-control border border-app-danger/20 bg-app-danger/5 p-3 text-xs text-app-danger"><AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />{error}</div>}
                                <Button
                                    variant="primary"
                                    onClick={generateLocalLink}
                                    disabled={loading}
                                    className="h-10 w-full"
                                >
                                    {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                                    {t('share.generate_link')}
                                </Button>
                            </> : <>
                                <div className="flex items-center gap-2 rounded-control border border-app-success/20 bg-app-success/10 p-3 text-sm text-app-text"><Check className="h-4 w-4 text-app-text" aria-hidden="true" />{t('share.link_created')}</div>
                                <div className="flex gap-2">
                                    <Input
                                        readOnly
                                        value={shareInfo.link}
                                        aria-label={t('files.share_link')}
                                        className="h-10 flex-1 select-all bg-app-surface-sunken px-3 text-sm"
                                    />
                                    <IconButton
                                        size="lg"
                                        label="Copy local link"
                                        onClick={() => void copy(shareInfo.link)}
                                        className="h-10 w-10 border-app-border bg-app-surface-sunken text-app-text hover:bg-app-hover"
                                    >
                                        {copied
                                            ? <Check className="h-4 w-4 text-app-success" aria-hidden="true" />
                                            : <Copy className="h-4 w-4" aria-hidden="true" />}
                                    </IconButton>
                                </div>
                            </>}
                        </div>
                    )}

                    {mode === 'power' && (
                        <div className="space-y-4">
                            <div className="rounded-control border border-app-accent/20 bg-app-accent/5 p-4"><Globe2 className="mb-2 h-5 w-5 text-app-accent-text" aria-hidden="true" /><h3 className="text-sm font-semibold text-app-text">Power-user connections</h3><p className="mt-1 text-xs leading-5 text-app-text-secondary">WebDAV works with Finder and file managers. REST works with scripts and automations. Both use private capability tokens—not SMB or Guest login.</p></div>
                            <div className="quiet-surface p-4"><div className="flex items-center justify-between"><span className="text-sm font-medium text-app-text">{t("settings.tab_webdav")}</span><span className={`text-xs ${webDav?.running ? 'text-app-success' : 'text-app-text-tertiary'}`}>{webDav?.running ? `Running · port ${webDav.port}` : 'Not running'}</span></div><p className="mt-2 text-xs leading-5 text-app-text-secondary">Connect with the full generated <code>/dav/&lt;token&gt;/</code> URL. Guest access intentionally shows no files.</p></div>
                            <div className="quiet-surface p-4"><div className="flex items-center justify-between"><span className="text-sm font-medium text-app-text">{t("settings.rest_api")}</span><span className="text-xs text-app-text-tertiary">{t("settings.tab_advanced")}</span></div><p className="mt-2 text-xs leading-5 text-app-text-secondary">Use a generated API key with the local REST endpoint for trusted integrations.</p></div>
                            {onOpenSettings && (
                                <Button
                                    variant="primary"
                                    onClick={onOpenSettings}
                                    leadingIcon={<Link className="h-4 w-4" aria-hidden="true" />}
                                    className="h-10 w-full"
                                >
                                    Open connection settings
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
