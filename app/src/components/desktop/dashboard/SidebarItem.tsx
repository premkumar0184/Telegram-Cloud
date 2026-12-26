import { lazy, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { MoreVertical, Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import { FolderGroup } from '../../../types';
import { LazyFeatureBoundary } from '../../shared/LazyFeatureBoundary';

const LazySidebarFolderMenu = lazy(() =>
    import('./SidebarFolderMenu').then(module => ({ default: module.SidebarFolderMenu })),
);

interface SidebarItemProps {
    icon: React.ElementType;
    label: string;
    active: boolean;
    onClick: () => void;
    onDelete?: () => void;
    folderId: number | null;
    isPublic?: boolean;
    onRename?: () => void;
    onToggleVisibility?: () => void;
    onExportInvite?: () => void;
    collapsed?: boolean;
    groups?: FolderGroup[];
    onAssignFolderToGroup?: (folderId: number, groupId: number | null) => void;
}

/**
 * Sortable sidebar folder and drop target for pointer/keyboard file moves.
 */
export function SidebarItem({
    icon: Icon, label, active = false, onClick, onDelete, folderId, isPublic, onRename, onToggleVisibility, onExportInvite, collapsed = false,
    groups = [], onAssignFolderToGroup
}: SidebarItemProps) {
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
        id: folderId !== null ? `folder-${folderId}` : 'saved-messages',
        data: { kind: 'sidebar-folder', folderId },
        disabled: folderId === null ? { draggable: true, droppable: false } : false,
    });

    const style = folderId !== null ? {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : undefined,
    } : undefined;

    const hasFolderActions = Boolean(onDelete && folderId !== null);
    const rowRef = useRef<HTMLDivElement | null>(null);
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const returnFocusTargetRef = useRef<HTMLElement | null>(null);
    const suppressedPressEventRef = useRef<Event | null>(null);
    const menuDismissReadyRef = useRef(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [menuRequested, setMenuRequested] = useState(false);
    const [menuPoint, setMenuPoint] = useState<{ x: number; y: number } | null>(null);

    const setMergedRowRef = useCallback((node: HTMLDivElement | null) => {
        rowRef.current = node;
        setNodeRef(node);
    }, [setNodeRef]);

    useLayoutEffect(() => {
        if (!menuOpen) return;
        const handlePendingKeyDown = (event: KeyboardEvent) => {
            if (menuDismissReadyRef.current) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                setMenuOpen(false);
                setMenuPoint(null);
                returnFocusTargetRef.current?.focus();
                return;
            }
            if (
                event.key === 'Delete'
                || event.key === 'Backspace'
                || event.key === 'F2'
                || event.key === 'Enter'
                || ((event.metaKey || event.ctrlKey) && ['a', 'd', 'f', 's'].includes(event.key.toLowerCase()))
                || event.key === '?'
                || (event.key === '/' && event.shiftKey)
            ) {
                event.preventDefault();
                event.stopPropagation();
            }
        };
        const handlePendingPointerDown = (event: PointerEvent) => {
            if (menuDismissReadyRef.current) return;
            const target = event.target;
            if (menuPoint === null && target instanceof Node && triggerRef.current?.contains(target)) {
                suppressedPressEventRef.current = event;
            }
            setMenuOpen(false);
            setMenuPoint(null);
        };
        window.addEventListener('keydown', handlePendingKeyDown, true);
        window.addEventListener('pointerdown', handlePendingPointerDown, true);
        return () => {
            window.removeEventListener('keydown', handlePendingKeyDown, true);
            window.removeEventListener('pointerdown', handlePendingPointerDown, true);
        };
    }, [menuOpen, menuPoint]);

    const handleMenuOpenChange = useCallback((
        nextOpen: boolean,
        eventDetails?: { reason?: string; event?: Event },
    ) => {
        const target = eventDetails?.event?.target;
        if (
            !nextOpen
            && eventDetails?.reason === 'outside-press'
            && menuPoint === null
            && target instanceof Node
            && triggerRef.current?.contains(target)
        ) {
            suppressedPressEventRef.current = eventDetails.event ?? null;
        }
        setMenuOpen(nextOpen);
    }, [menuPoint]);

    const openFromTrigger = (event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (event.detail > 0 && suppressedPressEventRef.current) {
            suppressedPressEventRef.current = null;
            return;
        }
        suppressedPressEventRef.current = null;
        if (menuOpen && menuPoint === null) {
            setMenuOpen(false);
            return;
        }
        returnFocusTargetRef.current = triggerRef.current;
        setMenuPoint(null);
        setMenuRequested(true);
        setMenuOpen(true);
    };

    const openFromContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        if (!hasFolderActions) return;
        suppressedPressEventRef.current = null;
        returnFocusTargetRef.current = rowRef.current;
        let x = event.clientX ?? 0;
        let y = event.clientY ?? 0;
        if (x <= 0 && y <= 0) {
            const rect = rowRef.current?.getBoundingClientRect();
            if (rect) {
                const isRtl = document.documentElement.dir === 'rtl';
                const offset = Math.min(28, rect.width / 2);
                x = isRtl ? rect.right - offset : rect.left + offset;
                y = rect.top + rect.height / 2;
            } else {
                x = 16;
                y = 16;
            }
        }
        setMenuPoint({ x, y });
        setMenuRequested(true);
        setMenuOpen(true);
    };

    const isFileDragOver = isOver && dragActive?.data.current?.kind === 'telegram-files';
    const dragCount = Array.isArray(dragActive?.data.current?.fileIds)
        ? dragActive.data.current.fileIds.length
        : 0;

    return (
        <div
            ref={setMergedRowRef}
            style={style}
            {...attributes}
            {...listeners}
            aria-disabled={undefined}
            role={hasFolderActions && !collapsed ? 'group' : attributes.role}
            aria-pressed={hasFolderActions && !collapsed ? undefined : attributes['aria-pressed']}
            aria-label={label}
            onKeyDown={event => {
                if (event.target !== event.currentTarget) return;
                if (!dragActive && (event.key === 'Enter' || (folderId === null && event.key === ' '))) {
                    event.preventDefault();
                    event.stopPropagation();
                    onClick();
                } else {
                    listeners?.onKeyDown?.(event);
                }
            }}
            onClick={onClick}
            title={collapsed ? label : undefined}
            onContextMenu={openFromContextMenu}
            className={`quiet-control group flex h-8 w-full cursor-pointer select-none items-center text-ui ${collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'} ${active
                ? 'bg-app-selected font-medium text-app-text'
                : isFileDragOver
                    ? 'bg-app-selected text-app-text ring-2 ring-app-accent'
                    : 'text-app-text-secondary hover:text-app-text'
                }`}
        >
            <Icon className={`h-4 w-4 flex-shrink-0 ${active || isFileDragOver ? 'text-app-accent-text' : ''}`} />
            {!collapsed && <span className="flex-1 truncate text-start">{label}</span>}
            {isFileDragOver && dragCount > 1 && (
                <span className="min-w-[18px] flex-shrink-0 rounded-full bg-app-accent px-1.5 py-0.5 text-center text-badge font-bold leading-none text-app-accent-contrast tabular-nums">
                    {dragCount}
                </span>
            )}
            {isPublic && !collapsed && (
                <Globe className="h-3 w-3 flex-shrink-0 text-app-success" aria-hidden="true" />
            )}
            {onDelete && !collapsed && (
                <button
                    type="button"
                    ref={triggerRef}
                    onPointerDownCapture={(e) => {
                        if (suppressedPressEventRef.current !== e.nativeEvent) {
                            suppressedPressEventRef.current = null;
                        }
                    }}
                    onPointerDown={(e) => {
                        e.stopPropagation();
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            suppressedPressEventRef.current = null;
                        }
                    }}
                    onClick={openFromTrigger}
                    className={`quiet-control flex h-7 w-7 items-center justify-center text-app-text-secondary hover:bg-app-hover hover:text-app-text focus-visible:opacity-100 ${menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                    title={t('files.folder_settings')}
                    aria-label={t('files.folder_settings')}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                >
                    <MoreVertical className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
            )}

            {hasFolderActions && folderId !== null && menuRequested && onDelete && (
                <LazyFeatureBoundary loadingFallback={null}>
                    <LazySidebarFolderMenu
                        open={menuOpen}
                        onOpenChange={handleMenuOpenChange}
                        onOpenChangeComplete={(nextOpen) => {
                            if (!nextOpen) setMenuPoint(null);
                        }}
                        menuDismissReadyRef={menuDismissReadyRef}
                        label={label}
                        folderId={folderId}
                        isPublic={isPublic}
                        groups={groups}
                        triggerRef={triggerRef}
                        returnFocusTargetRef={returnFocusTargetRef}
                        menuPoint={menuPoint}
                        onRename={onRename}
                        onToggleVisibility={onToggleVisibility}
                        onExportInvite={onExportInvite}
                        onAssignFolderToGroup={onAssignFolderToGroup}
                        onDelete={onDelete}
                    />
                </LazyFeatureBoundary>
            )}
        </div>
    );
}
