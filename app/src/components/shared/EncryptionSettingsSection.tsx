import { SettingsRow, SettingsToggle } from './SettingsControls';
import i18n from '../../i18n';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Shield, Lock, Key, Clock, Download, Upload, Eye, EyeOff, FileDown, FileUp, AlertTriangle, RefreshCw, Copy, HelpCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../context/SettingsContext';
import { useEncryption } from '../../hooks/useEncryption';
import { EncryptionTransparencyDialog } from './EncryptionTransparencyDialog';
import { requireAndroidReauthentication } from '../../services/androidReauthentication';
import { recoveryError } from '../../services/userFacingError';
import { useConfirm } from '../../context/ConfirmContext';
import type { UploadProtectionPreference } from '../../types/settings';
import { Badge, Button, IconButton, Input, Surface } from '../ui';

function RecoveryDrillPanel({ encryption, onComplete }: { encryption: ReturnType<typeof useEncryption>; onComplete: () => void }) {
    const { t } = useTranslation();
    const [stage, setStage] = useState<'export' | 'verify'>('export');
    const [recoveryPassphrase, setRecoveryPassphrase] = useState('');
    const [bundle, setBundle] = useState('');
    const [saved, setSaved] = useState(false);
    const [verifyBundle, setVerifyBundle] = useState('');
    const [verifyPassphrase, setVerifyPassphrase] = useState('');
    const [busy, setBusy] = useState(false);
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const createBundle = async () => {
        if (recoveryPassphrase.length < 8) return;
        setBusy(true);
        try {
            await requireAndroidReauthentication(t('protection_labels.auth_export'));
            const nextBundle = await encryption.exportRecovery(recoveryPassphrase);
            if (!mountedRef.current) return;
            setBundle(nextBundle);
        } catch (error) {
            if (mountedRef.current) toast.error(t('recovery_copy.export_failed', { error: recoveryError(error, t) }));
        } finally {
            if (mountedRef.current) setBusy(false);
        }
    };

    const verifyRecovery = async () => {
        if (!verifyBundle.trim() || !verifyPassphrase) return;
        setBusy(true);
        try {
            await requireAndroidReauthentication(t('protection_labels.auth_check'));
            // Verification only: the vault file, its passphrase and its keys
            // are left exactly as they are.
            const result = await encryption.verifyRecovery(verifyBundle.trim(), verifyPassphrase);
            if (!mountedRef.current) return;
            if (!result.complete) {
                toast.error(t('recovery_copy.bundle_mismatch'));
                return;
            }
            onComplete();
            toast.success(t('recovery_copy.drill_passed'));
        } catch (error) {
            if (mountedRef.current) toast.error(t('recovery_copy.test_failed', { error: recoveryError(error, t) }));
        } finally {
            if (mountedRef.current) setBusy(false);
        }
    };

    const copyBundle = async () => {
        try {
            await navigator.clipboard.writeText(bundle);
            if (mountedRef.current) toast.success(t('settings.bundle_copied'));
        } catch {
            if (mountedRef.current) toast.error(t('settings.copy_failed'));
        }
    };

    return (
        <section className="quiet-surface border-app-warning/25 bg-app-warning/5 p-4" aria-labelledby="recovery-drill-title">
            <div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-app-warning" /><div><h4 id="recovery-drill-title" className="text-sm font-semibold text-app-text">{t('recovery_copy.drill_required')}</h4><p className="mt-1 text-xs leading-5 text-app-text-secondary">{t('recovery_copy.drill_description')}</p></div></div>
            {stage === 'export' ? (
                <div className="mt-4 space-y-3">
                    <Input type="password" value={recoveryPassphrase} onChange={event => setRecoveryPassphrase(event.target.value)} placeholder={t('recovery_copy.new_passphrase')} aria-label={t('recovery_copy.passphrase_label')} className="h-auto px-3 py-2 text-sm" />
                    {!bundle ? (
                        <Button type="button" variant="primary" onClick={createBundle} disabled={busy || recoveryPassphrase.length < 8} className="h-auto w-full py-2 text-sm font-semibold">{busy ? t('recovery_copy.creating') : t('recovery_copy.create_bundle')}</Button>
                    ) : (
                        <>
                            <textarea readOnly value={bundle} rows={4} aria-label={t('recovery_copy.generated_bundle')} className="w-full resize-none rounded-control border border-app-border bg-app-surface-sunken/45 p-3 font-mono text-xs text-app-text outline-none focus:border-app-accent/60" />
                            <Button type="button" variant="secondary" leadingIcon={<Copy className="h-3.5 w-3.5" />} onClick={() => void copyBundle()} className="h-auto w-full py-2 text-xs font-medium">{t('settings.copy_bundle')}</Button>
                            <label className="flex items-start gap-2 text-xs leading-5 text-app-text-secondary"><input type="checkbox" checked={saved} onChange={event => setSaved(event.target.checked)} className="mt-1 accent-app-accent" />{t('recovery_copy.saved_label')}</label>
                            <Button type="button" variant="primary" disabled={!saved} onClick={() => { setStage('verify'); setVerifyBundle(''); setVerifyPassphrase(''); }} className="h-auto w-full py-2 text-sm font-semibold">{t('recovery_copy.continue_restore')}</Button>
                        </>
                    )}
                </div>
            ) : (
                <div className="mt-4 space-y-3">
                    <p className="text-xs leading-5 text-app-text-secondary">{t('recovery_copy.verify_description')}</p>
                    <textarea value={verifyBundle} onChange={event => setVerifyBundle(event.target.value)} rows={4} placeholder={t('recovery_copy.paste_bundle')} aria-label={t('recovery_copy.verify_bundle_label')} className="w-full resize-none rounded-control border border-app-border bg-app-surface-sunken/45 p-3 font-mono text-xs text-app-text placeholder:text-app-text-tertiary outline-none focus:border-app-accent/60" />
                    <Input type="password" value={verifyPassphrase} onChange={event => setVerifyPassphrase(event.target.value)} placeholder={t('recovery_copy.passphrase_placeholder')} aria-label={t('recovery_copy.verification_passphrase')} className="h-auto px-3 py-2 text-sm" />
                    <Button type="button" variant="primary" onClick={verifyRecovery} disabled={busy || !verifyBundle.trim() || !verifyPassphrase} className="h-auto w-full py-2 text-sm font-semibold">{busy ? t('recovery_copy.testing') : t('recovery_copy.verify_finish')}</Button>
                </div>
            )}
        </section>
    );
}

function ExportRecoverySection({ encryption }: { encryption: ReturnType<typeof useEncryption> }) {
    const { t } = useTranslation();
    const [showExport, setShowExport] = useState(false);
    const [exportPassphrase, setExportPassphrase] = useState('');
    const [exportedBundle, setExportedBundle] = useState<string | null>(null);
    const [exporting, setExporting] = useState(false);
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const handleExport = async () => {
        if (!exportPassphrase) return;
        setExporting(true);
        try {
            await requireAndroidReauthentication(t('protection_labels.auth_export'));
            const bundle = await encryption.exportRecovery(exportPassphrase);
            if (!mountedRef.current) return;
            setExportedBundle(bundle);
            toast.success(t('settings.export_success'));
        } catch (e) {
            if (mountedRef.current) toast.error(t('settings.export_failed', { error: recoveryError(e, t) }));
        } finally {
            if (mountedRef.current) setExporting(false);
        }
    };

    return (
        <div className="space-y-2">
            <Button
                type="button"
                variant="secondary"
                leadingIcon={<FileUp className="h-4 w-4" />}
                onClick={() => setShowExport(!showExport)}
                className="h-auto w-full py-2 text-sm font-medium"
            >
                {t('settings.export_recovery_bundle')}
            </Button>
            {showExport && (
                <Surface className="space-y-2 border-app-border p-3">
                    <p className="text-xs text-app-text-secondary">
                        {t('settings.export_recovery_desc')}
                    </p>
                    <Input
                        type="password"
                        placeholder={t('settings.recovery_passphrase')}
                        value={exportPassphrase}
                        onChange={e => setExportPassphrase(e.target.value)}
                        className="h-auto px-3 py-1.5 text-xs"
                    />
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={handleExport}
                        disabled={exporting || !exportPassphrase}
                        className="h-auto w-full border-app-accent/30 py-1.5 text-xs font-medium"
                    >
                        {exporting ? t('settings.exporting') : t('settings.export')}
                    </Button>
                    {exportedBundle && (
                        <Surface className="space-y-2 border-app-warning/20 bg-app-warning/5 p-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-app-text">
                                {t('settings.bundle_exported')}
                            </p>
                            <p className="text-[10px] text-app-text">
                                {t('settings.bundle_warning')}
                            </p>
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={async () => {
                                    try {
                                        await navigator.clipboard.writeText(exportedBundle);
                                        if (mountedRef.current) toast.success(t('settings.bundle_copied'));
                                    } catch {
                                        if (mountedRef.current) toast.error(t('settings.copy_failed'));
                                    }
                                }}
                                className="h-auto w-full py-1.5 text-xs font-medium"
                            >
                                {t('settings.copy_bundle')}
                            </Button>
                        </Surface>
                    )}
                </Surface>
            )}
        </div>
    );
}

function ImportRecoverySection({ encryption, vaultUnlocked }: { encryption: ReturnType<typeof useEncryption>; vaultUnlocked: boolean }) {
    const { t } = useTranslation();
    const { confirm } = useConfirm();
    const [showImport, setShowImport] = useState(false);
    const [importBundle, setImportBundle] = useState('');
    const [importPassphrase, setImportPassphrase] = useState('');
    const [vaultPassphrase, setVaultPassphrase] = useState('');
    const [confirmVaultPassphrase, setConfirmVaultPassphrase] = useState('');
    const [importing, setImporting] = useState(false);
    const mountedRef = useRef(true);
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);
    // An unlocked vault keeps its passphrase. Otherwise the restored vault
    // needs one chosen here; the bundle passphrase is never reused silently.
    const needsVaultPassphrase = !vaultUnlocked;

    const handleImport = async () => {
        if (!importBundle || !importPassphrase) return;
        if (needsVaultPassphrase) {
            if (new TextEncoder().encode(vaultPassphrase).length < 8) {
                toast.error(t('settings.min_passphrase_length'));
                return;
            }
            if (vaultPassphrase !== confirmVaultPassphrase) {
                toast.error(t('settings.passphrases_no_match'));
                return;
            }
        }
        const accepted = await confirm({
            title: t('settings.import_recovery_bundle'),
            message: t('settings.import_recovery_confirmation'),
            confirmText: t('settings.import'),
            variant: 'danger',
        });
        if (!accepted || !mountedRef.current) return;
        setImporting(true);
        try {
            await requireAndroidReauthentication(t('protection_labels.auth_import'));
            if (!mountedRef.current) return;
            const options = { vaultPassphrase: needsVaultPassphrase ? vaultPassphrase : undefined };
            try {
                await encryption.importRecovery(importBundle.trim(), importPassphrase, options);
            } catch (error) {
                if (!mountedRef.current) return;
                const message = String(error);
                if (!message.includes('RECOVERY_BUNDLE_MISMATCH')) throw error;
                // The bundle lacks keys this vault uses. Replacing them is a
                // separate, explicit decision; the old vault file is archived.
                const replace = await confirm({
                    title: t('settings.import_recovery_bundle'),
                    message: t('action_errors.replace_keys'),
                    confirmText: t('settings.import'),
                    variant: 'danger',
                });
                if (!replace || !mountedRef.current) return;
                await encryption.importRecovery(importBundle.trim(), importPassphrase, { ...options, allowKeyReplacement: true });
            }
            if (!mountedRef.current) return;
            toast.success(t('settings.import_success'));
            setShowImport(false);
            setImportBundle('');
            setImportPassphrase('');
            setVaultPassphrase('');
            setConfirmVaultPassphrase('');
        } catch (e) {
            if (mountedRef.current) toast.error(t('settings.import_failed', { error: recoveryError(e, t) }));
        } finally {
            if (mountedRef.current) setImporting(false);
        }
    };

    return (
        <div className="space-y-2">
            <Button
                type="button"
                variant="secondary"
                leadingIcon={<FileDown className="h-4 w-4" />}
                onClick={() => setShowImport(!showImport)}
                className="h-auto w-full py-2 text-sm font-medium"
            >
                {t('settings.import_recovery_bundle')}
            </Button>
            {showImport && (
                <Surface className="space-y-2 border-app-border p-3">
                    <p className="text-xs text-app-text-secondary">
                        {t('settings.import_recovery_desc')}
                    </p>
                    <textarea
                        placeholder={t('settings.paste_bundle')}
                        aria-label={t('settings.paste_bundle')}
                        value={importBundle}
                        onChange={e => setImportBundle(e.target.value)}
                        rows={3}
                        className="w-full resize-none rounded-control border border-app-border bg-app-surface-sunken/45 px-3 py-1.5 font-mono text-xs text-app-text placeholder:text-app-text-tertiary outline-none focus:border-app-accent/60"
                    />
                    <Input
                        type="password"
                        placeholder={t('settings.recovery_passphrase')}
                        aria-label={t('settings.recovery_passphrase')}
                        value={importPassphrase}
                        onChange={e => setImportPassphrase(e.target.value)}
                        className="h-auto px-3 py-1.5 text-xs"
                    />
                    {needsVaultPassphrase && (
                        <>
                            <Input
                                type="password"
                                placeholder={t('settings.new_vault_passphrase')}
                                aria-label={t('settings.new_vault_passphrase')}
                                value={vaultPassphrase}
                                onChange={e => setVaultPassphrase(e.target.value)}
                                className="h-auto px-3 py-1.5 text-xs"
                            />
                            <Input
                                type="password"
                                placeholder={t('settings.confirm_passphrase')}
                                aria-label={t('settings.confirm_passphrase')}
                                value={confirmVaultPassphrase}
                                onChange={e => setConfirmVaultPassphrase(e.target.value)}
                                className="h-auto px-3 py-1.5 text-xs"
                            />
                        </>
                    )}
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => void handleImport()}
                        disabled={importing || !importBundle || !importPassphrase || (needsVaultPassphrase && !vaultPassphrase)}
                        className="h-auto w-full border-app-accent/30 py-1.5 text-xs font-medium"
                    >
                        {importing ? t('settings.importing') : t('settings.import')}
                    </Button>
                </Surface>
            )}
        </div>
    );
}

export function EncryptionSettingsSection({ vaultOnly = false, onTransparencyOpenChange }: { vaultOnly?: boolean; onTransparencyOpenChange?: (open: boolean) => void } = {}) {
    const { t } = useTranslation();
    const { settings, updateSetting, updateSettings } = useSettings();
    const encryption = useEncryption();
    const [passphrase, setPassphrase] = useState('');
    const [confirmPassphrase, setConfirmPassphrase] = useState('');
    const [showPassphrase, setShowPassphrase] = useState(false);
    const [creatingVault, setCreatingVault] = useState(false);
    const [unlocking, setUnlocking] = useState(false);
    const [locking, setLocking] = useState(false);
    const [keyLossAcknowledged, setKeyLossAcknowledged] = useState(false);
    const [currentVaultPassphrase, setCurrentVaultPassphrase] = useState('');
    const [newVaultPassphrase, setNewVaultPassphrase] = useState('');
    const [confirmNewVaultPassphrase, setConfirmNewVaultPassphrase] = useState('');
    const [changingVaultPassphrase, setChangingVaultPassphrase] = useState(false);
    const [showTransparency, setShowTransparency] = useState(false);
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    useLayoutEffect(() => {
        onTransparencyOpenChange?.(showTransparency);
        return () => onTransparencyOpenChange?.(false);
    }, [showTransparency, onTransparencyOpenChange]);

    const vaultExists = encryption.vaultStatus?.exists ?? false;
    const vaultUnlocked = encryption.vaultStatus?.is_unlocked ?? false;
    const caps = encryption.capabilities;
    const cryptoReady = encryption.capabilityState === 'ready' && caps?.core_available === true && encryption.vaultStatus !== null;
    const recoveryAvailable = cryptoReady && caps?.features.recovery === true;
    // A drill counts only for the vault it was run against. Drills recorded
    // before the vault identity existed stay valid.
    const vaultId = encryption.vaultStatus?.vault_id ?? '';
    const drillCompleted = settings.vaultRecoveryDrillCompleted
        && (!settings.vaultRecoveryDrillVaultId || !vaultId || settings.vaultRecoveryDrillVaultId === vaultId);

    const handleCreateVault = async () => {
        if (passphrase.length < 8) {
            toast.error(t('settings.min_passphrase_length'));
            return;
        }
        if (passphrase !== confirmPassphrase) {
            toast.error(t('settings.passphrases_no_match'));
            return;
        }
        if (!keyLossAcknowledged) {
            toast.error(t('settings.encryption_ack_required'));
            return;
        }
        setCreatingVault(true);
        try {
            await encryption.createVault(passphrase);
            if (!mountedRef.current) return;
            updateSettings({ vaultRecoveryDrillCompleted: false, vaultRecoveryDrillVaultId: '', ...(vaultOnly ? {} : { encryptionDefaultMode: 'standard' as const }) });
            toast.success(t('recovery_copy.vault_created'));
            setPassphrase('');
            setConfirmPassphrase('');
            setKeyLossAcknowledged(false);
        } catch (e) {
            if (mountedRef.current) toast.error(t('settings.vault_create_failed', { error: recoveryError(e, t) }));
        } finally {
            if (mountedRef.current) setCreatingVault(false);
        }
    };

    const handleUnlock = async () => {
        if (!passphrase) return;
        setUnlocking(true);
        try {
            await encryption.unlockVault(passphrase);
            if (!mountedRef.current) return;
            toast.success(t('settings.vault_unlocked_toast'));
            setPassphrase('');
        } catch {
            if (mountedRef.current) toast.error(t('settings.wrong_passphrase'));
        } finally {
            if (mountedRef.current) setUnlocking(false);
        }
    };

    const handleLock = async () => {
        if (locking) return;
        setLocking(true);
        try {
            await encryption.lockVault();
            if (mountedRef.current) toast.success(t('settings.vault_locked_toast'));
        } catch {
            if (mountedRef.current) toast.error(t('common.operation_failed'));
        } finally {
            if (mountedRef.current) setLocking(false);
        }
    };

    const handleChangeVaultPassphrase = async () => {
        if (newVaultPassphrase.length < 8) {
            toast.error(t('settings.min_passphrase_length'));
            return;
        }
        if (newVaultPassphrase !== confirmNewVaultPassphrase) {
            toast.error(t('settings.passphrases_no_match'));
            return;
        }
        setChangingVaultPassphrase(true);
        try {
            await requireAndroidReauthentication(t('protection_labels.auth_change'));
            await encryption.changeVaultPassphrase(currentVaultPassphrase, newVaultPassphrase);
            if (!mountedRef.current) return;
            setCurrentVaultPassphrase('');
            setNewVaultPassphrase('');
            setConfirmNewVaultPassphrase('');
            toast.success(t('settings.vault_passphrase_changed'));
        } catch (error) {
            if (mountedRef.current) toast.error(t('settings.vault_passphrase_change_failed', { error: recoveryError(error, t) }));
        } finally {
            if (mountedRef.current) setChangingVaultPassphrase(false);
        }
    };

    return (
        <div className="encryption-settings space-y-4 w-full">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-app-text-secondary">
                <Shield className="h-3.5 w-3.5" />
                {t('settings.encryption_privacy')}
                {vaultUnlocked && (
                    <Badge tone="success" className="ms-auto font-mono text-[10px]">
                        {t('settings.vault_unlocked')}
                    </Badge>
                )}
                {vaultExists && !vaultUnlocked && (
                    <Badge tone="warning" className="ms-auto font-mono text-[10px]">
                        {t('settings.vault_locked')}
                    </Badge>
                )}
            </h3>

            {!vaultOnly && (
                <section className="settings-group" aria-label={t('settings.default_upload_mode')}>
                    <SettingsRow icon={<Upload className="h-4 w-4" />} title={t('settings.default_upload_mode')} description={t('settings.default_upload_mode_desc')} control={
                        <select aria-label={t('settings.default_upload_mode')} value={settings.uploadProtectionPreference} onChange={event => updateSetting('uploadProtectionPreference', event.target.value as UploadProtectionPreference)} className="settings-select">
                            <option value="ask">{t('settings.upload_mode_ask')}</option>
                            <option value="standard">{t('settings.upload_mode_standard')}</option>
                            <option value="encrypted">{t('settings.upload_mode_encrypted')}</option>
                        </select>
                    } />
                </section>
            )}

            <Surface className="space-y-1.5 border-app-warning/25 bg-app-warning/5 p-3" role="note">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-app-text">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-app-warning" aria-hidden="true" />
                    {t('settings.encryption_disclaimer_title')}
                </p>
                <p className="text-xs leading-relaxed text-app-text-secondary">
                    {t('settings.encryption_disclaimer_body')}
                </p>
            </Surface>

            <section className="grid gap-2 sm:grid-cols-3" aria-label={i18n.t('ui_copy.security_center')}>
                <Surface className="border-app-border-subtle bg-app-surface-sunken/25 p-3"><span className="text-[10px] font-semibold uppercase tracking-wider text-app-text-tertiary">{i18n.t('ui_copy.vault')}</span><p className={`mt-1 text-xs font-medium ${vaultUnlocked || vaultExists ? 'text-app-text' : 'text-app-text-secondary'}`}>{vaultUnlocked ? i18n.t('ui_copy.unlocked_session') : vaultExists ? i18n.t('settings.vault_locked') : i18n.t('ui_copy.not_configured')}</p></Surface>
                <Surface className="border-app-border-subtle bg-app-surface-sunken/25 p-3"><span className="text-[10px] font-semibold uppercase tracking-wider text-app-text-tertiary">{i18n.t('ui_copy.recovery')}</span><p className="mt-1 text-xs font-medium text-app-text">{drillCompleted ? i18n.t('ui_copy.recovery_verified') : i18n.t('ui_copy.action_required')}</p></Surface>
                <button type="button" onClick={() => setShowTransparency(true)} className="quiet-control rounded-container border border-app-border-subtle bg-app-surface-sunken/25 p-3 text-start hover:border-app-accent/30"><span className="text-[10px] font-semibold uppercase tracking-wider text-app-text-tertiary">{i18n.t("workspace.protection")}</span><p className="mt-1 flex items-center gap-1 text-xs font-medium text-app-accent-text">{i18n.t('ui_copy.how_it_works')} <HelpCircle className="h-3.5 w-3.5" /></p></button>
            </section>

            {encryption.capabilityState === 'loading' && (
                <Surface className="bg-app-surface-sunken/35 p-3" role="status">
                    <p className="text-center text-xs text-app-text-secondary">
                        {t('settings.encryption_checking')}
                    </p>
                </Surface>
            )}

            {encryption.capabilityState === 'error' && (
                <Surface className="space-y-2 border-app-danger/30 bg-app-danger/10 p-3" role="alert">
                    <p className="text-xs font-medium text-app-danger">
                        {t('settings.encryption_backend_error')}
                    </p>
                    <p className="text-xs leading-relaxed text-app-text-secondary">{t('recovery_copy.safety_disabled')}</p>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leadingIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => void encryption.refreshCapabilities()}
                        className="h-auto px-2.5 py-1.5 text-xs"
                    >
                        {t('settings.retry_encryption_check')}
                    </Button>
                </Surface>
            )}

            {encryption.capabilityState === 'blocked' && caps && (
                <Surface className="space-y-2 border-app-warning/25 bg-app-warning/10 p-3" role="status">
                    <p className="text-xs font-medium text-app-text">
                        {t('settings.encryption_safety_pause_title')}
                    </p>
                    <p className="text-xs leading-relaxed text-app-text-secondary">
                        {t('settings.encryption_safety_pause_body')}
                    </p>
                    {encryption.inventory && encryption.inventory.total_files > 0 && (
                        <p className="text-xs text-app-text">
                            {t('settings.encryption_experimental_inventory', { count: encryption.inventory.total_files })}
                        </p>
                    )}
                    <p className="text-[10px] text-app-text-secondary">{t('recovery_copy.safety_paused')}</p>
                </Surface>
            )}

            {encryption.capabilityState === 'disabled' && (
                <Surface className="bg-app-surface-sunken/35 p-3">
                    <p className="text-center text-xs text-app-text-secondary">
                        {t('settings.encryption_disabled')}
                    </p>
                </Surface>
            )}

            {encryption.isLoaded && encryption.capabilityState === 'ready' && encryption.vaultStatus === null && (
                <Surface role="alert" className="border-app-warning/25 bg-app-warning/5 p-3 text-xs text-app-text-secondary">
                    <p>{t('settings.encryption_backend_error')}</p>
                    <Button type="button" variant="secondary" onClick={() => void encryption.refreshVaultStatus()} className="mt-2 h-auto min-h-11 px-3">{t('settings.retry_encryption_check')}</Button>
                </Surface>
            )}

            {cryptoReady && !vaultOnly && (
                <section className="settings-group" aria-label={t('settings.encryption_privacy')}>
                    <SettingsRow icon={<Upload className="h-4 w-4" />} title={t('settings.default_upload_protection')} description={t('settings.protection_method_desc')} control={
                        <select aria-label={t('settings.default_upload_protection')} value={settings.encryptionDefaultMode} onChange={event => updateSetting('encryptionDefaultMode', event.target.value as 'standard' | 'vault' | 'passphrase' | 'vault_and_passphrase')} className="settings-select">
                            <option value="standard">{t('settings.encryption_mode_standard')}</option>
                            <option value="vault">{t('settings.encryption_mode_vault')}</option>
                            <option value="passphrase">{t('settings.encryption_mode_passphrase')}</option>
                            <option value="vault_and_passphrase">{t('settings.encryption_mode_vault_and_passphrase')}</option>
                        </select>
                    } />
                    <SettingsRow icon={<EyeOff className="h-4 w-4" />} title={t('settings.protect_metadata')} description={t('settings.protect_metadata_desc')} control={<SettingsToggle checked={settings.encryptionProtectMetadata} label={t('settings.protect_metadata')} onChange={() => updateSetting('encryptionProtectMetadata', !settings.encryptionProtectMetadata)} />} />
                    {vaultExists && <SettingsRow icon={<Clock className="h-4 w-4" />} title={t('settings.auto_lock_vault')} description={t('settings.auto_lock_vault_desc')} control={
                        <select aria-label={t('settings.auto_lock_vault')} value={settings.encryptionAutoLockMinutes} onChange={event => updateSetting('encryptionAutoLockMinutes', Number(event.target.value))} className="settings-select">
                            <option value={0}>{t('settings.never')}</option>
                            {[1, 5, 15, 30, 60].map(value => <option key={value} value={value}>{new Intl.NumberFormat(i18n.language, { style: 'unit', unit: 'minute', unitDisplay: 'short' }).format(value)}</option>)}
                        </select>
                    } />}
                    {vaultExists && <SettingsRow icon={<Lock className="h-4 w-4" />} title={t('settings.lock_on_sleep')} description={t('settings.lock_on_sleep_desc')} control={<SettingsToggle checked={settings.encryptionLockOnSleep} label={t('settings.lock_on_sleep')} onChange={() => updateSetting('encryptionLockOnSleep', !settings.encryptionLockOnSleep)} />} />}
                    <SettingsRow icon={<Download className="h-4 w-4" />} title={t('settings.temp_plaintext_policy')} description={t('settings.temp_plaintext_policy_desc')} control={
                        <select aria-label={t('settings.temp_plaintext_policy')} value={settings.encryptionTempPolicy} onChange={event => updateSetting('encryptionTempPolicy', event.target.value as 'balanced' | 'strict')} className="settings-select">
                            <option value="balanced">{t('settings.policy_balanced')}</option>
                            <option value="strict">{t('settings.policy_strict')}</option>
                        </select>
                    } />
                </section>
            )}

            {/* Vault Management */}
            {cryptoReady && (
                <Surface className="space-y-3 border-app-border p-4">
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-app-text">
                        <Key className="h-4 w-4 text-app-accent-text" />
                        {t('settings.vault_management')}
                    </h4>

                    {!vaultExists ? (
                        /* Create Vault */
                        <div className="space-y-3">
                            <p className="text-xs text-app-text-secondary">
                                {t('settings.vault_create_prompt')}
                            </p>
                            <div className="relative">
                                <Input
                                    type={showPassphrase ? 'text' : 'password'}
                                    placeholder={t('settings.vault_passphrase_placeholder')}
                                    value={passphrase}
                                    onChange={e => setPassphrase(e.target.value)}
                                    className="h-auto px-3 py-2 pe-11 text-sm"
                                />
                                <IconButton
                                    type="button"
                                    label={t(showPassphrase ? 'settings.hide_passphrase' : 'settings.show_passphrase')}
                                    aria-pressed={showPassphrase}
                                    onClick={() => setShowPassphrase(!showPassphrase)}
                                    className="absolute end-0 top-1/2 min-h-11 min-w-11 -translate-y-1/2"
                                >
                                    {showPassphrase ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </IconButton>
                            </div>
                            <Input
                                type={showPassphrase ? 'text' : 'password'}
                                placeholder={t('settings.confirm_passphrase')}
                                value={confirmPassphrase}
                                onChange={e => setConfirmPassphrase(e.target.value)}
                                className="h-auto px-3 py-2 text-sm"
                            />
                            <label className="flex cursor-pointer items-start gap-2 rounded-control border border-app-warning/25 bg-app-warning/5 p-2.5">
                                <input
                                    type="checkbox"
                                    checked={keyLossAcknowledged}
                                    onChange={event => setKeyLossAcknowledged(event.target.checked)}
                                    className="mt-0.5 h-3.5 w-3.5 accent-app-accent"
                                />
                                <span className="text-[11px] leading-relaxed text-app-text-secondary">
                                    {t('settings.encryption_disclaimer_acknowledgement')}
                                </span>
                            </label>
                            <Button
                                type="button"
                                variant="primary"
                                onClick={handleCreateVault}
                                disabled={creatingVault || passphrase.length < 8 || !keyLossAcknowledged}
                                className="h-auto w-full py-2 text-sm font-medium"
                            >
                                {creatingVault ? t('settings.creating_vault') : t('settings.create_vault')}
                            </Button>

                        </div>
                    ) : vaultUnlocked ? (
                        /* Unlocked Vault */
                        <div className="space-y-3">
                            <p className="text-xs text-app-text">
                                {t('settings.vault_is_unlocked')}
                            </p>
                            <Button
                                type="button"
                                variant="secondary"
                                leadingIcon={<Lock className="h-4 w-4" />}
                                onClick={() => void handleLock()}
                                disabled={locking}
                                className="h-auto w-full border-app-warning/25 bg-app-warning/10 py-2 text-sm font-medium"
                            >
                                {t('settings.lock_vault_now')}
                            </Button>
                            {recoveryAvailable && !drillCompleted && (
                                <RecoveryDrillPanel encryption={encryption} onComplete={() => updateSettings({ vaultRecoveryDrillCompleted: true, vaultRecoveryDrillVaultId: vaultId })} />
                            )}
                            <details className="rounded-control border border-app-border bg-app-surface-sunken/30 p-3">
                                <summary className="cursor-pointer text-xs font-medium text-app-text">
                                    {t('settings.change_vault_passphrase')}
                                </summary>
                                <div className="mt-3 space-y-2">
                                    <Input
                                        type="password"
                                        autoComplete="current-password"
                                        aria-label={t('settings.current_vault_passphrase')}
                                        value={currentVaultPassphrase}
                                        onChange={event => setCurrentVaultPassphrase(event.target.value)}
                                        placeholder={t('settings.current_vault_passphrase')}
                                        className="h-auto px-3 py-2 text-xs"
                                    />
                                    <Input
                                        type="password"
                                        value={newVaultPassphrase}
                                        onChange={event => setNewVaultPassphrase(event.target.value)}
                                        placeholder={t('settings.new_vault_passphrase')}
                                        className="h-auto px-3 py-2 text-xs"
                                    />
                                    <Input
                                        type="password"
                                        value={confirmNewVaultPassphrase}
                                        onChange={event => setConfirmNewVaultPassphrase(event.target.value)}
                                        placeholder={t('settings.confirm_passphrase')}
                                        className="h-auto px-3 py-2 text-xs"
                                    />
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        onClick={handleChangeVaultPassphrase}
                                        disabled={changingVaultPassphrase || !currentVaultPassphrase || newVaultPassphrase.length < 8}
                                        className="h-auto w-full border-app-accent/30 py-2 text-xs font-medium"
                                    >
                                        {changingVaultPassphrase ? t('settings.saving') : t('settings.change_vault_passphrase')}
                                    </Button>
                                </div>
                            </details>
                            {recoveryAvailable && (
                                <>
                                    <ExportRecoverySection encryption={encryption} />
                                    <ImportRecoverySection encryption={encryption} vaultUnlocked />
                                </>
                            )}
                        </div>
                    ) : (
                        /* Locked Vault */
                        <div className="space-y-3">
                            <p className="text-xs text-app-text-secondary">
                                {t('settings.vault_is_locked')}
                            </p>
                            <div className="relative">
                                <Input
                                    type={showPassphrase ? 'text' : 'password'}
                                    placeholder={t('settings.vault_passphrase_placeholder')}
                                    value={passphrase}
                                    onChange={e => setPassphrase(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleUnlock(); }}
                                    className="h-auto px-3 py-2 pe-11 text-sm"
                                />
                                <IconButton
                                    type="button"
                                    label={t(showPassphrase ? 'settings.hide_passphrase' : 'settings.show_passphrase')}
                                    aria-pressed={showPassphrase}
                                    onClick={() => setShowPassphrase(!showPassphrase)}
                                    className="absolute end-0 top-1/2 min-h-11 min-w-11 -translate-y-1/2"
                                >
                                    {showPassphrase ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </IconButton>
                            </div>
                            <Button
                                type="button"
                                variant="primary"
                                onClick={handleUnlock}
                                disabled={unlocking || !passphrase}
                                className="h-auto w-full py-2 text-sm font-medium"
                            >
                                {unlocking ? t('settings.unlocking') : t('settings.unlock_vault')}
                            </Button>
                        </div>
                    )}
                    {recoveryAvailable && (!vaultExists || !vaultUnlocked) && (
                        <div className="border-t border-app-border-subtle pt-3">
                            <ImportRecoverySection encryption={encryption} vaultUnlocked={false} />
                        </div>
                    )}
                </Surface>
            )}
            {showTransparency && <EncryptionTransparencyDialog onClose={() => setShowTransparency(false)} />}
        </div>
    );
}
