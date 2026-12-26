import { useEffect, useRef, useState, type RefObject } from 'react';
import { Command, defaultFilter } from 'cmdk';
import {
    Bug,
    CalendarClock,
    Clock3,
    Copy,
    Database,
    Files,
    FileWarning,
    Folder,
    FolderPlus,
    FolderSync,
    Gauge,
    Globe,
    HardDrive,
    HelpCircle,
    Info,
    Key,
    Keyboard,
    LayoutGrid,
    Link,
    List,
    Moon,
    Network,
    Palette,
    PanelLeftClose,
    PanelLeftOpen,
    Pin,
    RefreshCw,
    Search,
    Server,
    Settings,
    Shield,
    Star,
    Sun,
    UploadCloud,
    X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../context/ThemeContext';
import type { SmartView, TelegramFolder } from '../../../types';
import { Dialog, DialogContent, DialogDescription, DialogTitle, IconButton } from '../../ui';
import type { SettingsTab } from './SettingsModal';

interface CommandPaletteProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    returnFocusRef?: RefObject<HTMLElement | null>;
    folders: TelegramFolder[];
    viewMode: 'grid' | 'list';
    sidebarCollapsed: boolean;
    hasTransfers: boolean;
    supporterAdFree: boolean;
    onSelectFolder: (folderId: number | null) => void;
    onSelectSmartView: (view: SmartView) => void;
    onOpenWorkspace: () => void;
    onOpenTransfers: () => void;
    onFocusSearch: () => void;
    onUpload: () => void;
    onRemoteUpload: () => void;
    onCreateFolder: () => void;
    onSync: () => void;
    onToggleViewMode: () => void;
    onToggleSidebar: () => void;
    onOpenSettings: (tab: SettingsTab) => void;
    onShowShortcuts: () => void;
    onShowHelp: () => void;
}

const commandFilter = (value: string, search: string, keywords?: string[]) => {
    const separatorIndex = value.indexOf('::');
    const searchableValue = separatorIndex >= 0 ? value.slice(separatorIndex + 2) : value;
    return defaultFilter(searchableValue, search, keywords);
};

const itemClassName =
    'flex cursor-pointer select-none items-center gap-2.5 rounded-control px-2.5 py-2 text-start text-ui text-app-text-secondary transition-colors data-[selected=true]:bg-app-selected data-[selected=true]:text-app-text data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-45';
const itemIconClassName = 'h-4 w-4 shrink-0 text-app-text-tertiary';
const groupClassName =
    '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-badge [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-app-text-tertiary';

export function CommandPalette({
    open,
    onOpenChange,
    returnFocusRef,
    folders,
    viewMode,
    sidebarCollapsed,
    hasTransfers,
    supporterAdFree,
    onSelectFolder,
    onSelectSmartView,
    onOpenWorkspace,
    onOpenTransfers,
    onFocusSearch,
    onUpload,
    onRemoteUpload,
    onCreateFolder,
    onSync,
    onToggleViewMode,
    onToggleSidebar,
    onOpenSettings,
    onShowShortcuts,
    onShowHelp,
}: CommandPaletteProps) {
    const { t } = useTranslation();
    const { theme, toggleTheme, customThemes, activeCustomThemeId } = useTheme();
    const activeCustomTheme = activeCustomThemeId
        ? customThemes.find((entry) => entry.id === activeCustomThemeId)
        : undefined;
    const effectiveTheme = activeCustomTheme ? (activeCustomTheme.isDark ? 'dark' : 'light') : theme;

    const [search, setSearch] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);
    const skipReturnFocusRef = useRef(false);
    const pendingFocusSearchRef = useRef(false);
    const onFocusSearchRef = useRef(onFocusSearch);
    onFocusSearchRef.current = onFocusSearch;

    useEffect(() => {
        if (open) {
            setSearch('');
            skipReturnFocusRef.current = false;
            pendingFocusSearchRef.current = false;
            return undefined;
        }
        if (!pendingFocusSearchRef.current) return undefined;
        pendingFocusSearchRef.current = false;
        const frameId = window.requestAnimationFrame(() => {
            onFocusSearchRef.current();
        });
        return () => window.cancelAnimationFrame(frameId);
    }, [open]);

    const runCommand = (action: () => void, skipReturnFocus = false) => {
        skipReturnFocusRef.current = skipReturnFocus;
        onOpenChange(false);
        action();
    };

    const smartViews = [
        { view: 'recents', Icon: Clock3, label: t('common.recents') },
        { view: 'favorites', Icon: Star, label: t('common.favorites') },
        { view: 'pinned', Icon: Pin, label: t('common.pinned') },
        { view: 'offline', Icon: Database, label: t('common.offline_files') },
        { view: 'large', Icon: FileWarning, label: t('common.large_files') },
        { view: 'old', Icon: CalendarClock, label: t('common.old_files') },
        { view: 'duplicates', Icon: Copy, label: t('common.duplicates') },
    ] as const satisfies ReadonlyArray<{ view: SmartView; Icon: typeof Clock3; label: string }>;

    const settingsItems = [
        {
            tab: 'general',
            Icon: Settings,
            label: t('common.preferences'),
            keywords: [t('settings.title'), t('settings.tab_general')],
        },
        {
            tab: 'themes',
            Icon: Palette,
            label: t('settings.tab_themes'),
            keywords: [t('settings.title')],
        },
        {
            tab: 'privacy',
            Icon: Bug,
            label: t('settings.tab_privacy'),
            keywords: [t('settings.title')],
        },
        {
            tab: 'encryption',
            Icon: Shield,
            label: t('settings.tab_encryption'),
            keywords: [t('settings.title')],
        },
        {
            tab: 'sync',
            Icon: FolderSync,
            label: t('settings.tab_sync'),
            keywords: [t('settings.title')],
        },
        {
            tab: 'sharing',
            Icon: Link,
            label: t('settings.tab_sharing'),
            keywords: [t('settings.title')],
        },
        {
            tab: 'advanced',
            Icon: Gauge,
            label: t('settings.tab_advanced'),
            keywords: [t('settings.title')],
        },
        {
            tab: 'webdav',
            Icon: Server,
            label: t('settings.tab_webdav'),
            keywords: [t('settings.title')],
        },
        {
            tab: 'proxy',
            Icon: Globe,
            label: t('settings.tab_proxy'),
            keywords: [t('settings.title')],
        },
        {
            tab: 'vpn',
            Icon: Network,
            label: t('settings.tab_vpn'),
            keywords: [t('settings.title')],
        },
        {
            tab: 'license',
            Icon: Key,
            label: t(supporterAdFree ? 'supporter_license.purchased_title' : 'supporter_license.nav_title'),
            keywords: [t('settings.title')],
        },
        {
            tab: 'about',
            Icon: Info,
            label: t('settings.tab_about'),
            keywords: [t('settings.title')],
        },
    ] as const satisfies ReadonlyArray<{ tab: SettingsTab; Icon: typeof Settings; label: string; keywords: string[] }>;

    const savedMessagesLabel = t('common.saved_messages');
    const workspaceTitle = t('workspace.title');
    const transfersLabel = t('common.transfers');
    const searchPlaceholder = t('common.search_placeholder');
    const uploadLabel = t('common.upload');
    const remoteUploadLabel = t('files.remote_upload');
    const createFolderLabel = t('common.create_folder');
    const syncLabel = t('common.sync');
    const viewModeLabel = viewMode === 'grid' ? t('files.switch_list') : t('files.switch_grid');
    const themeLabel = effectiveTheme === 'dark' ? t('common.light_mode') : t('common.dark_mode');
    const sidebarLabel = sidebarCollapsed ? t('common.expand_sidebar') : t('common.collapse_sidebar');
    const shortcutsLabel = t('ui_copy.keyboard_shortcuts');
    const helpLabel = t('ui_copy.help_faq');

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                data-command-palette=""
                zIndexClassName="z-[240]"
                viewportClassName="items-start pt-[min(14vh,7rem)]"
                className="!max-w-[560px] overflow-hidden !p-0"
                initialFocus={inputRef}
                finalFocus={() => {
                    const skip = skipReturnFocusRef.current;
                    skipReturnFocusRef.current = false;
                    const target = returnFocusRef?.current ?? null;
                    if (returnFocusRef) returnFocusRef.current = null;
                    if (skip) return false;
                    return target && target.isConnected ? target : true;
                }}
            >
                <DialogTitle className="sr-only">{t('ui_copy.file_actions')}</DialogTitle>
                <DialogDescription className="sr-only">{t('ui_copy.search_settings')}</DialogDescription>

                <Command
                    label={t('ui_copy.file_actions')}
                    loop
                    vimBindings={false}
                    filter={commandFilter}
                    className="flex w-full flex-col bg-app-surface-raised text-app-text"
                >
                    <div className="flex items-center gap-2.5 border-b border-app-border-subtle px-4 py-2.5">
                        <Search className="h-4 w-4 shrink-0 text-app-text-tertiary" aria-hidden="true" />
                        <Command.Input
                            ref={inputRef}
                            value={search}
                            onValueChange={setSearch}
                            placeholder={t('settings.find_category')}
                            aria-label={t('settings.find_category')}
                            className="min-w-0 flex-1 rounded-control bg-transparent py-1 text-ui text-app-text outline-none placeholder:text-app-text-tertiary"
                        />
                        <IconButton
                            size="sm"
                            label={t('common.close')}
                            onClick={() => onOpenChange(false)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.stopPropagation();
                                }
                            }}
                        >
                            <X className="h-4 w-4" aria-hidden="true" />
                        </IconButton>
                    </div>

                    <Command.List
                        label={t('ui_copy.file_actions')}
                        className="custom-scrollbar max-h-[min(420px,60vh)] overflow-y-auto p-2"
                    >
                        <Command.Empty className="px-4 py-8 text-center text-ui text-app-text-secondary">
                            {t('settings.no_categories')}
                        </Command.Empty>

                        <Command.Group heading={t('common.folders')} className={groupClassName}>
                            <Command.Item
                                value={`folder:saved::${savedMessagesLabel}`}
                                onSelect={() => runCommand(() => onSelectFolder(null))}
                                className={itemClassName}
                            >
                                <HardDrive className={itemIconClassName} aria-hidden="true" />
                                <span className="min-w-0 flex-1 truncate">{savedMessagesLabel}</span>
                            </Command.Item>
                            {smartViews.map(({ view, Icon, label }) => (
                                <Command.Item
                                    key={view}
                                    value={`smart:${view}::${label}`}
                                    onSelect={() => runCommand(() => onSelectSmartView(view))}
                                    className={itemClassName}
                                >
                                    <Icon className={itemIconClassName} aria-hidden="true" />
                                    <span className="min-w-0 flex-1 truncate">{label}</span>
                                </Command.Item>
                            ))}
                            {folders.map((folder) => (
                                <Command.Item
                                    key={folder.id}
                                    value={`folder:${folder.id}::${folder.name}`}
                                    onSelect={() => runCommand(() => onSelectFolder(folder.id))}
                                    className={itemClassName}
                                >
                                    <Folder className={itemIconClassName} aria-hidden="true" />
                                    <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                                </Command.Item>
                            ))}
                        </Command.Group>

                        <Command.Separator aria-hidden="true" className="my-1.5 h-px bg-app-border-subtle" />

                        <Command.Group heading={workspaceTitle} className={groupClassName}>
                            <Command.Item
                                value={`workspace:hub::${workspaceTitle}`}
                                onSelect={() => runCommand(onOpenWorkspace, true)}
                                className={itemClassName}
                            >
                                <Files className={itemIconClassName} aria-hidden="true" />
                                <span className="min-w-0 flex-1 truncate">{workspaceTitle}</span>
                            </Command.Item>
                            {hasTransfers && (
                                <Command.Item
                                    value={`workspace:transfers::${transfersLabel}`}
                                    onSelect={() => runCommand(onOpenTransfers)}
                                    className={itemClassName}
                                >
                                    <UploadCloud className={itemIconClassName} aria-hidden="true" />
                                    <span className="min-w-0 flex-1 truncate">{transfersLabel}</span>
                                </Command.Item>
                            )}
                            <Command.Item
                                value={`workspace:search::${searchPlaceholder}`}
                                onSelect={() =>
                                    runCommand(() => {
                                        pendingFocusSearchRef.current = true;
                                    }, true)
                                }
                                className={itemClassName}
                            >
                                <Search className={itemIconClassName} aria-hidden="true" />
                                <span className="min-w-0 flex-1 truncate">{searchPlaceholder}</span>
                            </Command.Item>
                        </Command.Group>

                        <Command.Separator aria-hidden="true" className="my-1.5 h-px bg-app-border-subtle" />

                        <Command.Group heading={t('ui_copy.file_actions')} className={groupClassName}>
                            <Command.Item
                                value={`action:upload::${uploadLabel}`}
                                onSelect={() => runCommand(onUpload)}
                                className={itemClassName}
                            >
                                <UploadCloud className={itemIconClassName} aria-hidden="true" />
                                <span className="min-w-0 flex-1 truncate">{uploadLabel}</span>
                            </Command.Item>
                            <Command.Item
                                value={`action:remote-upload::${remoteUploadLabel}`}
                                onSelect={() => runCommand(onRemoteUpload, true)}
                                className={itemClassName}
                            >
                                <Globe className={itemIconClassName} aria-hidden="true" />
                                <span className="min-w-0 flex-1 truncate">{remoteUploadLabel}</span>
                            </Command.Item>
                            <Command.Item
                                value={`action:create-folder::${createFolderLabel}`}
                                onSelect={() => runCommand(onCreateFolder, true)}
                                className={itemClassName}
                            >
                                <FolderPlus className={itemIconClassName} aria-hidden="true" />
                                <span className="min-w-0 flex-1 truncate">{createFolderLabel}</span>
                            </Command.Item>
                            <Command.Item
                                value={`action:sync::${syncLabel}`}
                                onSelect={() => runCommand(onSync)}
                                className={itemClassName}
                            >
                                <RefreshCw className={itemIconClassName} aria-hidden="true" />
                                <span className="min-w-0 flex-1 truncate">{syncLabel}</span>
                            </Command.Item>
                            <Command.Item
                                value={`action:view-mode::${viewModeLabel}`}
                                onSelect={() => runCommand(onToggleViewMode)}
                                className={itemClassName}
                            >
                                {viewMode === 'grid' ? (
                                    <List className={itemIconClassName} aria-hidden="true" />
                                ) : (
                                    <LayoutGrid className={itemIconClassName} aria-hidden="true" />
                                )}
                                <span className="min-w-0 flex-1 truncate">{viewModeLabel}</span>
                            </Command.Item>
                            <Command.Item
                                value={`action:theme::${themeLabel}`}
                                onSelect={() => runCommand(toggleTheme)}
                                className={itemClassName}
                            >
                                {effectiveTheme === 'dark' ? (
                                    <Sun className={itemIconClassName} aria-hidden="true" />
                                ) : (
                                    <Moon className={itemIconClassName} aria-hidden="true" />
                                )}
                                <span className="min-w-0 flex-1 truncate">{themeLabel}</span>
                            </Command.Item>
                            <Command.Item
                                value={`action:sidebar::${sidebarLabel}`}
                                onSelect={() => runCommand(onToggleSidebar)}
                                className={itemClassName}
                            >
                                {sidebarCollapsed ? (
                                    <PanelLeftOpen className={itemIconClassName} aria-hidden="true" />
                                ) : (
                                    <PanelLeftClose className={itemIconClassName} aria-hidden="true" />
                                )}
                                <span className="min-w-0 flex-1 truncate">{sidebarLabel}</span>
                            </Command.Item>
                        </Command.Group>

                        <Command.Separator aria-hidden="true" className="my-1.5 h-px bg-app-border-subtle" />

                        <Command.Group heading={t('settings.title')} className={groupClassName}>
                            {settingsItems.map(({ tab, Icon, label, keywords }) => (
                                <Command.Item
                                    key={tab}
                                    value={`settings:${tab}::${label}`}
                                    keywords={[...keywords]}
                                    onSelect={() => runCommand(() => onOpenSettings(tab), true)}
                                    className={itemClassName}
                                >
                                    <Icon className={itemIconClassName} aria-hidden="true" />
                                    <span className="min-w-0 flex-1 truncate">{label}</span>
                                </Command.Item>
                            ))}
                            <Command.Item
                                value={`help:shortcuts::${shortcutsLabel}`}
                                onSelect={() => runCommand(onShowShortcuts, true)}
                                className={itemClassName}
                            >
                                <Keyboard className={itemIconClassName} aria-hidden="true" />
                                <span className="min-w-0 flex-1 truncate">{shortcutsLabel}</span>
                            </Command.Item>
                            <Command.Item
                                value={`help:faq::${helpLabel}`}
                                onSelect={() => runCommand(onShowHelp, true)}
                                className={itemClassName}
                            >
                                <HelpCircle className={itemIconClassName} aria-hidden="true" />
                                <span className="min-w-0 flex-1 truncate">{helpLabel}</span>
                            </Command.Item>
                        </Command.Group>
                    </Command.List>
                </Command>
            </DialogContent>
        </Dialog>
    );
}
