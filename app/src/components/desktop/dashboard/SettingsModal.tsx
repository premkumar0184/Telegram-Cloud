import i18n from '../../../i18n';
import { useState, useEffect, useCallback, useRef } from 'react';
import { AnimatePresence } from 'framer-motion';
import { X, RotateCcw, Download, Upload, Trash2, HardDrive, Globe, Key, Copy, Check, RefreshCw, Folder, FolderArchive, Shield, Zap, Activity, Gauge, Wifi, ChevronDown, Link, Sparkles, Info, Monitor, Loader2, Languages, Play, Palette, Tag, Bug, Database, FolderSync } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { toast } from 'sonner';
import { useSupporter } from '../../../context/SupporterContext';
import { useSettings } from '../../../context/SettingsContext';
import { useConfirm } from '../../../context/ConfirmContext';
import { useTranslation } from 'react-i18next';
import { LANGUAGES, type LanguagePreference } from '../../../i18n/languages';
import { ShareInfo, CacheEntry, DetailedCacheInfo, OfflineCacheStatus, TranscodeCapabilities } from '../../../types';
import { version as appVersion } from '../../../../package.json';
import { clearImageMemoryCaches } from '../../../services/imagePreviewCache';
import { AccessTransparencyDialog, type LocalAccessService } from '../../shared/AccessTransparencyDialog';
import { getDetailedTranscodeCache, transcodeCacheErrorMessage } from '../../../services/transcodeCacheClient';
import { formatBytes } from '../../../utils';
import { SettingsRow, SettingsStepper, SettingsToggle } from './settings/SettingsControls';
import { AboutSettingsTab, AdvancedSettingsTab, EncryptionSettingsTab, GeneralSettingsTab, LicenseSettingsTab, PrivacySettingsTab, ProxySettingsTab, SharingSettingsTab, ThemeSettingsTab, VpnSettingsTab, WebDavSettingsTab } from './settings/SettingsTabs';
import { FfmpegInstallNotice } from '../../shared/FfmpegInstallNotice';
import { SyncSettingsPanel } from '../sync/SyncSettingsPanel';
import { DesktopBehaviorSettings } from './settings/DesktopBehaviorSettings';
import { userFacingError } from '../../../services/userFacingError';
import { useActionScope } from '../../../hooks/useActionScope';
import { useUpdates } from '../../../context/UpdateContext';
import { BandwidthSettings } from './settings/BandwidthSettings';
import { applyProxySettings, applyVpnSettings, clearProxyPassword } from '../../../services/networkSettings';
import { MotionPane } from '../../shared/MotionPane';
import { Button, Dialog, DialogContent, DialogTitle, IconButton, Input, Progress, SearchField, Switch } from '../../ui';

interface SettingsModalProps {
    ownerId: string | null;
    isOpen: boolean;
    onClose: () => void;
    initialTab?: SettingsTab;
    focusSupporter?: boolean;
}

interface ApiSettings {
    enabled: boolean;
    port: number;
    key_set: boolean;
    running: boolean;
    last_error: string | null;
}

interface WebDavSettings {
    supported: boolean;
    enabled: boolean;
    port: number;
    write_enabled: boolean;
    token_set: boolean;
    running: boolean;
    last_error: string | null;
}

interface WebDavTokenResponse {
    token: string;
    url: string;
}

export type SettingsTab = 'general' | 'privacy' | 'license' | 'advanced' | 'webdav' | 'themes' | 'proxy' | 'vpn' | 'encryption' | 'sharing' | 'sync' | 'about';

function getFocusableElements(container: HTMLElement): HTMLElement[] {
    const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
    return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter((el) => {
        if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
        const closedDetails = el.closest('details:not([open])');
        if (closedDetails) {
            const summary = Array.from(closedDetails.children).find((child) => child.tagName === 'SUMMARY');
            if (!summary || (el !== summary && !summary.contains(el))) return false;
        }
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        return el.getClientRects().length > 0;
    });
}

export function SettingsModal(props: SettingsModalProps) {
    return <OwnedSettingsModal key={props.ownerId ?? 'signed-out'} {...props} />;
}

function OwnedSettingsModal({ ownerId, isOpen, onClose, initialTab = 'general', focusSupporter = false }: SettingsModalProps) {
    const { settings, updateSetting, updateSettings, setCrashReportingConsent, resetSettings, isLoaded, persistenceStatus } = useSettings();
    const { confirm } = useConfirm();
    const { t } = useTranslation();
    const { status: supporterStatus } = useSupporter();
    const tabLabel = (tab: SettingsTab) => tab === 'license'
        ? t(supporterStatus.ad_free ? 'supporter_license.purchased_title' : 'supporter_license.nav_title')
        : t(`settings.tab_${tab}`);
    const [clearing, setClearing] = useState(false);

    // Transcode cache state
    const [transcodeCache, setTranscodeCache] = useState<DetailedCacheInfo | null>(null);
    const [cacheLoading, setCacheLoading] = useState(false);
    const [cacheError, setCacheError] = useState<string | null>(null);
    const [transcodeCapabilities, setTranscodeCapabilities] = useState<TranscodeCapabilities | null>(null);
    const cacheRequestId = useRef(0);
    const [offlineCache, setOfflineCache] = useState<OfflineCacheStatus | null>(null);
    const [offlineCacheLoading, setOfflineCacheLoading] = useState(false);
    const [offlineCacheError, setOfflineCacheError] = useState<string | null>(null);
    const [clearingVariant, setClearingVariant] = useState<string | null>(null); // file_key:quality being cleared
    const [activeTab, setActiveTab] = useState<SettingsTab>('general');
    const [settingsSearch, setSettingsSearch] = useState('');
    const categoryGroups = [
        [t('ui_copy.nav_essentials'), [['general', Globe, 'General transfers language updates'], ['themes', Palette, 'Appearance colors themes']] as const],
        [t('ui_copy.nav_security'), [['privacy', Bug, 'Privacy telemetry crash reports consent'], ['encryption', Shield, 'Encryption vault security auto lock']] as const],
        [t('ui_copy.nav_connections'), [['sync', FolderSync, 'Folder sync local directories Telegram channels'], ['sharing', Link, 'Sharing links local server']] as const],
        [t('settings.tab_advanced'), [['advanced', Gauge, 'REST API proxy VPN WebDAV network integration Finder token port']] as const],
        [t('ui_copy.nav_support'), [['license', Key, 'Supporter lifetime license ad-free ads $5 PayPal recovery purchase'], ['about', Info, 'About diagnostics version updates']] as const],
    ] as const;
    const matchesCategory = (key: SettingsTab, keywords: string) =>
        `${key} ${keywords} ${tabLabel(key)}`.toLowerCase().includes(settingsSearch.trim().toLowerCase());
    const [showGeneralAdvanced, setShowGeneralAdvanced] = useState(false);
    const [accessTransparency, setAccessTransparency] = useState<LocalAccessService | null>(null);
    const modalRef = useRef<HTMLDivElement>(null);
    const [modalElement, setModalElement] = useState<HTMLDivElement | null>(null);
    const setModalRef = useCallback((node: HTMLDivElement | null) => {
        modalRef.current = node;
        setModalElement(node);
    }, []);
    const mountedRef = useRef(true);
    const supporterFocusConsumedRef = useRef(false);
    const shareCopyTimerRef = useRef<number | null>(null);
    const keyCopyTimerRef = useRef<number | null>(null);
    const webDavCopyTimerRef = useRef<number | null>(null);
    const apiRequestId = useRef(0);
    const webDavRequestId = useRef(0);
    const offlineCacheRequestId = useRef(0);
    const transcodeCapabilitiesRequestId = useRef(0);
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            if (shareCopyTimerRef.current !== null) window.clearTimeout(shareCopyTimerRef.current);
            if (keyCopyTimerRef.current !== null) window.clearTimeout(keyCopyTimerRef.current);
            if (webDavCopyTimerRef.current !== null) window.clearTimeout(webDavCopyTimerRef.current);
        };
    }, []);
    useEffect(() => {
        if (isOpen) {
            setActiveTab(initialTab);
            if (!focusSupporter) {
                supporterFocusConsumedRef.current = false;
            }
        } else {
            supporterFocusConsumedRef.current = false;
            setAccessTransparency(null);
            setShowGeneralAdvanced(false);
        }
    }, [focusSupporter, initialTab, isOpen]);
    useEffect(() => {
        if (!isOpen || activeTab !== 'license' || !focusSupporter || !modalElement || supporterFocusConsumedRef.current) return;
        let frame = 0;
        const focusSection = () => {
            const section = modalElement.querySelector<HTMLElement>('#desktop-supporter-section');
            if (!section) return;
            supporterFocusConsumedRef.current = true;
            observer.disconnect();
            frame = window.requestAnimationFrame(() => {
                if (!modalElement.isConnected || !section.isConnected) return;
                const active = document.activeElement;
                if (!active || active === modalElement || !modalElement.contains(active) || active === section) {
                    section.scrollIntoView({ block: 'start' });
                    section.focus({ preventScroll: true });
                }
            });
        };
        // The license section is loaded on demand, so it may mount after the tab.
        const observer = new MutationObserver(focusSection);
        observer.observe(modalElement, { childList: true, subtree: true });
        focusSection();
        return () => { observer.disconnect(); window.cancelAnimationFrame(frame); };
    }, [activeTab, focusSupporter, isOpen, modalElement]);
    const [latencyMs, setLatencyMs] = useState<number | null>(null);
    const [vpnDetected, setVpnDetected] = useState<boolean | null>(null);
    const [proxyStatus, setProxyStatus] = useState<{ reachable: boolean; latency_ms: number } | null>(null);
    const [isTestingProxy, setIsTestingProxy] = useState(false);

    const {
        checking: updateChecking,
        available: updateAvailable,
        version: updateVersion,
        downloading: updateDownloading,
        progress: updateProgress,
        managedByPackageManager,
        checkForUpdates,
        downloadAndInstall,
    } = useUpdates();
    const [networkApplyFailed, setNetworkApplyFailed] = useState<{ proxy: 'apply' | 'legacy' | null; vpn: boolean }>({ proxy: null, vpn: false });
    const [clearingProxyPassword, setClearingProxyPassword] = useState(false);
    const [networkRetry, setNetworkRetry] = useState(0);
    const networkSettingsReady = isLoaded && persistenceStatus !== 'loading' && persistenceStatus !== 'error';

    // Reconnect state
    const [reconnecting, setReconnecting] = useState(false);

    // Diagnostics state
    const [diagLoading, setDiagLoading] = useState(false);

    const handleCheckForUpdates = useCallback(async () => {
        const result = await checkForUpdates();
        if (!mountedRef.current) return;
        if (result.error) {
            if (result.error.includes('dev') || result.error.includes('no current version')) {
                toast.info(t('settings.update_prod_only_toast'));
            } else {
                toast.error(t('settings.update_check_failed_toast', { error: result.error }));
            }
        } else if (result.version) {
            toast.success(t('settings.update_available_toast', { version: result.version }));
        } else {
            toast.success(t('settings.latest_version_toast'));
        }
    }, [checkForUpdates, t]);

    const handleInstallUpdate = useCallback(async () => {
        const result = await downloadAndInstall();
        if (!mountedRef.current) return;
        if (result.error) toast.error(t('settings.update_failed_toast', { error: result.error }));
    }, [downloadAndInstall, t]);

    // Sharing settings state
    const [shares, setShares] = useState<ShareInfo[]>([]);
    const [refreshing, setRefreshing] = useState(false);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [globalDomain, setGlobalDomain] = useState('');
    const captureShareScope = useActionScope(isOpen ? ownerId : null);
    const shareRequest = useRef(0);

    const fetchShares = useCallback(async () => {
        const isCurrent = captureShareScope();
        if (!ownerId || !isCurrent()) return;
        const request = ++shareRequest.current;
        setRefreshing(true);
        try {
            const list = await invoke<ShareInfo[]>('cmd_list_shares', { ownerId });
            if (isCurrent() && request === shareRequest.current) setShares(list.filter(share => share.owner_id === ownerId));
        } catch (e) {
            if (isCurrent() && request === shareRequest.current) toast.error(t('settings.load_shares_failed', { error: e }));
        } finally {
            if (isCurrent() && request === shareRequest.current) setRefreshing(false);
        }
    }, [captureShareScope, ownerId, t]);

    useEffect(() => {
        if (isOpen && activeTab === 'sharing') {
            fetchShares();
        }
    }, [isOpen, activeTab, fetchShares]);

    const handleRevokeShare = async (id: string) => {
        const isCurrent = captureShareScope();
        if (!ownerId || !isCurrent() || !shares.some(share => share.id === id && share.owner_id === ownerId)) return;
        const ok = await confirm({
            title: t('settings.revoke_link_title'),
            message: t('settings.revoke_link_desc'),
            confirmText: t('settings.revoke'),
            variant: 'danger',
        });
        if (!ok || !isCurrent()) return;

        try {
            await invoke('cmd_revoke_share', { id, ownerId });
            if (!isCurrent()) return;
            toast.success(t('settings.link_revoked'));
            fetchShares();
        } catch (e) {
            if (isCurrent()) toast.error(t('settings.link_revoke_failed', { error: e }));
        }
    };

    const handleCopyShare = async (id: string) => {
        const isCurrent = captureShareScope();
        const share = shares.find(s => s.id === id && s.owner_id === ownerId);
        if (!share || !isCurrent()) return;
        
        // The backend builds the loopback link with the port that is really bound.
        let link = share.link || `http://127.0.0.1:14201/d/${share.id}`;
        if (globalDomain.trim()) {
            link = `http://${globalDomain.trim()}/d/${share.id}`;
        }
        
        try {
            await navigator.clipboard.writeText(link);
            if (!mountedRef.current || !isCurrent()) return;
            setCopiedId(share.id);
            if (shareCopyTimerRef.current !== null) window.clearTimeout(shareCopyTimerRef.current);
            shareCopyTimerRef.current = window.setTimeout(() => {
                shareCopyTimerRef.current = null;
                if (mountedRef.current && isCurrent()) setCopiedId(null);
            }, 2000);
        } catch {
            if (mountedRef.current && isCurrent()) toast.error(t('settings.copy_clipboard_failed'));
        }
    };

    // API settings state
    const [apiSettings, setApiSettings] = useState<ApiSettings>({ enabled: false, port: 8550, key_set: false, running: false, last_error: null });
    const [apiPort, setApiPort] = useState('8550');
    const [apiLoading, setApiLoading] = useState(false);
    const [generatedKey, setGeneratedKey] = useState<string | null>(null);
    const [keyCopied, setKeyCopied] = useState(false);

    // WebDAV settings state
    const [webDavSettings, setWebDavSettings] = useState<WebDavSettings>({
        supported: true,
        enabled: false,
        port: 8551,
        write_enabled: false,
        token_set: false,
        running: false,
        last_error: null,
    });
    const [webDavPort, setWebDavPort] = useState('8551');
    const [webDavLoading, setWebDavLoading] = useState(false);
    const [webDavGenerating, setWebDavGenerating] = useState(false);
    const [generatedWebDavUrl, setGeneratedWebDavUrl] = useState<string | null>(null);
    const [webDavUrlCopied, setWebDavUrlCopied] = useState(false);

    const fetchApiSettings = useCallback(async () => {
        const requestId = ++apiRequestId.current;
        try {
            const apiStatus = await invoke<ApiSettings>('cmd_get_api_settings');
            if (!mountedRef.current || apiRequestId.current !== requestId) return;
            setApiSettings(apiStatus);
            setApiPort(apiStatus.port.toString());
        } catch {
            // API settings not available
        }
    }, []);

    const fetchWebDavSettings = useCallback(async (syncPort = true) => {
        const requestId = ++webDavRequestId.current;
        try {
            const webDavStatus = await invoke<WebDavSettings>('cmd_get_webdav_settings');
            if (!mountedRef.current || webDavRequestId.current !== requestId) return;
            setWebDavSettings(webDavStatus);
            if (syncPort) setWebDavPort(webDavStatus.port.toString());
        } catch {
            if (!mountedRef.current || webDavRequestId.current !== requestId) return;
            setWebDavSettings(previous => ({ ...previous, supported: false }));
        }
    }, []);

    // Load API settings when modal opens
    useEffect(() => {
        if (isOpen) {
            fetchApiSettings();
            fetchWebDavSettings();
            setGeneratedKey(null);
            setKeyCopied(false);
            setGeneratedWebDavUrl(null);
            setWebDavUrlCopied(false);
        }
    }, [isOpen, fetchApiSettings, fetchWebDavSettings]);

    // Fetch transcode cache info
    const fetchTranscodeCache = useCallback(async (refresh = false) => {
        const requestId = ++cacheRequestId.current;
        setCacheLoading(true);
        setCacheError(null);
        try {
            const cacheDetails = await getDetailedTranscodeCache(refresh);
            if (mountedRef.current && cacheRequestId.current === requestId) {
                setTranscodeCache(cacheDetails);
                setCacheError(cacheDetails.last_error && cacheDetails.entries.length === 0
                    ? cacheDetails.last_error
                    : null);
            }
        } catch (error) {
            if (mountedRef.current && cacheRequestId.current === requestId) {
                setTranscodeCache(null);
                setCacheError(transcodeCacheErrorMessage(error));
            }
        } finally {
            if (mountedRef.current && cacheRequestId.current === requestId) {
                setCacheLoading(false);
            }
        }
    }, []);

    const fetchTranscodeCapabilities = useCallback(async () => {
        const requestId = ++transcodeCapabilitiesRequestId.current;
        try {
            const capabilities = await invoke<TranscodeCapabilities>('cmd_get_transcode_capabilities');
            if (mountedRef.current && transcodeCapabilitiesRequestId.current === requestId) {
                setTranscodeCapabilities(capabilities);
            }
        } catch {
            if (mountedRef.current && transcodeCapabilitiesRequestId.current === requestId) {
                setTranscodeCapabilities(null);
            }
        }
    }, []);

    const fetchOfflineCache = useCallback(async () => {
        const requestId = ++offlineCacheRequestId.current;
        setOfflineCacheLoading(true);
        setOfflineCacheError(null);
        try {
            const cacheStatus = await invoke<OfflineCacheStatus>('cmd_get_offline_cache_status');
            if (mountedRef.current && offlineCacheRequestId.current === requestId) {
                setOfflineCache(cacheStatus);
            }
        } catch (error) {
            if (mountedRef.current && offlineCacheRequestId.current === requestId) {
                setOfflineCache(null);
                setOfflineCacheError(error instanceof Error ? error.message : String(error));
            }
        } finally {
            if (mountedRef.current && offlineCacheRequestId.current === requestId) {
                setOfflineCacheLoading(false);
            }
        }
    }, []);

    // Load transcode cache when on general tab
    useEffect(() => {
        if (isOpen && activeTab === 'general') {
            fetchTranscodeCache();
            fetchTranscodeCapabilities();
            fetchOfflineCache();
        }
    }, [isOpen, activeTab, fetchOfflineCache, fetchTranscodeCache, fetchTranscodeCapabilities]);

    useEffect(() => {
        if (!isOpen || activeTab !== 'general' || !transcodeCache?.scan_in_progress) return;
        const interval = window.setInterval(() => void fetchTranscodeCache(false), 1_000);
        return () => window.clearInterval(interval);
    }, [activeTab, fetchTranscodeCache, isOpen, transcodeCache?.scan_in_progress]);

    // Poll API status while modal is open and API is enabled
    useEffect(() => {
        if (!isOpen || !apiSettings.enabled) return;
        const interval = setInterval(fetchApiSettings, 3000);
        return () => clearInterval(interval);
    }, [isOpen, apiSettings.enabled, fetchApiSettings]);

    // Poll WebDAV runtime state while its tab is visible.
    useEffect(() => {
        if (!isOpen || activeTab !== 'webdav') return;
        const interval = setInterval(() => void fetchWebDavSettings(false), 3000);
        return () => clearInterval(interval);
    }, [isOpen, activeTab, fetchWebDavSettings]);

    // Apply only loaded settings; startup defaults must not overwrite native state.
    useEffect(() => {
        if (!networkSettingsReady) return;
        let cancelled = false;
        void applyProxySettings(settings).then(
            () => { if (!cancelled) setNetworkApplyFailed(current => ({ ...current, proxy: null })); },
            error => {
                if (!cancelled) setNetworkApplyFailed(current => ({
                    ...current, proxy: error === 'proxy_legacy_password_requires_clear' ? 'legacy' : 'apply',
                }));
            },
        );
        return () => { cancelled = true; };
    }, [
        networkSettingsReady, networkRetry,
        settings.proxyEnabled, settings.proxyType, settings.proxyHost,
        settings.proxyPort, settings.proxyUsername, settings.proxyPassword,
    ]);

    useEffect(() => {
        if (!networkSettingsReady) return;
        let cancelled = false;
        void applyVpnSettings(settings).then(
            () => { if (!cancelled) setNetworkApplyFailed(current => ({ ...current, vpn: false })); },
            () => { if (!cancelled) setNetworkApplyFailed(current => ({ ...current, vpn: true })); },
        );
        return () => { cancelled = true; };
    }, [
        networkSettingsReady, networkRetry,
        settings.vpnMode, settings.timeoutMultiplier, settings.retryAttempts,
        settings.retryBaseBackoffSec, settings.retryMaxBackoffSec, settings.adaptivePolling,
        settings.pollingMinSec, settings.pollingMaxSec, settings.preferredDC,
        settings.dcFallbackAttempts, settings.floodWaitRespect, settings.peerCacheSize,
        settings.bandwidthLimitUpKBs, settings.bandwidthLimitDownKBs, settings.bandwidth_schedule, settings.bandwidthWindows, settings.chunkSizeKb,
        settings.keepAliveIntervalSec, settings.autoDetectVpn, settings.archiveMaxBytes,
    ]);

    // Poll latency when VPN tab is active
    useEffect(() => {
        if (!isOpen || activeTab !== 'vpn') return;
        let cancelled = false;
        const check = async () => {
            try {
                const ms = await invoke<number>('cmd_check_latency');
                if (!cancelled) setLatencyMs(ms);
            } catch {
                if (!cancelled) setLatencyMs(null);
            }
        };
        void check();
        const interval = setInterval(check, 5000);
        return () => {
            cancelled = true;
            clearInterval(interval);
        };
    }, [isOpen, activeTab]);

    // Poll proxy status when Proxy tab is active
    useEffect(() => {
        if (!isOpen || activeTab !== 'proxy') return;
        let cancelled = false;
        const checkProxy = async () => {
            if (!settings.proxyEnabled || !settings.proxyLiveStateEnabled) {
                if (!cancelled) setProxyStatus(null);
                return;
            }
            try {
                const status = await invoke<{ reachable: boolean; latency_ms: number }>('cmd_get_proxy_status');
                if (!cancelled) setProxyStatus(status);
            } catch {
                if (!cancelled) setProxyStatus({ reachable: false, latency_ms: -1 });
            }
        };
        void checkProxy();
        const interval = setInterval(checkProxy, 5000);
        return () => {
            cancelled = true;
            clearInterval(interval);
        };
    }, [isOpen, activeTab, settings.proxyEnabled, settings.proxyLiveStateEnabled]);

    // Detect VPN interfaces when VPN tab opens
    useEffect(() => {
        if (!isOpen || activeTab !== 'vpn') return;
        let cancelled = false;
        const detect = async () => {
            try {
                const found = await invoke<boolean>('cmd_detect_vpn');
                if (!cancelled) setVpnDetected(found);
            } catch {
                if (!cancelled) setVpnDetected(null);
            }
        };
        void detect();
        return () => {
            cancelled = true;
        };
    }, [isOpen, activeTab]);

    const handleApiToggle = async () => {
        if (!apiSettings.enabled && !settings.restPermissionExplained) {
            const understood = await confirm({
                title: 'Before enabling REST access',
                message: 'The REST server opens a local automation endpoint on the port shown below. Anyone who can reach that address still needs the generated API key. Keep the key private, bind only to networks you trust, and disable the server when it is no longer needed.',
                confirmText: 'I understand — enable',
                variant: 'info',
            });
            if (!understood || !mountedRef.current) return;
            updateSetting('restPermissionExplained', true);
        }
        const port = parseInt(apiPort, 10);
        if (isNaN(port) || port < 1024 || port > 65535) {
            toast.error(t('settings.port_range_error'));
            return;
        }
        setApiLoading(true);
        try {
            const updatedSettings = await invoke<ApiSettings>('cmd_update_api_settings', {
                enabled: !apiSettings.enabled,
                port,
            });
            if (!mountedRef.current) return;
            setApiSettings(updatedSettings);
            if (updatedSettings.last_error) {
                toast.error(updatedSettings.last_error);
            } else {
                toast.success(updatedSettings.enabled ? t('settings.api_server_started') : t('settings.api_server_stopped'));
            }
        } catch (e) {
            if (mountedRef.current) toast.error(t('settings.api_update_failed', { error: e }));
        } finally {
            if (mountedRef.current) setApiLoading(false);
        }
    };

    const handlePortApply = async () => {
        const port = parseInt(apiPort, 10);
        if (isNaN(port) || port < 1024 || port > 65535) {
            toast.error(t('settings.port_range_error'));
            return;
        }
        if (port === apiSettings.port) return;
        setApiLoading(true);
        try {
            const updatedSettings = await invoke<ApiSettings>('cmd_update_api_settings', {
                enabled: apiSettings.enabled,
                port,
            });
            if (!mountedRef.current) return;
            setApiSettings(updatedSettings);
            if (updatedSettings.last_error) {
                toast.error(updatedSettings.last_error);
            } else {
                toast.success(t('settings.api_port_updated', { port }));
            }
        } catch (e) {
            if (mountedRef.current) toast.error(t('settings.api_port_update_failed', { error: e }));
        } finally {
            if (mountedRef.current) setApiLoading(false);
        }
    };

    const handleGenerateKey = async () => {
        const ok = await confirm({
            title: t('settings.generate_api_key_title'),
            message: apiSettings.key_set
                ? t('settings.regenerate_api_key_desc')
                : t('settings.generate_api_key_desc'),
            confirmText: apiSettings.key_set ? t('settings.regenerate') : t('settings.generate'),
            variant: apiSettings.key_set ? 'danger' : 'info',
        });
        if (!ok || !mountedRef.current) return;
        try {
            const key = await invoke<string>('cmd_regenerate_api_key');
            if (!mountedRef.current) return;
            setGeneratedKey(key);
            setKeyCopied(false);
            setApiSettings(prev => ({ ...prev, key_set: true }));
            toast.success(t('settings.api_key_generated'));
        } catch (e) {
            if (mountedRef.current) toast.error(t('settings.api_key_generate_failed', { error: e }));
        }
    };

    const handleCopyKey = async () => {
        if (!generatedKey) return;
        try {
            await navigator.clipboard.writeText(generatedKey);
            if (!mountedRef.current) return;
            setKeyCopied(true);
            if (keyCopyTimerRef.current !== null) window.clearTimeout(keyCopyTimerRef.current);
            keyCopyTimerRef.current = window.setTimeout(() => {
                keyCopyTimerRef.current = null;
                if (mountedRef.current) setKeyCopied(false);
            }, 2000);
        } catch {
            if (mountedRef.current) toast.error(t('settings.copy_clipboard_failed'));
        }
    };

    const parseWebDavPort = () => {
        const port = Number.parseInt(webDavPort, 10);
        if (!Number.isInteger(port) || port < 1024 || port > 65535) {
            toast.error(t('settings.port_range_error'));
            return null;
        }
        return port;
    };

    const generateWebDavLink = async (askBeforeReplacing = true) => {
        if (askBeforeReplacing && webDavSettings.token_set) {
            const ok = await confirm({
                title: t('settings.webdav_regenerate_title'),
                message: t('settings.webdav_regenerate_desc'),
                confirmText: t('settings.regenerate'),
                variant: 'danger',
            });
            if (!ok || !mountedRef.current) return null;
        }
        setWebDavGenerating(true);
        try {
            const generatedLink = await invoke<WebDavTokenResponse>('cmd_regenerate_webdav_token');
            if (!mountedRef.current) return null;
            setGeneratedWebDavUrl(generatedLink.url);
            setWebDavUrlCopied(false);
            setWebDavSettings(previous => ({ ...previous, token_set: true }));
            toast.success(t('settings.webdav_link_generated'));
            return generatedLink;
        } catch (error) {
            if (mountedRef.current) toast.error(t('settings.webdav_generate_failed', { error }));
            return null;
        } finally {
            if (mountedRef.current) setWebDavGenerating(false);
        }
    };

    const handleWebDavToggle = async () => {
        const port = parseWebDavPort();
        if (port === null || !webDavSettings.supported) return;
        if (!webDavSettings.enabled && !settings.webdavPermissionExplained) {
            const understood = await confirm({
                title: 'Before enabling WebDAV access',
                message: 'WebDAV lets Finder and file managers browse your Telegram Drive through the complete token URL. The token is the credential: Guest or anonymous login has no access. Read-only mode is safest; enabling changes also permits uploads, moves, renames, and deletes.',
                confirmText: 'I understand — enable',
                variant: 'info',
            });
            if (!understood || !mountedRef.current) return;
            updateSetting('webdavPermissionExplained', true);
        }
        setWebDavLoading(true);
        try {
            if (!webDavSettings.enabled && !webDavSettings.token_set) {
                const generated = await generateWebDavLink(false);
                if (!generated || !mountedRef.current) return;
            }
            const updatedSettings = await invoke<WebDavSettings>('cmd_update_webdav_settings', {
                enabled: !webDavSettings.enabled,
                port,
                writeEnabled: webDavSettings.write_enabled,
            });
            if (!mountedRef.current) return;
            setWebDavSettings(updatedSettings);
            if (updatedSettings.last_error) {
                toast.error(updatedSettings.last_error);
            } else {
                toast.success(updatedSettings.enabled ? t('settings.webdav_started') : t('settings.webdav_stopped_toast'));
            }
        } catch (error) {
            if (mountedRef.current) toast.error(t('settings.webdav_update_failed', { error }));
        } finally {
            if (mountedRef.current) setWebDavLoading(false);
        }
    };

    const handleWebDavPortApply = async () => {
        const port = parseWebDavPort();
        if (port === null || port === webDavSettings.port || !webDavSettings.supported) return;
        setWebDavLoading(true);
        try {
            const updatedSettings = await invoke<WebDavSettings>('cmd_update_webdav_settings', {
                enabled: webDavSettings.enabled,
                port,
                writeEnabled: webDavSettings.write_enabled,
            });
            if (!mountedRef.current) return;
            setWebDavSettings(updatedSettings);
            setGeneratedWebDavUrl(previous => {
                if (!previous) return previous;
                try {
                    const updated = new URL(previous);
                    updated.port = port.toString();
                    return updated.toString();
                } catch {
                    return previous;
                }
            });
            if (updatedSettings.last_error) {
                toast.error(updatedSettings.last_error);
            } else {
                toast.success(t('settings.webdav_port_updated', { port }));
            }
        } catch (error) {
            if (mountedRef.current) {
                setWebDavPort(webDavSettings.port.toString());
                toast.error(t('settings.webdav_update_failed', { error }));
            }
        } finally {
            if (mountedRef.current) setWebDavLoading(false);
        }
    };

    const handleWebDavWriteToggle = async () => {
        if (!webDavSettings.supported) return;
        const port = parseWebDavPort();
        if (port === null) return;
        const nextWriteEnabled = !webDavSettings.write_enabled;
        if (nextWriteEnabled) {
            const ok = await confirm({
                title: t('settings.webdav_enable_changes_title'),
                message: t('settings.webdav_enable_changes_confirm'),
                confirmText: t('common.confirm'),
                variant: 'danger',
            });
            if (!ok || !mountedRef.current) return;
        }
        setWebDavLoading(true);
        try {
            const updatedSettings = await invoke<WebDavSettings>('cmd_update_webdav_settings', {
                enabled: webDavSettings.enabled,
                port,
                writeEnabled: nextWriteEnabled,
            });
            if (!mountedRef.current) return;
            setWebDavSettings(updatedSettings);
            if (updatedSettings.last_error) {
                toast.error(updatedSettings.last_error);
            }
        } catch (error) {
            if (mountedRef.current) toast.error(t('settings.webdav_update_failed', { error }));
        } finally {
            if (mountedRef.current) setWebDavLoading(false);
        }
    };

    const handleCopyWebDavUrl = async () => {
        if (!generatedWebDavUrl) return;
        try {
            await navigator.clipboard.writeText(generatedWebDavUrl);
            if (!mountedRef.current) return;
            setWebDavUrlCopied(true);
            if (webDavCopyTimerRef.current !== null) window.clearTimeout(webDavCopyTimerRef.current);
            webDavCopyTimerRef.current = window.setTimeout(() => {
                webDavCopyTimerRef.current = null;
                if (mountedRef.current) setWebDavUrlCopied(false);
            }, 2000);
        } catch {
            if (mountedRef.current) toast.error(t('settings.copy_clipboard_failed'));
        }
    };

    return (
        <>
            <Dialog
                open={isOpen}
                modal={false}
                onOpenChange={(open, details) => {
                    if (!open) {
                        if (details.reason === 'focus-out') {
                            details.cancel();
                            return;
                        }
                        if (details.reason === 'outside-press') {
                            const target = details.event instanceof Event && details.event.target instanceof Element
                                ? details.event.target
                                : null;
                            const hasHigherDialog = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]'))
                                .some((el) =>
                                    el !== modalRef.current
                                    && !modalRef.current?.contains(el)
                                    && !el.hasAttribute('hidden')
                                    && !el.hasAttribute('data-closed')
                                    && !el.closest('[hidden], [inert]'),
                                );
                            if (
                                hasHigherDialog
                                || target?.closest('[role="alert"], [data-sonner-toast], [data-sonner-toaster], [data-sonner-toaster] [role="status"]')
                            ) {
                                details.cancel();
                                return;
                            }
                        }
                        onClose();
                    }
                }}
            >
                <DialogContent
                    ref={setModalRef}
                    zIndexClassName="z-[220]"
                    aria-modal="true"
                    aria-labelledby="settings-dialog-title"
                    container={typeof document !== 'undefined' ? (document.getElementById('root') ?? undefined) : undefined}
                    initialFocus={focusSupporter ? () => modalRef.current?.querySelector<HTMLElement>('#desktop-supporter-section') ?? modalRef.current : undefined}
                    onKeyDown={(event) => {
                        if (event.defaultPrevented || event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
                        const container = modalRef.current;
                        if (!container || !container.contains(document.activeElement)) return;
                        if (accessTransparency) return;
                        const hasHigherDialog = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]'))
                            .some((el) =>
                                el !== container
                                && !container.contains(el)
                                && !el.hasAttribute('hidden')
                                && !el.hasAttribute('data-closed')
                                && !el.closest('[hidden], [inert]'),
                            );
                        if (hasHigherDialog) return;
                        const focusables = getFocusableElements(container);
                        if (focusables.length === 0) {
                            event.preventDefault();
                            container.focus();
                            return;
                        }
                        const first = focusables[0];
                        const last = focusables[focusables.length - 1];
                        const active = document.activeElement;
                        if (event.shiftKey && (active === first || active === container)) {
                            event.preventDefault();
                            last.focus();
                        } else if (!event.shiftKey && active === last) {
                            event.preventDefault();
                            first.focus();
                        }
                    }}
                    className="settings-modal flex h-[min(760px,calc(100dvh-1.5rem))] !w-[min(920px,calc(100vw-1.5rem))] !max-w-[920px] flex-col overflow-hidden !p-0 sm:h-[min(760px,calc(100dvh-3rem))] sm:!w-[min(920px,calc(100vw-3rem))]"
                >
                    {/* Header */}
                    <div className="flex min-h-16 items-center justify-between border-b border-app-border-subtle px-4 py-4 sm:px-6">
                        <div>
                            <DialogTitle id="settings-dialog-title" className="text-base font-semibold text-app-text">{t('settings.title')}</DialogTitle>
                            <p className="mt-0.5 text-xs text-app-text-tertiary">{tabLabel(activeTab)}</p>
                        </div>
                        <IconButton
                            label={t('common.close')}
                            onClick={onClose}
                        >
                            <X className="w-4 h-4" />
                        </IconButton>
                    </div>

                    <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
                        {/* Settings navigation */}
                        <aside aria-label={t('settings.title')} className="settings-navigation max-h-52 shrink-0 overflow-y-auto border-b border-app-border-subtle bg-app-sidebar p-3 sm:max-h-none sm:w-56 sm:border-b-0 sm:border-e">
                            <nav aria-label={t('settings.title')}>
                            <SearchField
                                containerClassName="mb-3 !h-9"
                                value={settingsSearch}
                                onChange={(event) => setSettingsSearch(event.target.value)}
                                placeholder={t('settings.find_category')}
                                aria-label={t('settings.find_category')}
                            />
                            {categoryGroups.map(([group, items]) => {
                                const visibleItems = items.filter(([key, , keywords]) => matchesCategory(key, keywords));
                                if (visibleItems.length === 0) return null;
                                return (
                                    <div key={group} className="mb-3">
                                        <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-app-text-tertiary">{group}</div>
                                        {visibleItems.map(([key, Icon]) => (
                                            <button key={key} type="button" aria-current={activeTab === key ? 'page' : undefined} onClick={() => setActiveTab(key)} className={`quiet-control mb-0.5 flex w-full items-center gap-2.5 px-3 py-2 text-start text-sm font-medium ${activeTab === key ? 'bg-app-selected text-app-text' : 'text-app-text-secondary hover:text-app-text'}`}>
                                                <Icon className={`h-4 w-4 shrink-0 ${activeTab === key ? 'text-app-accent-text' : ''}`} />
                                                {tabLabel(key)}
                                            </button>
                                        ))}
                                    </div>
                                );
                            })}
                            {categoryGroups.every(([, items]) => items.every(([key, , keywords]) => !matchesCategory(key, keywords))) && (
                                <p role="status" className="px-2 py-3 text-metadata text-app-text-secondary">{t('settings.no_categories')}</p>
                            )}
                            </nav>
                        </aside>

                        {/* Body */}
                        <div className="relative min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-6 sm:py-6">
                            {((activeTab === 'proxy' && networkApplyFailed.proxy) || (activeTab === 'vpn' && networkApplyFailed.vpn)) && (
                                <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-app-danger/30 p-3 text-sm text-app-text">
                                    {activeTab === 'proxy' && networkApplyFailed.proxy === 'legacy' ? (
                                        <span>{t('settings.legacy_proxy_clear', { clear: t('settings.clear') })}</span>
                                    ) : (
                                        <>
                                            <span>{t('common.operation_failed')}</span>
                                            <button type="button" onClick={() => setNetworkRetry(value => value + 1)} className="quiet-control px-3 py-1.5">{t('common.retry')}</button>
                                        </>
                                    )}
                                </div>
                            )}
                            <AnimatePresence mode="sync" initial={false}>
                                <MotionPane key={activeTab} label={tabLabel(activeTab)} className="w-full">
                                    {activeTab !== 'license' && <h3 className="mb-4 text-app-title font-semibold text-app-text">{tabLabel(activeTab)}</h3>}

                                {activeTab === 'general' && (
                                    <GeneralSettingsTab>

                            <section className="settings-group">
                                <h3 className="flex items-center gap-2"><Languages className="h-3.5 w-3.5" aria-hidden="true" />{t('settings.language_region')}</h3>
                                <SettingsRow icon={<Globe className="h-4 w-4" />} title={t('settings.app_language')} description={t('settings.choose_language')} control={(
                                    <select value={settings.language} onChange={event => updateSetting('language', event.target.value as LanguagePreference)} aria-label={t('settings.app_language')} className="settings-select">
                                        {LANGUAGES.map(lang => <option key={lang.code} value={lang.code}>{lang.nativeLabel}</option>)}
                                    </select>
                                )} />
                            </section>
                            <div className="settings-group p-4"><DesktopBehaviorSettings /></div>
                            <section className="settings-group">
                                <h3 className="flex items-center gap-2"><Zap className="h-3.5 w-3.5" aria-hidden="true" />{t('settings.performance_mode')}</h3>
                                <SettingsRow icon={<Zap className="h-4 w-4 text-app-text-secondary" />} title={t('settings.performance_mode')} description={t('settings.performance_mode_desc')} control={<SettingsToggle checked={settings.performanceMode} label={t('settings.performance_mode')} onChange={() => updateSetting('performanceMode', !settings.performanceMode)} />} />
                                <SettingsRow icon={<Monitor className="h-4 w-4 text-app-text-secondary" />} title={t('settings.linux_rendering_fix')} description={t('settings.linux_rendering_desc')} control={<SettingsToggle checked={settings.linuxRenderingFix} label={t('settings.linux_rendering_fix')} onChange={() => { updateSetting('linuxRenderingFix', !settings.linuxRenderingFix); toast.info(t('settings.restart_app_toast'), { duration: 5000 }); }} />} />
                            </section>
                            {/* Transfers Section */}
                            <section className="settings-group">
                                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-app-text-secondary">
                                    <Upload className="w-3.5 h-3.5" />
                                    {t('settings.transfers')}
                                </h3>

                                <SettingsRow
                                    title={t('settings.strict_upload_order')}
                                    description={t('settings.strict_upload_order_desc')}
                                    control={<SettingsToggle checked={settings.strictUploadOrder} label={t('settings.strict_upload_order')} onChange={() => updateSetting('strictUploadOrder', !settings.strictUploadOrder)} />}
                                />

                                {!settings.strictUploadOrder && (
                                    <SettingsRow
                                        icon={<Upload className="h-4 w-4 text-app-text-secondary" />}
                                        title={t('settings.concurrent_uploads')}
                                        description={t('settings.max_uploads_desc')}
                                        control={<SettingsStepper value={settings.maxConcurrentUploads} minimum={1} maximum={10} label={t('settings.concurrent_uploads')} onChange={value => updateSetting('maxConcurrentUploads', value)} />}
                                    />
                                )}

                                <SettingsRow
                                    icon={<Download className="h-4 w-4 text-app-text-secondary" />}
                                    title={t('settings.concurrent_downloads')}
                                    description={t('settings.max_downloads_desc')}
                                    control={<SettingsStepper value={settings.maxConcurrentDownloads} minimum={1} maximum={10} label={t('settings.concurrent_downloads')} onChange={value => updateSetting('maxConcurrentDownloads', value)} />}
                                />

                                <SettingsRow icon={<FolderArchive className="h-4 w-4 text-app-text-secondary" />} title={t('settings.zip_before_upload')} description={t('settings.zip_folders_desc')} control={<SettingsToggle checked={settings.zipFolders} label={t('settings.zip_before_upload')} onChange={() => updateSetting('zipFolders', !settings.zipFolders)} />} />

                                <SettingsRow
                                    icon={<Play className="h-4 w-4 text-app-text-secondary" />}
                                    title={t('settings.video_upload_default')}
                                    description={t('settings.video_upload_desc')}
                                    control={(
                                        <select
                                            value={settings.videoUploadMode}
                                            onChange={event => updateSetting('videoUploadMode', event.target.value as 'file' | 'media')}
                                            aria-label={t('settings.video_upload_default')}
                                            className="settings-select"
                                        >
                                            <option value="file">{t('settings.video_upload_file')}</option>
                                            <option value="media">{t('settings.video_upload_media')}</option>
                                        </select>
                                    )}
                                />

                                <SettingsRow icon={<Play className="h-4 w-4" />} title={t('settings.videoFilenameCaption')} description={t('settings.videoFilenameCaptionDesc')} control={<SettingsToggle checked={settings.videoFilenameCaption} label={t('settings.videoFilenameCaption')} onChange={() => updateSetting('videoFilenameCaption', !settings.videoFilenameCaption)} />} />
                            </section>
                            <section className="settings-group" aria-labelledby="general-folders-title">
                                <h3 id="general-folders-title" className="flex items-center gap-2">
                                    <Folder className="h-3.5 w-3.5" aria-hidden="true" />{t('common.folders')}
                                </h3>
                                <SettingsRow icon={<Tag className="h-4 w-4 text-app-text-secondary" />} title={t('common.hide_groups')} description={t('common.hide_groups_desc')} control={<SettingsToggle checked={settings.hideGroups} label={t('common.hide_groups')} onChange={() => updateSetting('hideGroups', !settings.hideGroups)} />} />
                                <SettingsRow
                                    title={t('settings.show_existing_folder_tip')}
                                    description={t('settings.show_existing_folder_tip_desc')}
                                    control={<SettingsToggle
                                        checked={settings.showExistingFolderTip}
                                        label={t('settings.show_existing_folder_tip')}
                                        onChange={() => updateSetting('showExistingFolderTip', !settings.showExistingFolderTip)}
                                    />}
                                />
                            </section>

                            {!showGeneralAdvanced && (
                                <button type="button" onClick={() => setActiveTab('advanced')} className="quiet-surface flex w-full items-center justify-between p-4 text-start hover:border-app-accent/30 hover:bg-app-hover"><span><strong className="block text-sm text-app-text">{i18n.t('ui_copy.advanced_settings')}</strong><span className="mt-1 block text-xs text-app-text-secondary">REST API, WebDAV, proxy, VPN, and network tuning</span></span><Gauge className="h-5 w-5 text-app-accent-text" /></button>
                            )}

                            {/* REST API Section */}
                            <section className={`${showGeneralAdvanced ? '' : 'hidden'} space-y-3`}>
                                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-app-text-secondary">
                                    <Globe className="w-3.5 h-3.5" />
                                    {t('settings.rest_api')}
                                </h3>

                                {/* Enable Toggle */}
                                <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                    <div className="flex items-center gap-2">
                                        <div className={`w-2 h-2 rounded-full ${apiSettings.running ? 'bg-app-success' : 'bg-app-text-tertiary'}`} />
                                        <div>
                                            <p className="text-sm text-app-text font-medium">{t('settings.enable_api_server')}</p>
                                            <p className="text-xs text-app-text-secondary">
                                                {apiSettings.running ? t('settings.api_running', { port: apiSettings.port }) : t('settings.api_stopped')}
                                            </p>
                                        </div>
                                    </div>
                                    <Switch
                                        checked={apiSettings.enabled}
                                        label={t('settings.enable_api_server')}
                                        onCheckedChange={handleApiToggle}
                                        disabled={apiLoading}
                                    />
                                </div>

                                {apiSettings.last_error && (
                                    <div className="rounded-lg border border-app-danger/30 bg-app-danger/10 p-3">
                                        <p className="text-xs font-medium text-app-text">{t('settings.webdav_last_error')}</p>
                                        <p className="mt-1 break-words font-mono text-[11px] text-app-text">{apiSettings.last_error}</p>
                                    </div>
                                )}

                                {/* Port */}
                                <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                    <div>
                                        <p className="text-sm text-app-text font-medium">{t('common.port')}</p>
                                        <p className="text-xs text-app-text-secondary">1024 - 65535</p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Input
                                            type="number"
                                            min="1024"
                                            max="65535"
                                            aria-label={t('common.port')}
                                            value={apiPort}
                                            onChange={e => setApiPort(e.target.value)}
                                            onBlur={handlePortApply}
                                            onKeyDown={e => { if (e.key === 'Enter') handlePortApply(); }}
                                            className="!w-20 text-center"
                                        />
                                    </div>
                                </div>

                                {/* API Key */}
                                <div className="p-3 rounded-lg bg-app-hover/50 space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <Key className="w-4 h-4 text-app-text-secondary" />
                                            <div>
                                                <p className="text-sm text-app-text font-medium">{t('settings.api_key')}</p>
                                                <p className="text-xs text-app-text-secondary">
                                                    {apiSettings.key_set ? t('settings.api_key_configured') : t('settings.api_key_unset')}
                                                </p>
                                            </div>
                                        </div>
                                        <Button
                                            variant="secondary"
                                            size="sm"
                                            onClick={handleGenerateKey}
                                            leadingIcon={<RefreshCw className="w-3 h-3" />}
                                            className="border-app-accent/30 text-app-accent-text"
                                        >
                                            {apiSettings.key_set ? t('settings.regenerate') : t('settings.generate')}
                                        </Button>
                                    </div>

                                    {/* One-time key reveal */}
                                    {generatedKey && (
                                        <div className="mt-2 rounded-lg border border-app-warning/25 bg-app-warning/10 p-2.5">
                                            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-app-text">
                                                {t('settings.api_copy_alert')}
                                            </p>
                                            <div className="flex items-center gap-2">
                                                <code className="flex-1 text-xs text-app-text font-mono bg-app-hover rounded px-2 py-1.5 overflow-x-auto select-all">
                                                    {generatedKey}
                                                </code>
                                                <IconButton
                                                    label="Copy to clipboard"
                                                    size="sm"
                                                    onClick={handleCopyKey}
                                                >
                                                    {keyCopied ? <Check className="h-4 w-4 text-app-success" /> : <Copy className="h-4 w-4" />}
                                                </IconButton>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <Button variant="secondary" size="sm" onClick={() => setAccessTransparency('rest')} leadingIcon={<Info className="h-3.5 w-3.5" aria-hidden="true" />} className="w-full text-app-accent-text">{t('access_copy.rest_open')}</Button>
                            </section>

                            {/* Storage Section */}
                            <section className="space-y-3">
                                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-app-text-secondary">
                                    <HardDrive className="w-3.5 h-3.5" />
                                    {t('settings.storage')}
                                </h3>

                                {/* Transcode Cache Size */}
                                <div className="p-3 rounded-lg bg-app-hover/50 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <HardDrive className="w-4 h-4 text-app-text-secondary" />
                                            <div>
                                                <p className="text-sm text-app-text font-medium">{t('settings.transcode_cache_limit')}</p>
                                                <p className="text-xs text-app-text-secondary">{t('settings.transcode_cache_desc')}</p>
                                            </div>
                                        </div>
                                        <span className="text-sm text-app-accent-text font-mono font-medium">{settings.transcodeCacheMaxGb} GB</span>
                                    </div>
                                    <input type="range" min="1" max="50" step="1" value={settings.transcodeCacheMaxGb}
                                        aria-label={t('settings.transcode_cache_limit')}
                                        onChange={e => {
                                            const gb = parseInt(e.target.value);
                                            updateSetting('transcodeCacheMaxGb', gb);
                                            invoke('cmd_set_transcode_cache_limit', { maxGb: gb }).catch(() => {});
                                        }}
                                        className="w-full h-1.5 rounded-full appearance-none bg-app-border accent-app-accent cursor-pointer" />
                                </div>

                                <div className="flex items-center justify-between gap-3 rounded-lg bg-app-hover/50 p-3">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <Database className="h-4 w-4 shrink-0 text-app-text-secondary" />
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium text-app-text">{t('common.offline_files')}</p>
                                            <p className="text-xs text-app-text-secondary">{t('settings.offline_cache_desc')}</p>
                                            <p className="mt-1 text-xs font-mono text-app-accent-text">
                                                {offlineCacheError
                                                    ? <span role="alert" className="text-app-danger">{t('settings.failed_prefix', { error: offlineCacheError })}</span>
                                                    : offlineCache
                                                    ? t('settings.offline_cache_usage', {
                                                        count: offlineCache.file_count,
                                                        used: formatBytes(offlineCache.total_bytes),
                                                        limit: formatBytes(offlineCache.max_bytes),
                                                    })
                                                    : t('common.loading')}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                        <IconButton
                                            label={t('settings.refresh_offline_cache')}
                                            size="sm"
                                            onClick={fetchOfflineCache}
                                            disabled={offlineCacheLoading}
                                        >
                                            <RefreshCw className={`h-3.5 w-3.5 ${offlineCacheLoading ? 'animate-spin' : ''}`} />
                                        </IconButton>
                                        <Button
                                            variant="danger"
                                            size="sm"
                                            disabled={offlineCacheLoading || !offlineCache || offlineCache.file_count === 0}
                                            onClick={async () => {
                                                const ok = await confirm({
                                                    title: t('settings.clear_offline_cache_title'),
                                                    message: t('settings.clear_offline_cache_desc'),
                                                    confirmText: t('settings.clear'),
                                                    variant: 'danger',
                                                });
                                                if (!ok || !mountedRef.current) return;
                                                setOfflineCacheLoading(true);
                                                try {
                                                    await invoke('cmd_clean_preview_cache');
                                                    clearImageMemoryCaches();
                                                    await fetchOfflineCache();
                                                    if (mountedRef.current) toast.success(t('settings.offline_cache_cleared'));
                                                } catch {
                                                    if (mountedRef.current) toast.error(t('settings.cache_clear_failed'));
                                                } finally {
                                                    if (mountedRef.current) setOfflineCacheLoading(false);
                                                }
                                            }}
                                        >
                                            {t('settings.clear')}
                                        </Button>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                    <div className="flex items-center gap-2">
                                        <Trash2 className="w-4 h-4 text-app-text-secondary" />
                                        <div>
                                            <p className="text-sm text-app-text font-medium">{t('settings.clear_local_cache')}</p>
                                            <p className="text-xs text-app-text-secondary">{t('settings.clear_local_cache_desc')}</p>
                                        </div>
                                    </div>
                                    <Button
                                        variant="danger"
                                        size="sm"
                                        disabled={clearing}
                                        onClick={async () => {
                                            const ok = await confirm({
                                                title: t('settings.clear_cache_title'),
                                                message: t('settings.clear_cache_desc'),
                                                confirmText: t('settings.clear'),
                                                variant: 'danger',
                                            });
                                            if (!ok || !mountedRef.current) return;
                                            setClearing(true);
                                            try {
                                                await invoke('cmd_clean_cache');
                                                clearImageMemoryCaches();
                                                await fetchOfflineCache();
                                                if (mountedRef.current) toast.success(t('settings.cache_cleared'));
                                            } catch {
                                                if (mountedRef.current) toast.error(t('settings.cache_clear_failed'));
                                            } finally {
                                                if (mountedRef.current) setClearing(false);
                                            }
                                        }}
                                    >
                                        {clearing ? t('settings.clearing') : t('settings.clear')}
                                    </Button>
                                </div>

                                {/* Transcode Cache */}
                                <div className="p-3 rounded-lg bg-app-hover/50 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <HardDrive className="w-4 h-4 text-app-text-secondary" />
                                            <div>
                                                <p className="text-sm text-app-text font-medium">{t('settings.transcode_cache')}</p>
                                                <p className="text-xs text-app-text-secondary">
                                                    {transcodeCache
                                                        ? `${(transcodeCache.total_bytes / 1048576).toFixed(1)} MB / ${(transcodeCache.max_bytes / 1073741824).toFixed(1)} GB${transcodeCache.scan_in_progress ? ' · Inspecting…' : ''}`
                                                        : cacheLoading
                                                            ? t('common.loading')
                                                            : cacheError
                                                                ? t('settings.failed_prefix', { error: cacheError })
                                                                : t('settings.no_transcoded_cached')}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <IconButton
                                                label={t('settings.refresh_links')}
                                                size="sm"
                                                onClick={() => void fetchTranscodeCache(true)}
                                                disabled={cacheLoading || transcodeCache?.scan_in_progress || clearingVariant !== null}
                                            >
                                                <RefreshCw className={`w-3 h-3 ${cacheLoading || transcodeCache?.scan_in_progress ? 'animate-spin' : ''}`} />
                                            </IconButton>
                                            <Button
                                                variant="danger"
                                                size="xs"
                                                disabled={cacheLoading || clearingVariant !== null || (!cacheError && (!transcodeCache || transcodeCache.entries.length === 0))}
                                                onClick={async () => {
                                                    const ok = await confirm({
                                                        title: t('settings.clear_transcode_title'),
                                                        message: t('settings.clear_transcode_message'),
                                                        confirmText: t('settings.clear_all'),
                                                        variant: 'danger',
                                                    });
                                                    if (!ok || !mountedRef.current) return;
                                                    setClearingVariant('__all__');
                                                    try {
                                                        const msg = await invoke<string>('cmd_clear_transcode_cache', {});
                                                        if (!mountedRef.current) return;
                                                        toast.success(msg);
                                                        await fetchTranscodeCache(true);
                                                    } catch (e) {
                                                        if (mountedRef.current) toast.error(t('settings.failed_prefix', { error: e }));
                                                    } finally {
                                                        if (mountedRef.current) setClearingVariant(null);
                                                    }
                                                }}
                                            >
                                                {clearingVariant === '__all__' ? t('settings.clearing') : t('settings.clear_all')}
                                            </Button>
                                        </div>
                                    </div>

                                    <FfmpegInstallNotice available={transcodeCapabilities?.available} />

                                    {/* Cache entries list */}
                                    {cacheLoading && !transcodeCache ? (
                                        <div className="flex items-center justify-center py-2" role="status" aria-label={t('common.loading')}>
                                            <RefreshCw className="w-3 h-3 text-app-text-secondary animate-spin" />
                                        </div>
                                    ) : cacheError ? (
                                        <div className="rounded-md border border-app-danger/30 bg-app-danger/10 p-2.5 text-center" role="alert">
                                            <p className="break-words text-[11px] text-app-text">{t('settings.failed_prefix', { error: cacheError })}</p>
                                            <Button variant="secondary" size="xs" onClick={() => void fetchTranscodeCache(true)} leadingIcon={<RefreshCw className="h-3 w-3" />} className="mt-2">
                                                {t('settings.retry_encryption_check')}
                                            </Button>
                                        </div>
                                    ) : transcodeCache && transcodeCache.entries.length > 0 ? (
                                        <div className="space-y-1.5 max-h-[200px] overflow-y-auto pe-1 custom-scrollbar">
                                            {/* Group HLS variants by file_key (exclude originals, which are cleared via per-file Clear or Clear All) */}
                                            {(() => {
                                                const grouped: Record<string, CacheEntry[]> = {};
                                                for (const e of transcodeCache.entries) {
                                                    // Skip original entries — they're cleared via per-file or Clear All only
                                                    if (e.quality === 'original') continue;
                                                    if (!grouped[e.file_key]) grouped[e.file_key] = [];
                                                    grouped[e.file_key].push(e);
                                                }
                                                return Object.entries(grouped).map(([fileKey, entries]) => (
                                                    <div key={fileKey} className="p-2 rounded bg-app-surface-sunken/50 border border-app-border-subtle">
                                                        <div className="flex items-center justify-between mb-1">
                                                            <span className="text-[10px] font-mono text-app-text-secondary truncate max-w-[180px]" title={fileKey}>
                                                                {fileKey}
                                                            </span>
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="xs"
                                                                disabled={clearingVariant !== null}
                                                                onClick={async () => {
                                                                    setClearingVariant(fileKey);
                                                                    try {
                                                                        const msg = await invoke<string>('cmd_clear_transcode_cache', { fileKey });
                                                                        if (!mountedRef.current) return;
                                                                        toast.success(msg);
                                                                        await fetchTranscodeCache();
                                                                    } catch (e) {
                                                                        if (mountedRef.current) toast.error(t('settings.failed_prefix', { error: e }));
                                                                    } finally {
                                                                        if (mountedRef.current) setClearingVariant(null);
                                                                    }
                                                                }}
                                                                className="h-auto px-2 py-0.5 text-badge text-app-danger hover:bg-app-danger/10 hover:text-app-danger"
                                                                title={t('settings.clear_variants_for', { key: fileKey })}
                                                            >
                                                                {clearingVariant === fileKey ? '...' : t('settings.clear')}
                                                            </Button>
                                                        </div>
                                                        <div className="flex flex-wrap gap-1">
                                                            {entries.map(e => (
                                                                <button
                                                                    type="button"
                                                                    key={`${e.file_key}:${e.quality}`}
                                                                    disabled={clearingVariant !== null}
                                                                    onClick={async () => {
                                                                        const variantKey = `${e.file_key}:${e.quality}`;
                                                                        setClearingVariant(variantKey);
                                                                        try {
                                                                            const msg = await invoke<string>('cmd_clear_transcode_cache', { fileKey: e.file_key, quality: e.quality });
                                                                            if (!mountedRef.current) return;
                                                                            toast.success(msg);
                                                                            await fetchTranscodeCache();
                                                                        } catch (err) {
                                                                            if (mountedRef.current) toast.error(t('settings.failed_prefix', { error: err }));
                                                                        } finally {
                                                                            if (mountedRef.current) setClearingVariant(null);
                                                                        }
                                                                    }}
                                                                    className={`quiet-control flex items-center gap-1 border px-2 py-0.5 text-badge font-medium ${
                                                                        e.playlist_exists
                                                                            ? 'border-app-success/20 bg-app-success/10 text-app-text hover:border-app-danger/30 hover:bg-app-danger/10'
                                                                            : 'border-app-warning/25 bg-app-warning/10 text-app-text'
                                                                    } disabled:opacity-45`}
                                                                    title={`${e.quality} — ${(e.size_bytes / 1048576).toFixed(2)} MB${e.playlist_exists ? ' (ready)' : ' (partial)'}`}
                                                                >
                                                                    {e.quality === 'original' ? t('settings.original') : e.quality}
                                                                    <span aria-hidden="true">{e.playlist_exists ? '✓' : '~'}</span>
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ));
                                            })()}
                                        </div>
                                    ) : transcodeCache && transcodeCache.entries.length === 0 ? (
                                        <p className="py-2 text-center text-[11px] text-app-text-tertiary">{t('settings.no_transcoded_cached')}</p>
                                    ) : null}
                                </div>
                            </section>

                            {/* Updates Section */}
                            <section className="space-y-3">
                                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-app-text-secondary">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    {t('settings.updates')}
                                </h3>

                                <div className="p-3 rounded-lg bg-app-hover/50 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <Download className="w-4 h-4 text-app-text-secondary" />
                                            <div>
                                                <p className="text-sm text-app-text font-medium">{t('settings.check_for_updates')}</p>
                                                <p className="text-xs text-app-text-secondary">
                                                    {updateVersion ? t('settings.update_available', { version: updateVersion }) : t('settings.check_updates_desc')}
                                                </p>
                                            </div>
                                        </div>
                                        {updateAvailable && !updateDownloading ? (
                                            <Button
                                                variant="primary"
                                                size="sm"
                                                onClick={handleInstallUpdate}
                                                leadingIcon={<Download className="w-3 h-3" />}
                                            >
                                                {managedByPackageManager ? t('files.open') : t('settings.update_restart')}
                                            </Button>
                                        ) : updateDownloading ? (
                                            <div className="flex items-center gap-2">
                                                <RefreshCw className="w-3.5 h-3.5 text-app-accent-text animate-spin" />
                                                <span className="text-xs text-app-accent-text font-mono">{updateProgress}%</span>
                                            </div>
                                        ) : (
                                            <Button
                                                variant="secondary"
                                                size="sm"
                                                onClick={handleCheckForUpdates}
                                                disabled={updateChecking}
                                                leadingIcon={<RefreshCw className={`w-3 h-3 ${updateChecking ? 'animate-spin' : ''}`} />}
                                                className="border-app-accent/30 text-app-accent-text"
                                            >
                                                {updateChecking ? t('settings.checking') : t('settings.check_now')}
                                            </Button>
                                        )}
                                    </div>
                                    {updateDownloading && (
                                        <Progress value={updateProgress} label={t('settings.check_for_updates')} />
                                    )}
                                </div>
                            </section>

                                    </GeneralSettingsTab>
                                )}

                                {activeTab === 'license' && <LicenseSettingsTab />}

                                {activeTab === 'privacy' && (
                                    <PrivacySettingsTab
                                        crashReportingEnabled={settings.crashReportingEnabled}
                                        onCrashReportingChange={() => setCrashReportingConsent(!settings.crashReportingEnabled)}
                                        settings={settings}
                                        onSettingsChange={updateSettings}
                                        onSettingsSyncEnabledChange={enabled => updateSetting('telegramSettingsSyncEnabled', enabled)}
                                    />
                                )}

                                {activeTab === 'advanced' && (
                                    <AdvancedSettingsTab
                                        onOpenApi={() => { setShowGeneralAdvanced(true); setActiveTab('general'); }}
                                        onOpenWebDav={() => setActiveTab('webdav')}
                                        onOpenProxy={() => setActiveTab('proxy')}
                                        onOpenVpn={() => setActiveTab('vpn')}
                                    />
                                )}

                                {activeTab === 'proxy' && (
                                    <ProxySettingsTab>
                                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-app-text-secondary">
                                    <Shield className="w-3.5 h-3.5" />
                                    {t('settings.proxy_config')}
                                </h3>

                                {/* Enable Proxy */}
                                <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                    <div className="flex items-center gap-2">
                                        <div className={`w-2.5 h-2.5 rounded-full ${
                                            !settings.proxyEnabled || !settings.proxyLiveStateEnabled
                                                ? 'bg-app-text-tertiary'
                                                : !proxyStatus
                                                    ? 'bg-app-warning animate-pulse'
                                                    : proxyStatus.reachable
                                                        ? 'bg-app-success'
                                                        : 'bg-app-danger'
                                        }`} />
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <p className="text-sm text-app-text font-medium">{t('common.enable_proxy')}</p>
                                                {settings.proxyEnabled && (
                                                    <span className="rounded border border-app-border-subtle bg-app-surface-sunken/40 px-1.5 py-0.5 font-mono text-[10px] text-app-text-secondary">
                                                        {!settings.proxyLiveStateEnabled
                                                            ? t('settings.proxy_status_off') || i18n.t("settings.off")
                                                            : !proxyStatus
                                                                ? t('settings.checking')
                                                                : proxyStatus.reachable
                                                                    ? `${t('settings.proxy_status_connected')} (${proxyStatus.latency_ms}ms)`
                                                                    : t('settings.proxy_status_unreachable')}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-app-text-secondary">{t('settings.enable_proxy_desc')}</p>
                                        </div>
                                    </div>
                                    <Switch
                                        checked={settings.proxyEnabled}
                                        label={t('common.enable_proxy')}
                                        onCheckedChange={() => updateSetting('proxyEnabled', !settings.proxyEnabled)}
                                    />
                                </div>

                                {/* Live Connection Monitoring */}
                                {settings.proxyEnabled && (
                                    <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                        <div>
                                            <p className="text-sm text-app-text font-medium">{t('settings.live_state')}</p>
                                            <p className="text-xs text-app-text-secondary">{t('settings.live_state_desc')}</p>
                                        </div>
                                        <Switch
                                            checked={settings.proxyLiveStateEnabled}
                                            label={t('settings.live_state')}
                                            onCheckedChange={() => updateSetting('proxyLiveStateEnabled', !settings.proxyLiveStateEnabled)}
                                        />
                                    </div>
                                )}

                                {/* Proxy Type */}
                                <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                    <div>
                                        <p className="text-sm text-app-text font-medium">{t('common.proxy_type')}</p>
                                        <p className="text-xs text-app-text-secondary">
                                            {settings.proxyType === 'socks5'
                                                ? t('settings.socks5_desc')
                                                : t('settings.http_bridge_desc')}
                                        </p>
                                    </div>
                                    <div className="relative">
                                        <select
                                            value={settings.proxyType}
                                            onChange={e => updateSetting('proxyType', e.target.value as 'socks5' | 'http' | 'https')}
                                            aria-label={t('common.proxy_type')}
                                            className="appearance-none bg-app-surface-raised border border-app-border rounded-md ps-3 pe-8 py-1.5 text-sm text-app-text focus:outline-none focus:border-app-accent/60 transition cursor-pointer"
                                        >
                                            <option value="socks5">SOCKS5</option>
                                            <option value="http">HTTP</option>
                                            <option value="https">HTTPS</option>
                                        </select>
                                        <ChevronDown className="w-4 h-4 text-app-text-secondary absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                    </div>
                                </div>

                                {/* Host */}
                                <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                    <div>
                                        <p className="text-sm text-app-text font-medium">{t('common.host')}</p>
                                        <p className="text-xs text-app-text-secondary">{t('settings.host_desc')}</p>
                                    </div>
                                    <Input
                                        type="text"
                                        placeholder="e.g. 127.0.0.1"
                                        value={settings.proxyHost}
                                        onChange={e => updateSetting('proxyHost', e.target.value)}
                                        className="!w-40 text-end"
                                    />
                                </div>

                                {/* Port */}
                                <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                    <div>
                                        <p className="text-sm text-app-text font-medium">{t('common.port')}</p>
                                        <p className="text-xs text-app-text-secondary">{t('settings.port_desc')}</p>
                                    </div>
                                    <Input
                                        type="number"
                                        min="1"
                                        max="65535"
                                        aria-label={t('common.port')}
                                        value={settings.proxyPort}
                                        onChange={e => updateSetting('proxyPort', Math.max(1, Math.min(65535, parseInt(e.target.value) || 1080)))}
                                        className="!w-20 text-center"
                                    />
                                </div>

                                {/* SOCKS5/HTTP auth fields */}
                                <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                    <div>
                                        <p className="text-sm text-app-text font-medium">{t('common.username')}</p>
                                        <p className="text-xs text-app-text-secondary">{t('settings.optional')}</p>
                                    </div>
                                    <Input
                                        type="text"
                                        placeholder={t('settings.optional')}
                                        value={settings.proxyUsername}
                                        onChange={e => updateSetting('proxyUsername', e.target.value)}
                                        className="!w-40 text-end"
                                    />
                                </div>
                                <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                    <div>
                                        <p className="text-sm text-app-text font-medium">{t('common.password')}</p>
                                        <p className="text-xs text-app-text-secondary">{t('settings.optional')}</p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Input
                                            type="password"
                                            placeholder={t('settings.optional')}
                                            value={settings.proxyPassword}
                                            onChange={e => updateSetting('proxyPassword', e.target.value)}
                                            className="!w-40 text-end"
                                        />
                                        <Button
                                            variant="secondary"
                                            size="xs"
                                            aria-label={`${t('settings.clear')} ${t('common.password')}`}
                                            title={`${t('settings.clear')} ${t('common.password')}`}
                                            disabled={clearingProxyPassword}
                                            onClick={async () => {
                                                setClearingProxyPassword(true);
                                                try {
                                                    await clearProxyPassword();
                                                    if (!mountedRef.current) return;
                                                    if (networkApplyFailed.proxy === 'legacy') {
                                                        // Clear the old endpoint's credential, then apply the user's current draft.
                                                        setNetworkRetry(value => value + 1);
                                                    } else {
                                                        updateSetting('proxyPassword', '');
                                                    }
                                                } catch (error) {
                                                    if (mountedRef.current) toast.error(userFacingError(error, t));
                                                } finally {
                                                    if (mountedRef.current) setClearingProxyPassword(false);
                                                }
                                            }}
                                            className="text-app-text-secondary hover:border-app-accent/50 hover:text-app-text"
                                        >
                                            {t('settings.clear')}
                                        </Button>
                                    </div>
                                </div>

                                {/* Info note */}
                                <div className="space-y-3 rounded-lg border border-app-warning/25 bg-app-warning/10 p-3">
                                    <p className="text-[11px] leading-relaxed text-app-text">
                                        {t('settings.proxy_reconnect_note')}
                                    </p>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            variant="secondary"
                                            size="sm"
                                            onClick={async () => {
                                                setReconnecting(true);
                                                try {
                                                    const ok = await invoke<boolean>('cmd_reconnect_with_network_settings');
                                                    if (!mountedRef.current) return;
                                                    if (ok) {
                                                        toast.success(t('settings.reconnect_success_toast'));
                                                    } else {
                                                        toast.error(t('settings.reconnect_failed_toast'));
                                                    }
                                                } catch (e) {
                                                    if (mountedRef.current) toast.error(t('settings.reconnect_failed_err_toast', { error: e }));
                                                } finally {
                                                    if (mountedRef.current) setReconnecting(false);
                                                }
                                            }}
                                            disabled={reconnecting}
                                            leadingIcon={reconnecting ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                                            className="border-app-accent/30 text-app-accent-text"
                                        >
                                            {reconnecting ? t('settings.reconnecting') : t('settings.reconnect_now')}
                                        </Button>
                                        <Button
                                            variant="secondary"
                                            size="sm"
                                            onClick={async () => {
                                                setIsTestingProxy(true);
                                                try {
                                                    const success = await invoke<boolean>('cmd_test_proxy_traffic');
                                                    if (!mountedRef.current) return;
                                                    if (success) {
                                                        toast.success(t('settings.proxy_test_success'));
                                                    } else {
                                                        toast.error(t('settings.proxy_test_failed'));
                                                    }
                                                } catch (e) {
                                                    if (mountedRef.current) toast.error(t('settings.failed_prefix', { error: e }));
                                                } finally {
                                                    if (mountedRef.current) setIsTestingProxy(false);
                                                }
                                            }}
                                            disabled={isTestingProxy || reconnecting || !settings.proxyEnabled}
                                            leadingIcon={isTestingProxy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                        >
                                            {isTestingProxy ? t('settings.proxy_testing') : t('settings.test_connection')}
                                        </Button>
                                    </div>
                                </div>
                            </ProxySettingsTab>
                        )}

                        {activeTab === 'vpn' && (
                                    <VpnSettingsTab>
                                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-app-text-secondary">
                                    <Zap className="w-3.5 h-3.5" />
                                    {t('settings.vpn_optimizer')}
                                    {latencyMs !== null && (
                                        <span className={`ms-auto rounded-full border px-1.5 py-0.5 font-mono text-[10px] text-app-text ${
                                            latencyMs < 0 ? 'border-app-danger/30 bg-app-danger/10' :
                                            latencyMs < 100 ? 'border-app-success/20 bg-app-success/10' :
                                            latencyMs < 300 ? 'border-app-warning/25 bg-app-warning/10' :
                                            'border-app-danger/30 bg-app-danger/10'
                                        }`}>
                                            <Activity className="w-3 h-3 inline me-0.5" />
                                            {latencyMs < 0 ? i18n.t("settings.offline") : `${latencyMs}ms`}
                                        </span>
                                    )}
                                </h3>

                                {/* Master Toggle */}
                                <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                    <div className="flex items-center gap-2">
                                        <div className={`w-2 h-2 rounded-full ${settings.vpnMode ? 'bg-app-success' : 'bg-app-text-tertiary'}`} />
                                        <div>
                                            <p className="text-sm text-app-text font-medium">{t('settings.vpn_mode')}</p>
                                            <p className="text-xs text-app-text-secondary">{t('settings.vpn_mode_desc')}</p>
                                        </div>
                                    </div>
                                    <Switch
                                        checked={settings.vpnMode}
                                        label={t('settings.vpn_mode')}
                                        onCheckedChange={() => updateSetting('vpnMode', !settings.vpnMode)}
                                    />
                                </div>

                                <BandwidthSettings />

                                {settings.vpnMode && (<>
                                    {/* Timeout Multiplier */}
                                    <div className="p-3 rounded-lg bg-app-hover/50 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <p className="text-sm text-app-text font-medium">{t('settings.timeout_multiplier')}</p>
                                                <p className="text-xs text-app-text-secondary">{t('settings.timeout_multiplier_desc')}</p>
                                            </div>
                                            <span className="text-sm text-app-accent-text font-mono font-medium">{settings.timeoutMultiplier}×</span>
                                        </div>
                                        <input type="range" min="1" max="5" step="1" value={settings.timeoutMultiplier}
                                            aria-label={t('settings.timeout_multiplier')}
                                            onChange={e => updateSetting('timeoutMultiplier', parseInt(e.target.value))}
                                            className="w-full h-1.5 rounded-full appearance-none bg-app-border accent-app-accent cursor-pointer" />
                                    </div>

                                    {/* Retry Attempts */}
                                    <div className="p-3 rounded-lg bg-app-hover/50 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <p className="text-sm text-app-text font-medium">{t('settings.retry_attempts')}</p>
                                                <p className="text-xs text-app-text-secondary">{t('settings.retry_attempts_desc')}</p>
                                            </div>
                                            <span className="text-sm text-app-accent-text font-mono font-medium">{settings.retryAttempts}</span>
                                        </div>
                                        <input type="range" min="0" max="5" step="1" value={settings.retryAttempts}
                                            aria-label={t('settings.retry_attempts')}
                                            onChange={e => updateSetting('retryAttempts', parseInt(e.target.value))}
                                            className="w-full h-1.5 rounded-full appearance-none bg-app-border accent-app-accent cursor-pointer" />
                                    </div>

                                    {/* Backoff Settings */}
                                    <div className="p-3 rounded-lg bg-app-hover/50 space-y-2">
                                        <p className="text-sm text-app-text font-medium">{t('settings.retry_backoff')}</p>
                                        <div className="flex items-center justify-between">
                                            <p className="text-xs text-app-text-secondary">{t('settings.base_delay')}</p>
                                            <span className="text-xs text-app-accent-text font-mono">{settings.retryBaseBackoffSec}s</span>
                                        </div>
                                        <input type="range" min="0.5" max="5" step="0.5" value={settings.retryBaseBackoffSec}
                                            aria-label={t('settings.base_delay')}
                                            onChange={e => updateSetting('retryBaseBackoffSec', parseFloat(e.target.value))}
                                            className="w-full h-1.5 rounded-full appearance-none bg-app-border accent-app-accent cursor-pointer" />
                                        <div className="flex items-center justify-between">
                                            <p className="text-xs text-app-text-secondary">{t('settings.max_delay')}</p>
                                            <span className="text-xs text-app-accent-text font-mono">{settings.retryMaxBackoffSec}s</span>
                                        </div>
                                        <input type="range" min="8" max="60" step="2" value={settings.retryMaxBackoffSec}
                                            aria-label={t('settings.max_delay')}
                                            onChange={e => updateSetting('retryMaxBackoffSec', parseInt(e.target.value))}
                                            className="w-full h-1.5 rounded-full appearance-none bg-app-border accent-app-accent cursor-pointer" />
                                    </div>

                                    {/* Preferred DC */}
                                    <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                        <div>
                                            <p className="text-sm text-app-text font-medium">{t('settings.preferred_dc')}</p>
                                            <p className="text-xs text-app-text-secondary">{t('settings.preferred_dc_desc')}</p>
                                        </div>
                                        <div className="relative">
                                            <select
                                                value={settings.preferredDC}
                                                onChange={e => updateSetting('preferredDC', e.target.value as typeof settings.preferredDC)}
                                                aria-label={t('settings.preferred_dc')}
                                                className="appearance-none bg-app-surface-raised border border-app-border rounded-md ps-3 pe-8 py-1.5 text-sm text-app-text focus:outline-none focus:border-app-accent/60 transition cursor-pointer"
                                            >
                                                <option value="auto">{t('settings.auto')}</option>
                                                <option value="dc1">DC 1</option>
                                                <option value="dc2">DC 2</option>
                                                <option value="dc3">DC 3</option>
                                                <option value="dc4">DC 4</option>
                                                <option value="dc5">DC 5</option>
                                            </select>
                                            <ChevronDown className="w-4 h-4 text-app-text-secondary absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                        </div>
                                    </div>

                                    {/* DC Fallback Attempts */}
                                    <div className="p-3 rounded-lg bg-app-hover/50 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <p className="text-sm text-app-text font-medium">{t('settings.dc_fallback_attempts')}</p>
                                                <p className="text-xs text-app-text-secondary">{t('settings.dc_fallback_desc')}</p>
                                            </div>
                                            <span className="text-sm text-app-accent-text font-mono font-medium">{settings.dcFallbackAttempts}</span>
                                        </div>
                                        <input type="range" min="1" max="4" step="1" value={settings.dcFallbackAttempts}
                                            aria-label={t('settings.dc_fallback_attempts')}
                                            onChange={e => updateSetting('dcFallbackAttempts', parseInt(e.target.value))}
                                            className="w-full h-1.5 rounded-full appearance-none bg-app-border accent-app-accent cursor-pointer" />
                                    </div>

                                    {/* Flood Wait */}
                                    <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                        <div>
                                            <p className="text-sm text-app-text font-medium">{t('settings.respect_flood')}</p>
                                            <p className="text-xs text-app-text-secondary">{t('settings.respect_flood_desc')}</p>
                                        </div>
                                        <Switch
                                            checked={settings.floodWaitRespect}
                                            label={t('settings.respect_flood')}
                                            onCheckedChange={() => updateSetting('floodWaitRespect', !settings.floodWaitRespect)}
                                        />
                                    </div>

                                    {/* Chunk Size */}
                                    <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                        <div>
                                            <p className="text-sm text-app-text font-medium">{t('settings.transfer_chunk_size')}</p>
                                            <p className="text-xs text-app-text-secondary">{t('settings.chunk_size_desc')}</p>
                                        </div>
                                        <div className="relative">
                                            <select
                                                value={settings.chunkSizeKb}
                                                onChange={e => updateSetting('chunkSizeKb', parseInt(e.target.value))}
                                                aria-label={t('settings.transfer_chunk_size')}
                                                className="appearance-none bg-app-surface-raised border border-app-border rounded-md ps-3 pe-8 py-1.5 text-sm text-app-text focus:outline-none focus:border-app-accent/60 transition cursor-pointer"
                                            >
                                                <option value={128}>128 KB</option>
                                                <option value={256}>256 KB</option>
                                                <option value={512}>512 KB</option>
                                            </select>
                                            <ChevronDown className="w-4 h-4 text-app-text-secondary absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                        </div>
                                    </div>

                                    {/* Keep-Alive */}
                                    <div className="p-3 rounded-lg bg-app-hover/50 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <p className="text-sm text-app-text font-medium">{t('settings.keep_alive')}</p>
                                                <p className="text-xs text-app-text-secondary">{t('settings.keep_alive_desc')}</p>
                                            </div>
                                            <span className="text-sm text-app-accent-text font-mono font-medium">
                                                {settings.keepAliveIntervalSec === 0 ? t('settings.off') : `${settings.keepAliveIntervalSec}s`}
                                            </span>
                                        </div>
                                        <input type="range" min="0" max="120" step="15" value={settings.keepAliveIntervalSec}
                                            aria-label={t('settings.keep_alive')}
                                            onChange={e => updateSetting('keepAliveIntervalSec', parseInt(e.target.value))}
                                            className="w-full h-1.5 rounded-full appearance-none bg-app-border accent-app-accent cursor-pointer" />
                                    </div>

                                    {/* Archive Size Limit */}
                                    <div className="p-3 rounded-lg bg-app-hover/50 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <p className="text-sm text-app-text font-medium">{t('settings.bulk_archive_limit')}</p>
                                                <p className="text-xs text-app-text-secondary">{t('settings.bulk_archive_desc')}</p>
                                            </div>
                                            <span className="text-sm text-app-accent-text font-mono font-medium">
                                                {settings.archiveMaxBytes === 0 ? t('settings.unlimited') : `${settings.archiveMaxBytes} MiB`}
                                            </span>
                                        </div>
                                        <input type="range" min="0" max="2048" step="64" value={settings.archiveMaxBytes}
                                            aria-label={t('settings.bulk_archive_limit')}
                                            onChange={e => updateSetting('archiveMaxBytes', parseInt(e.target.value))}
                                            className="w-full h-1.5 rounded-full appearance-none bg-app-border accent-app-accent cursor-pointer" />
                                    </div>

                                    {/* VPN detection status (the diagnostic runs when this tab opens). */}
                                    <div className="flex items-center justify-between p-3 rounded-lg bg-app-hover/50">
                                        <div className="flex items-center gap-2">
                                            <Wifi className="w-4 h-4 text-app-text-secondary" />
                                            <div>
                                                <p className="text-sm text-app-text font-medium">{t('settings.auto_detect_vpn')}</p>
                                                <p className="text-xs text-app-text-secondary">
                                                    {vpnDetected === true ? t('settings.vpn_detected') : vpnDetected === false ? t('settings.no_vpn_detected') : t('settings.checking')}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </>)}
                                    </VpnSettingsTab>
                                )}

                                {activeTab === 'webdav' && (
                                    <WebDavSettingsTab>
                                        <div className="flex items-start gap-3 rounded-lg border border-app-accent/20 bg-app-accent/5 p-3">
                                            <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-app-accent-text" />
                                            <div>
                                                <h3 className="text-sm font-semibold text-app-text">{t('settings.webdav_title')}</h3>
                                                <p className="mt-1 text-xs leading-relaxed text-app-text-secondary">{t('settings.webdav_description')}</p>
                                                <p className="mt-1 text-[11px] text-app-accent-text">{t('settings.webdav_local_only')}</p>
                                                <p className="mt-2 text-xs leading-relaxed text-app-text-secondary"><strong className="text-app-text">Use WebDAV, not SMB.</strong> Connect with the complete generated <code>/dav/&lt;token&gt;/</code> URL. Finder's Guest/anonymous login has no token and will show an empty location; no guest account is created.</p>
                                            </div>
                                        </div>
                                        <Button variant="secondary" size="sm" onClick={() => setAccessTransparency('webdav')} leadingIcon={<Info className="h-3.5 w-3.5" aria-hidden="true" />} className="w-full text-app-accent-text">{t('access_copy.webdav_open')}</Button>

                                        {!webDavSettings.supported ? (
                                            <div className="rounded-lg border border-app-warning/25 bg-app-warning/10 p-4 text-sm text-app-text">
                                                {t('settings.webdav_mobile_unavailable')}
                                            </div>
                                        ) : (
                                            <>
                                                <div className="flex items-center justify-between rounded-lg bg-app-hover/50 p-3">
                                                    <div className="flex items-center gap-2">
                                                        <div className={`h-2.5 w-2.5 rounded-full ${
                                                            webDavSettings.running
                                                                ? 'bg-app-success'
                                                                : webDavSettings.enabled
                                                                    ? 'animate-pulse bg-app-warning'
                                                                    : 'bg-app-text-tertiary'
                                                        }`} />
                                                        <div>
                                                            <p className="text-sm font-medium text-app-text">{t('settings.enable_webdav')}</p>
                                                            <p className="text-xs text-app-text-secondary">
                                                                {webDavSettings.running
                                                                    ? t('settings.api_running', { port: webDavSettings.port })
                                                                    : t('settings.webdav_stopped')}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <Switch
                                                        checked={webDavSettings.enabled}
                                                        onCheckedChange={handleWebDavToggle}
                                                        disabled={webDavLoading || webDavGenerating}
                                                        label={t('settings.enable_webdav')}
                                                    />
                                                </div>

                                                <div className="flex items-center justify-between rounded-lg bg-app-hover/50 p-3">
                                                    <div>
                                                        <p className="text-sm font-medium text-app-text">{t('common.port')}</p>
                                                        <p className="text-xs text-app-text-secondary">{t('settings.webdav_port_desc')}</p>
                                                    </div>
                                                    <Input
                                                        type="number"
                                                        inputMode="numeric"
                                                        min="1024"
                                                        max="65535"
                                                        value={webDavPort}
                                                        onChange={event => setWebDavPort(event.target.value)}
                                                        onBlur={handleWebDavPortApply}
                                                        onKeyDown={event => {
                                                            if (event.key === 'Enter') {
                                                                event.currentTarget.blur();
                                                            }
                                                        }}
                                                        disabled={webDavLoading || webDavGenerating}
                                                        aria-label={t('common.port')}
                                                        className="!w-24 text-center font-mono"
                                                    />
                                                </div>

                                                <div className="flex items-center justify-between rounded-lg bg-app-hover/50 p-3">
                                                    <div className="max-w-[75%]">
                                                        <p className="text-sm font-medium text-app-text">{t('settings.webdav_allow_changes')}</p>
                                                        <p className="text-xs text-app-text-secondary">{t('settings.webdav_allow_changes_desc')}</p>
                                                    </div>
                                                    <Switch
                                                        checked={webDavSettings.write_enabled}
                                                        onCheckedChange={handleWebDavWriteToggle}
                                                        disabled={webDavLoading || webDavGenerating}
                                                        label={t('settings.webdav_allow_changes')}
                                                    />
                                                </div>

                                                <div className="space-y-3 rounded-lg bg-app-hover/50 p-3">
                                                    <div className="flex items-center justify-between gap-3">
                                                        <div className="flex min-w-0 items-center gap-2">
                                                            <Key className="h-4 w-4 shrink-0 text-app-text-secondary" />
                                                            <div className="min-w-0">
                                                                <p className="text-sm font-medium text-app-text">{t('settings.webdav_connection_link')}</p>
                                                                <p className="text-xs text-app-text-secondary">
                                                                    {webDavSettings.token_set
                                                                        ? t('settings.webdav_link_configured')
                                                                        : t('settings.webdav_link_unset')}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <Button
                                                            variant="secondary"
                                                            size="sm"
                                                            onClick={() => void generateWebDavLink(true)}
                                                            disabled={webDavLoading || webDavGenerating}
                                                            leadingIcon={<RefreshCw className={`h-3 w-3 ${webDavGenerating ? 'animate-spin' : ''}`} />}
                                                            className="border-app-accent/30 text-app-accent-text"
                                                        >
                                                            {webDavSettings.token_set ? t('settings.regenerate') : t('settings.generate')}
                                                        </Button>
                                                    </div>

                                                    {generatedWebDavUrl && (
                                                        <div className="rounded-lg border border-app-warning/25 bg-app-warning/10 p-2.5">
                                                            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-app-text">
                                                                {t('settings.webdav_copy_alert')}
                                                            </p>
                                                            <div className="flex items-center gap-2">
                                                                <code className="min-w-0 flex-1 select-all overflow-x-auto rounded bg-app-hover px-2 py-1.5 font-mono text-xs text-app-text">
                                                                    {generatedWebDavUrl}
                                                                </code>
                                                                <IconButton
                                                                    label={t('settings.webdav_connection_link')}
                                                                    size="sm"
                                                                    onClick={handleCopyWebDavUrl}
                                                                >
                                                                    {webDavUrlCopied
                                                                        ? <Check className="h-4 w-4 text-app-success" />
                                                                        : <Copy className="h-4 w-4" />}
                                                                </IconButton>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="flex items-center gap-2 text-[11px] text-app-text-secondary">
                                                    {(webDavLoading || webDavGenerating) && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                                    <span>{webDavSettings.write_enabled ? t('settings.webdav_changes_enabled') : t('settings.webdav_read_only')}</span>
                                                </div>

                                                {webDavSettings.last_error && (
                                                    <div className="rounded-lg border border-app-danger/30 bg-app-danger/10 p-3">
                                                        <p className="text-xs font-medium text-app-text">{t('settings.webdav_last_error')}</p>
                                                        <p className="mt-1 break-words font-mono text-[11px] text-app-text">{webDavSettings.last_error}</p>
                                                    </div>
                                                )}
                                            </>
                                        )}
                                    </WebDavSettingsTab>
                                )}

                                {activeTab === 'encryption' && <EncryptionSettingsTab />}

                                {activeTab === 'sharing' && (
                                    <SharingSettingsTab>
                                        <div className="flex items-center justify-between">
                                            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-app-text-secondary">
                                                <Link className="w-3.5 h-3.5 text-app-accent-text" />
                                                {t('settings.shared_links', { count: shares.length })}
                                            </h3>
                                            <IconButton
                                                label={t('settings.refresh_links')}
                                                size="xs"
                                                onClick={fetchShares}
                                            >
                                                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                                            </IconButton>
                                        </div>

                                        <div className="bg-app-hover/30 border border-app-border-subtle rounded-lg p-3 space-y-2">
                                            <div className="text-[11px] font-semibold text-app-text flex items-center gap-1">🌐 {t('settings.ip_override')}</div>
                                            <Input
                                                type="text"
                                                placeholder="e.g. 100.115.22.45 or my-pc:14201"
                                                value={globalDomain}
                                                onChange={(e) => setGlobalDomain(e.target.value)}
                                            />
                                            <p className="text-[10px] text-app-text-secondary">
                                                {t('settings.ip_override_desc')}
                                            </p>
                                        </div>

                                        {shares.length === 0 ? (
                                            <div className="py-8 text-center space-y-2">
                                                <Link className="mx-auto h-8 w-8 text-app-text-tertiary" />
                                                <p className="text-sm font-medium text-app-text">{t('settings.no_active_links')}</p>
                                                <p className="text-xs text-app-text-secondary">{t('settings.no_active_links_desc')}</p>
                                            </div>
                                        ) : (
                                            <div className="space-y-2 max-h-[300px] overflow-y-auto pe-1 custom-scrollbar">
                                                {shares.map((share) => {
                                                    const isExpired = share.expires_at ? (share.expires_at < Math.floor(Date.now() / 1000)) : false;
                                                    return (
                                                        <div key={share.id} className="p-3 rounded-lg bg-app-hover/40 border border-app-border-subtle flex flex-col gap-2 relative">
                                                              <div className="flex justify-between items-start gap-4">
                                                                <div className="min-w-0 flex-1">
                                                                    <div className="text-xs font-semibold text-app-text truncate" title={share.file_name}>
                                                                        {share.file_name}
                                                                    </div>
                                                                    <div className="flex gap-2 items-center mt-1 flex-wrap text-[10px]">
                                                                        <span className="text-app-text-secondary">
                                                                            {new Date(share.created_at * 1000).toLocaleDateString()}
                                                                        </span>
                                                                        <span className="w-1 h-1 rounded-full bg-app-border" />
                                                                        {share.has_password ? (
                                                                            <span className="flex items-center gap-0.5 rounded border border-app-success/20 bg-app-success/10 px-1.5 py-0.5 font-medium text-app-text">
                                                                                <Key className="w-2.5 h-2.5" /> {t('settings.protected')}
                                                                            </span>
                                                                        ) : (
                                                                            <span className="rounded border border-app-accent/30 bg-app-surface px-1.5 py-0.5 font-medium text-app-accent-text">{t('settings.public')}</span>
                                                                        )}
                                                                        <span className="w-1 h-1 rounded-full bg-app-border" />
                                                                        {share.expires_at ? (
                                                                            isExpired ? (
                                                                                <span className="rounded border border-app-danger/30 bg-app-danger/10 px-1.5 py-0.5 font-medium text-app-text">{t('settings.expired')}</span>
                                                                            ) : (
                                                                                <span className="rounded border border-app-warning/25 bg-app-warning/10 px-1.5 py-0.5 font-medium text-app-text">
                                                                                    {t('settings.expires_at', { date: new Date(share.expires_at * 1000).toLocaleDateString() })}
                                                                                </span>
                                                                            )
                                                                        ) : (
                                                                            <span className="rounded border border-app-border-subtle bg-app-surface px-1.5 py-0.5 font-medium text-app-text">{t('settings.never_expires')}</span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                                
                                                                <div className="flex gap-1">
                                                                    <IconButton
                                                                        label={t('settings.copy_share_link')}
                                                                        size="xs"
                                                                        onClick={() => handleCopyShare(share.id)}
                                                                        className={
                                                                            copiedId === share.id
                                                                                ? '!border-app-success/30 bg-app-success/10 !text-app-text'
                                                                                : '!border-app-border bg-app-surface !text-app-text hover:bg-app-hover'
                                                                        }
                                                                    >
                                                                        {copiedId === share.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                                                    </IconButton>
                                                                    <IconButton
                                                                        label={t('settings.revoke_link')}
                                                                        size="xs"
                                                                        tone="danger"
                                                                        onClick={() => handleRevokeShare(share.id)}
                                                                        className="!border-app-border bg-app-surface hover:!border-app-danger/30"
                                                                    >
                                                                        <Trash2 className="w-3.5 h-3.5" />
                                                                    </IconButton>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </SharingSettingsTab>
                                )}
                                {activeTab === 'themes' && <ThemeSettingsTab />}
                                {activeTab === 'sync' && <SyncSettingsPanel />}
                                {activeTab === 'about' && (
                                    <AboutSettingsTab
                                        appVersion={appVersion}
                                        diagnosticsLoading={diagLoading}
                                        t={t}
                                        onCopyDiagnostics={async () => {
                                            setDiagLoading(true);
                                            try {
                                                const diagnostics = await invoke<string>('cmd_get_system_diagnostics');
                                                await navigator.clipboard.writeText(diagnostics);
                                                if (mountedRef.current) toast.success(t('settings.diagnostics_copied'));
                                            } catch (error) {
                                                if (mountedRef.current) toast.error(t('settings.failed_prefix', { error }));
                                            } finally {
                                                if (mountedRef.current) setDiagLoading(false);
                                            }
                                        }}
                                    />
                                )}
                                </MotionPane>
                            </AnimatePresence>
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-app-border-subtle px-4 py-3 sm:px-6">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={resetSettings}
                            leadingIcon={<RotateCcw className="w-3.5 h-3.5" />}
                            className="hover:bg-app-danger/10 hover:text-app-danger"
                        >
                            {t('settings.reset_defaults')}
                        </Button>
                        <span role="status" className="flex items-center gap-1.5 text-metadata text-app-text-secondary">
                            {persistenceStatus === 'saved' && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                            {t(persistenceStatus === 'saved' ? 'settings.saved' : persistenceStatus === 'saving' ? 'settings.saving' : persistenceStatus === 'error' ? 'common.operation_failed' : 'common.loading')}
                        </span>
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={onClose}
                            className="px-4"
                        >
                            {t('settings.done')}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
            {isOpen && accessTransparency && <AccessTransparencyDialog service={accessTransparency} onClose={() => setAccessTransparency(null)} />}
        </>
    );
}
