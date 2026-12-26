import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { HardDrive, Folder, Plus, RefreshCw, LogOut, ChevronLeft, ChevronRight, Settings2, Trash2, Check, X, Eye, EyeOff, Clock3, Star, Pin, FileWarning, CalendarClock, Copy, Database, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SidebarItem } from './SidebarItem';
import { BandwidthWidget } from './BandwidthWidget';
import { TelegramFolder, BandwidthStats, FolderGroup, type SmartView } from '../../../types';
import { useSettings } from '../../../context/SettingsContext';
import {
    SortableContext,
    verticalListSortingStrategy,
    horizontalListSortingStrategy,
    useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { quietMetrics } from '../../../design/contracts';
import { LazyFeatureBoundary } from '../../shared/LazyFeatureBoundary';
import { SyncStatusBadge } from '../sync/SyncStatusBadge';
import { Button, IconButton, Input } from '../../ui';

const ExistingChannelHelp = lazy(() => import('./ExistingChannelHelp'));
const LazyCreateFolderDialog = lazy(() => import('./CreateFolderDialog').then(module => ({ default: module.CreateFolderDialog })));

const PRESET_COLORS = [
    '#3B82F6', // Blue
    '#10B981', // Green
    '#8B5CF6', // Purple
    '#EC4899', // Pink
    '#F59E0B', // Orange
    '#14B8A6', // Teal
    '#06B6D4', // Cyan
    '#EF4444', // Red
];

interface GroupTabProps {
    id: string;
    groupId: number | null | 'all';
    label: string;
    colorHex?: string;
    active: boolean;
    onClick: () => void;
    onEdit?: (opener?: HTMLElement | null) => void;
    isSortable?: boolean;
}

function GroupTab({ id, groupId, label, colorHex, active, onClick, onEdit, isSortable = true }: GroupTabProps) {
    const { t } = useTranslation();
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
        isOver,
        active: dragActive,
    } = useSortable({
        id,
        data: { kind: 'sidebar-group', groupId },
        disabled: !isSortable ? { draggable: true, droppable: groupId === 'all' } : false,
    });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : undefined,
    };

    const showEditButton = Boolean(onEdit && active && groupId !== 'all' && groupId !== null);
    const isFolderDragOver = isOver && dragActive?.data.current?.kind === 'sidebar-folder' && groupId !== 'all';

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            aria-disabled={undefined}
            role={showEditButton ? 'group' : attributes.role}
            aria-label={label}
            aria-pressed={!showEditButton ? active : undefined}
            onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (!dragActive && (event.key === 'Enter' || (!isSortable && event.key === ' '))) {
                    event.preventDefault();
                    event.stopPropagation();
                    onClick();
                } else {
                    listeners?.onKeyDown?.(event);
                }
            }}
            onClick={onClick}
            className={`quiet-control flex h-7 shrink-0 cursor-pointer select-none items-center gap-1.5 border px-2.5 text-badge font-medium ${
                active
                    ? 'border-app-accent/35 bg-app-selected text-app-accent-text'
                    : isFolderDragOver
                        ? 'border-app-accent bg-app-selected text-app-text ring-1 ring-app-accent'
                        : 'border-app-border bg-app-surface text-app-text-secondary hover:border-app-border-strong hover:text-app-text'
            }`}
        >
            {colorHex && (
                <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: colorHex }}
                />
            )}
            <span className="max-w-[88px] truncate">{label}</span>
            {showEditButton && (
                <button
                    type="button"
                    aria-label={t('common.edit_group_name')}
                    title={t('common.edit_group_name')}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                        e.stopPropagation();
                        onEdit!(e.currentTarget);
                    }}
                    className="quiet-control -me-0.5 flex h-5 w-5 items-center justify-center text-app-text-secondary hover:text-app-text"
                >
                    <Settings2 className="h-3 w-3" aria-hidden="true" />
                </button>
            )}
        </div>
    );
}

interface SidebarProps {
    folders: TelegramFolder[];
    groups: FolderGroup[];
    activeFolderId: number | null;
    setActiveFolderId: (id: number | null) => void;
    onDelete: (id: number, name: string) => void;
    onRename: (id: number, name: string) => void;
    onToggleVisibility: (id: number, name: string, isPublic: boolean) => void;
    onExportInvite: (id: number, name: string) => void;
    onCreate: (name: string) => Promise<void>;
    isSyncing: boolean;
    isConnected: boolean;
    onSync: () => void;
    onLogout: () => void;
    bandwidth: BandwidthStats | null;
    onAssignFolderToGroup: (folderId: number, groupId: number | null) => Promise<void>;
    onCreateGroup: (name: string, colorHex: string) => Promise<void>;
    onUpdateGroup: (groupId: number, name: string, colorHex: string) => Promise<void>;
    onDeleteGroup: (groupId: number) => Promise<void>;
    createFolderRequest?: number;
    activeSmartView?: SmartView | null;
    onSmartViewChange?: (view: SmartView | null) => void;
}

export function Sidebar({
    folders, groups = [], activeFolderId, setActiveFolderId, onDelete, onRename, onToggleVisibility, onExportInvite, onCreate,
    isSyncing, isConnected, onSync, onLogout, bandwidth,
    onAssignFolderToGroup, onCreateGroup, onUpdateGroup, onDeleteGroup, createFolderRequest = 0, activeSmartView = null, onSmartViewChange
}: SidebarProps) {
    const [showNewFolderInput, setShowNewFolderInput] = useState(false);
    const { t } = useTranslation();
    const { settings, updateSetting, hasStoredSettings } = useSettings();
    const groupNameInputId = useId();
    const groupColorLabelId = useId();

    // Grouping States
    const [activeGroupId, setActiveGroupId] = useState<number | null | 'all'>('all');
    const [showGroupEditor, setShowGroupEditor] = useState(false);
    const [editingGroup, setEditingGroup] = useState<FolderGroup | null>(null); // null means creating
    const [groupName, setGroupName] = useState("");
    const [groupColor, setGroupColor] = useState("#3B82F6");
    const createGroupButtonRef = useRef<HTMLButtonElement | null>(null);
    const groupEditorOpenerRef = useRef<HTMLElement | null>(null);

    const closeGroupEditor = (restoreFocus = false, fallbackOnly = false) => {
        setShowGroupEditor(false);
        setEditingGroup(null);
        if (restoreFocus) {
            const opener = fallbackOnly ? null : groupEditorOpenerRef.current;
            (opener?.isConnected ? opener : createGroupButtonRef.current)?.focus();
        }
        groupEditorOpenerRef.current = null;
    };

    useEffect(() => {
        if (createFolderRequest > 0) setShowNewFolderInput(true);
    }, [createFolderRequest]);

    useEffect(() => {
        if (settings.hideGroups || settings.sidebarCollapsed) {
            setShowGroupEditor(false);
            setEditingGroup(null);
            setGroupName("");
            setGroupColor("#3B82F6");
            groupEditorOpenerRef.current = null;
        }
    }, [settings.hideGroups, settings.sidebarCollapsed]);

    useEffect(() => {
        if (typeof activeGroupId === 'number' && !groups.some(g => g.id === activeGroupId)) {
            setActiveGroupId('all');
        }
        if (editingGroup && !groups.some(g => g.id === editingGroup.id)) {
            setEditingGroup(null);
            setShowGroupEditor(false);
            groupEditorOpenerRef.current = null;
        }
    }, [activeGroupId, editingGroup, groups]);

    const handleSaveGroup = async () => {
        if (!groupName.trim()) return;
        if (editingGroup) {
            await onUpdateGroup(editingGroup.id, groupName, groupColor);
        } else {
            await onCreateGroup(groupName, groupColor);
        }
        closeGroupEditor(true);
        setGroupName("");
        setGroupColor("#3B82F6");
    };

    const handleDeleteGroupClick = async (groupId: number) => {
        await onDeleteGroup(groupId);
        if (activeGroupId === groupId) {
            setActiveGroupId('all');
        }
        closeGroupEditor(true, true);
        setGroupName("");
        setGroupColor("#3B82F6");
    };

    const filteredFolders = folders.filter(folder => {
        if (settings.hideGroups || activeGroupId === 'all') return true;
        if (activeGroupId === null) return folder.group_id === null || folder.group_id === undefined;
        return folder.group_id === activeGroupId;
    });

    const renderSmartViewButton = ([view, Icon, label]: readonly [SmartView, LucideIcon, string]) => {
        const isActive = activeSmartView === view;
        return (
            <button
                key={view}
                type="button"
                onClick={() => onSmartViewChange?.(view)}
                title={label}
                aria-current={isActive ? 'page' : undefined}
                className={`quiet-control flex h-8 w-full items-center text-ui ${settings.sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'} ${isActive ? 'bg-app-selected font-medium text-app-text' : 'text-app-text-secondary hover:text-app-text'}`}
            >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-app-accent-text' : ''}`} aria-hidden="true" />
                {!settings.sidebarCollapsed && <span className="min-w-0 flex-1 truncate text-start">{label}</span>}
            </button>
        );
    };

    return (
        <aside
            aria-label={t('common.folders')}
            className="flex shrink-0 flex-col border-e border-app-border-subtle bg-app-sidebar transition-[width] duration-[var(--motion-slow)]"
            style={{ width: settings.sidebarCollapsed ? quietMetrics.sidebarWidth.collapsed : quietMetrics.sidebarWidth.expanded }}
            onClick={e => e.stopPropagation()}
        >
            <div className={`desktop-chrome-row ${settings.sidebarCollapsed ? 'flex-col justify-center gap-px' : 'justify-between'}`}>
                <div className="flex min-w-0 items-center gap-2">
                    <img src="/logo.svg" className={settings.sidebarCollapsed ? 'h-[22px] w-[22px] shrink-0' : 'h-6 w-6 shrink-0'} alt={t('common.app_title')} />
                    {!settings.sidebarCollapsed && (
                        <span className="truncate text-app-title font-semibold tracking-[-0.01em] text-app-text">{t('common.app_title')}</span>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() => updateSetting('sidebarCollapsed', !settings.sidebarCollapsed)}
                    className={`quiet-control flex items-center justify-center text-app-text-tertiary hover:text-app-text ${settings.sidebarCollapsed ? 'h-[15px] w-6' : 'h-7 w-7'}`}
                    title={settings.sidebarCollapsed ? t('common.expand_sidebar') : t('common.collapse_sidebar')}
                    aria-label={settings.sidebarCollapsed ? t('common.expand_sidebar') : t('common.collapse_sidebar')}
                >
                    {settings.sidebarCollapsed ? <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" /> : <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />}
                </button>
            </div>

                {settings.sidebarCollapsed ? <div className="desktop-chrome-row" aria-hidden="true" /> : (
                    <div className="flex shrink-0 flex-col">
                        <div className="desktop-chrome-row justify-between">
                            <span className="truncate text-ui font-medium text-app-text-tertiary">
                                {t('common.groups')}
                            </span>
                            <div className="flex items-center gap-1">
                                <IconButton
                                    size="xs"
                                    label={settings.hideGroups ? t('common.show_groups') : t('common.hide_groups')}
                                    onClick={() => updateSetting('hideGroups', !settings.hideGroups)}
                                    className="text-app-text-tertiary hover:text-app-text"
                                >
                                    {settings.hideGroups ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                                </IconButton>
                                {!settings.hideGroups && (
                                    <IconButton
                                        ref={createGroupButtonRef}
                                        size="xs"
                                        label={t('common.create_group')}
                                        onClick={(e) => {
                                            groupEditorOpenerRef.current = e.currentTarget;
                                            setEditingGroup(null);
                                            setGroupName("");
                                            setGroupColor("#3B82F6");
                                            setShowGroupEditor(true);
                                        }}
                                        className="text-app-text-tertiary hover:text-app-text"
                                    >
                                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    </IconButton>
                                )}
                            </div>
                        </div>

                        {!settings.hideGroups && showGroupEditor && (
                            <div
                                data-group-editor
                                className="quiet-surface mx-3 mb-2.5 mt-2 flex flex-col gap-2.5 p-2.5 ui-enter"
                                onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        closeGroupEditor(true);
                                    }
                                }}
                            >
                                <div>
                                    <label htmlFor={groupNameInputId} className="mb-1 block text-badge font-medium text-app-text-secondary">
                                        {editingGroup ? t('common.edit_group_name') : t('common.new_group_name')}
                                    </label>
                                    <Input
                                        id={groupNameInputId}
                                        autoFocus
                                        type="text"
                                        placeholder={t('common.enter_group_name')}
                                        value={groupName}
                                        onChange={e => setGroupName(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' && groupName.trim()) {
                                                e.preventDefault();
                                                void handleSaveGroup();
                                            }
                                        }}
                                    />
                                </div>

                                <div>
                                    <span id={groupColorLabelId} className="mb-1 block text-badge font-medium text-app-text-secondary">
                                        {t('common.theme_color')}
                                    </span>
                                    <div role="group" aria-labelledby={groupColorLabelId} className="flex flex-wrap gap-1.5">
                                        {PRESET_COLORS.map(color => (
                                            <button
                                                key={color}
                                                type="button"
                                                aria-label={`${t('common.theme_color')}: ${color}`}
                                                aria-pressed={groupColor === color}
                                                onClick={() => setGroupColor(color)}
                                                className={`h-5 w-5 rounded-full border transition-transform duration-[var(--motion-fast)] ${
                                                    groupColor === color
                                                        ? 'scale-110 border-app-surface shadow-sm ring-2 ring-app-accent'
                                                        : 'border-app-border-subtle hover:scale-105'
                                                }`}
                                                style={{ backgroundColor: color }}
                                            />
                                        ))}
                                    </div>
                                </div>

                                <div className="mt-1 flex items-center justify-end gap-1.5">
                                    {editingGroup && (
                                        <IconButton
                                            size="xs"
                                            tone="danger"
                                            label={t('common.delete_group')}
                                            onClick={() => handleDeleteGroupClick(editingGroup.id)}
                                            className="me-auto"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        </IconButton>
                                    )}
                                    <Button
                                        variant="ghost"
                                        size="xs"
                                        leadingIcon={<X className="h-3 w-3" aria-hidden="true" />}
                                        onClick={() => closeGroupEditor(true)}
                                    >
                                        {t('common.cancel')}
                                    </Button>
                                    <Button
                                        variant="primary"
                                        size="xs"
                                        leadingIcon={<Check className="h-3 w-3" aria-hidden="true" />}
                                        onClick={handleSaveGroup}
                                        disabled={!groupName.trim()}
                                    >
                                        {t('common.save')}
                                    </Button>
                                </div>
                            </div>
                        )}

                        {!settings.hideGroups && (
                            <div className="group-tabs-scroll flex items-center gap-2 overflow-x-auto px-3 pb-2.5 pt-2">
                                <GroupTab
                                    id="group-tab-all"
                                    groupId="all"
                                    label={t('common.all')}
                                    active={activeGroupId === 'all'}
                                    onClick={() => setActiveGroupId('all')}
                                    isSortable={false}
                                />
                                <GroupTab
                                    id="group-tab-unassigned"
                                    groupId={null}
                                    label={t('common.unassigned')}
                                    active={activeGroupId === null}
                                    onClick={() => setActiveGroupId(null)}
                                    isSortable={false}
                                />
                                <SortableContext
                                    items={groups.map(g => `group-tab-${g.id}`)}
                                    strategy={horizontalListSortingStrategy}
                                >
                                    {groups.map(group => (
                                        <GroupTab
                                            key={group.id}
                                            id={`group-tab-${group.id}`}
                                            groupId={group.id}
                                            label={group.name}
                                            colorHex={group.color_hex}
                                            active={activeGroupId === group.id}
                                            onClick={() => setActiveGroupId(group.id)}
                                            onEdit={(opener) => {
                                                groupEditorOpenerRef.current = opener ?? null;
                                                setEditingGroup(group);
                                                setGroupName(group.name);
                                                setGroupColor(group.color_hex || "#3B82F6");
                                                setShowGroupEditor(true);
                                            }}
                                        />
                                    ))}
                                </SortableContext>
                            </div>
                        )}
                    </div>
                )}

                {/* Scrollable folder list */}
                <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 py-2">
                    {([
                        ['recents', Clock3, t('common.recents')],
                        ['favorites', Star, t('common.favorites')],
                        ['pinned', Pin, t('common.pinned')],
                        ['offline', Database, t('common.offline_files')],
                    ] as const).map(renderSmartViewButton)}
                    {!settings.sidebarCollapsed && <p className="truncate px-2.5 pb-1 pt-3 text-badge font-semibold uppercase tracking-[0.06em] text-app-text-tertiary">{t('common.storage_insights')}</p>}
                    {([
                        ['large', FileWarning, t('common.large_files')],
                        ['old', CalendarClock, t('common.old_files')],
                        ['duplicates', Copy, t('common.duplicates')],
                    ] as const).map(renderSmartViewButton)}
                    {!settings.sidebarCollapsed && <div className="my-2 h-px bg-app-border-subtle" />}
                    <SidebarItem
                        icon={HardDrive}
                        label={t('common.saved_messages')}
                        active={activeFolderId === null && !activeSmartView}
                        onClick={() => { onSmartViewChange?.(null); setActiveFolderId(null); }}
                        folderId={null}
                        collapsed={settings.sidebarCollapsed}
                    />
                    <SortableContext
                        items={filteredFolders.map(folder => `folder-${folder.id}`)}
                        strategy={verticalListSortingStrategy}
                    >
                        {filteredFolders.map(folder => (
                            <SidebarItem
                                key={folder.id}
                                icon={Folder}
                                label={folder.name}
                                active={activeFolderId === folder.id && !activeSmartView}
                                onClick={() => { onSmartViewChange?.(null); setActiveFolderId(folder.id); }}
                                onDelete={() => onDelete(folder.id, folder.name)}
                                onRename={() => onRename(folder.id, folder.name)}
                                onToggleVisibility={() => onToggleVisibility(folder.id, folder.name, !!(folder.is_public || folder.username))}
                                onExportInvite={() => onExportInvite(folder.id, folder.name)}
                                folderId={folder.id}
                                isPublic={!!(folder.is_public || folder.username)}
                                collapsed={settings.sidebarCollapsed}
                                groups={groups}
                                onAssignFolderToGroup={onAssignFolderToGroup}
                            />
                        ))}
                    </SortableContext>
                </nav>
            {/* Sticky Create Folder section — always visible above the footer */}
            {!settings.sidebarCollapsed && (
                <div className="shrink-0 overflow-y-auto border-t border-app-border-subtle px-2 py-2" style={{ maxHeight: '40%' }}>
                    <button
                        type="button"
                        onClick={() => setShowNewFolderInput(true)}
                        className="quiet-control flex h-9 w-full items-center gap-2 border border-dashed border-app-border px-3 text-ui font-medium text-app-text-secondary hover:border-app-border-strong hover:text-app-text"
                    >
                        <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('common.create_folder')}</span>
                    </button>
                    {hasStoredSettings && settings.showExistingFolderTip && (
                        <Suspense fallback={<div className="min-h-11" aria-hidden="true" />}>
                            <ExistingChannelHelp />
                        </Suspense>
                    )}
                </div>
            )}

            {showNewFolderInput && (
                <LazyFeatureBoundary>
                    <LazyCreateFolderDialog onClose={() => setShowNewFolderInput(false)} onCreate={onCreate} />
                </LazyFeatureBoundary>
            )}

            <div className={`flex flex-col border-t border-app-border-subtle p-2 ${settings.sidebarCollapsed ? 'items-center gap-2' : 'gap-2'}`}>
                <SyncStatusBadge collapsed={settings.sidebarCollapsed} />
                {settings.sidebarCollapsed ? (
                    <>
                        <div
                            className={`h-2 w-2 flex-shrink-0 rounded-full ${isConnected ? 'bg-app-success' : 'bg-app-danger'}`}
                            title={isConnected ? t('common.connected_telegram') : t('common.disconnected_telegram')}
                        />
                        <button
                            type="button"
                            onClick={onSync}
                            disabled={isSyncing}
                            className={`quiet-control sidebar-sync-action p-2 text-app-accent-text ${isSyncing ? 'cursor-not-allowed opacity-50' : ''}`}
                            title={isSyncing ? t('common.syncing') : t('common.sync')}
                            aria-label={isSyncing ? t('common.syncing') : t('common.sync')}
                        >
                            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            onClick={onLogout}
                            className="quiet-control sidebar-logout-action p-2 text-app-danger"
                            title={t('common.logout')}
                            aria-label={t('common.logout')}
                        >
                            <LogOut className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </>
                ) : (
                    <>
                        <div className="flex items-center gap-2 text-metadata text-app-text-secondary">
                            <div className={`h-2 w-2 shrink-0 rounded-full ${isConnected ? 'bg-app-success' : 'bg-app-danger'}`} />
                            <span className="truncate">{isConnected ? t('common.connected_telegram') : t('common.disconnected_telegram')}</span>
                        </div>

                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={onSync}
                                disabled={isSyncing}
                                className={`quiet-control sidebar-sync-action flex h-[30px] flex-1 items-center justify-center gap-1.5 px-2.5 text-badge font-medium text-app-accent-text ${isSyncing ? 'cursor-not-allowed opacity-50' : ''}`}
                                title={t('workspace.scan')}
                            >
                                <RefreshCw className={`h-3 w-3 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                                <span className="truncate">{isSyncing ? t('common.syncing') : t('common.sync')}</span>
                            </button>
                            <button
                                type="button"
                                onClick={onLogout}
                                className="quiet-control sidebar-logout-action flex h-[30px] flex-1 items-center justify-center gap-1.5 px-2.5 text-badge font-medium text-app-danger"
                                title={t('common.sign_out')}
                            >
                                <LogOut className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span className="truncate">{t('common.logout')}</span>
                            </button>
                        </div>

                        {bandwidth && <BandwidthWidget bandwidth={bandwidth} />}
                    </>
                )}
            </div>
        </aside>
    );
}
