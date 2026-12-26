import { useEffect, useRef, useState } from 'react';
import { LockKeyhole, UploadCloud } from 'lucide-react';
import { useEncryption } from '../../hooks/useEncryption';
import type { UploadChoice, UploadProtectionSelection } from '../../context/UploadChoiceContext';
import { Button } from '../ui/Button';
import { Dialog, DialogContent } from '../ui/Dialog';
import { EncryptionSettingsSection } from './EncryptionSettingsSection';
import i18n from '../../i18n';

interface UploadProtectionDialogProps {
    count: number;
    protectionMode: UploadProtectionSelection['mode'];
    protectOnly: boolean;
    isCurrent: () => boolean;
    onTransparencyOpenChange?: (open: boolean) => void;
    onFinish: (choice: UploadChoice | null) => void;
}

export default function UploadProtectionDialog({ count, protectionMode, protectOnly, isCurrent, onTransparencyOpenChange, onFinish }: UploadProtectionDialogProps) {
    const encryption = useEncryption();
    const [preparing, setPreparing] = useState(protectOnly);
    const activeRef = useRef(true);
    useEffect(() => { activeRef.current = true; return () => { activeRef.current = false; }; }, []);
    useEffect(() => {
        if (!preparing) onTransparencyOpenChange?.(false);
    }, [preparing, onTransparencyOpenChange]);
    useEffect(() => () => onTransparencyOpenChange?.(false), [onTransparencyOpenChange]);
    const uploadReady = encryption.capabilityState === 'ready' && encryption.capabilities?.upload_enabled === true;
    // Use the same captured mode that will be queued, even if settings change
    // while this request is waiting for setup or unlock.
    const requiresVault = protectionMode !== 'passphrase';
    const canContinue = uploadReady && (!requiresVault || encryption.vaultStatus?.is_unlocked === true);
    const chooseProtect = async () => {
        if (!isCurrent()) return;
        if (canContinue) {
            onFinish('protect');
            return;
        }
        if (!requiresVault) return;
        await encryption.refreshVaultStatus();
        if (activeRef.current && isCurrent()) setPreparing(true);
    };
    const readiness = !uploadReady && <div className="mt-4 rounded-lg border border-app-border-subtle bg-app-surface-sunken p-3 text-sm text-app-text-secondary" role={encryption.capabilityState === 'loading' ? 'status' : 'alert'}>
        <p>{i18n.t(encryption.capabilityState === 'loading' ? 'settings.encryption_checking' : encryption.capabilityState === 'blocked' ? 'settings.encryption_safety_pause_title' : encryption.capabilityState === 'disabled' ? 'settings.encryption_disabled' : encryption.capabilityState === 'error' ? 'settings.encryption_backend_error' : 'upload_choice_copy.unavailable')}</p>
        {encryption.capabilityState !== 'loading' && <Button type="button" variant="secondary" onClick={() => { if (isCurrent()) void encryption.refreshCapabilities(); }} className="mt-2 h-auto min-h-11 px-3 text-app-accent-text">{i18n.t('settings.retry_encryption_check')}</Button>}
    </div>;
    return (
        <Dialog open onOpenChange={(open) => { if (!open) onFinish(null); }}>
            <DialogContent
                zIndexClassName="z-[250]"
                aria-labelledby="upload-choice-title"
                className="max-h-[calc(100dvh-2rem)] !w-[min(520px,calc(100vw-2rem))] !max-w-[520px] overflow-y-auto !p-5"
            >
                {preparing ? <>
                    <h2 id="upload-choice-title" className="text-lg font-semibold text-app-text">{i18n.t(requiresVault ? encryption.vaultStatus?.exists ? 'settings.unlock_vault' : 'settings.create_vault' : 'upload_choice_copy.prepare_title')}</h2>
                    <p className="mt-1 mb-5 text-sm text-app-text-secondary">{i18n.t('settings.encryption_disclaimer_body')}</p>
                    {requiresVault ? <EncryptionSettingsSection vaultOnly onTransparencyOpenChange={onTransparencyOpenChange} /> : readiness}
                    {requiresVault && ['ready', 'blocked', 'disabled'].includes(encryption.capabilityState) && !uploadReady && readiness}
                    <div className="sticky bottom-0 mt-5 flex flex-wrap justify-end gap-2 border-t border-app-border-subtle bg-app-surface-raised pt-4">
                        <Button type="button" variant="primary" disabled={!canContinue} onClick={() => void chooseProtect()} className="h-auto min-h-11 px-4 text-sm font-semibold">{i18n.t('auth.continue')}</Button>
                    </div>
                </> : <>
                    <h2 id="upload-choice-title" className="text-lg font-semibold text-app-text">{i18n.t('upload_choice_copy.question', { count })}</h2>
                    <p className="mt-1 text-sm text-app-text-secondary">{i18n.t('upload_choice_copy.description')}</p>
                    {!requiresVault && readiness}
                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                        <button type="button" onClick={() => { if (isCurrent()) onFinish('store'); }} className="quiet-surface p-4 text-start hover:border-app-accent/40 hover:bg-app-hover">
                            <UploadCloud className="mb-3 h-5 w-5 text-app-accent-text" aria-hidden="true" />
                            <span className="block text-sm font-semibold text-app-text">{i18n.t('upload_choice_copy.store')}</span>
                            <span className="mt-1 block text-xs leading-5 text-app-text-secondary">{i18n.t('upload_choice_copy.plain_description')}</span>
                        </button>
                        <button type="button" onClick={() => void chooseProtect()} className="quiet-surface p-4 text-start hover:border-app-accent/40 hover:bg-app-hover">
                            <LockKeyhole className="mb-3 h-5 w-5 text-app-success" aria-hidden="true" />
                            <span className="block text-sm font-semibold text-app-text">{i18n.t('upload_choice_copy.protect')}</span>
                            <span className="mt-1 block text-xs leading-5 text-app-text-secondary">{i18n.t('upload_choice_copy.protect_description')}</span>
                        </button>
                    </div>
                </>}
                <div className="mt-4 flex justify-end">
                    <Button variant="ghost" onClick={() => onFinish(null)} className="h-auto min-h-11 px-4">{i18n.t('common.cancel')}</Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
