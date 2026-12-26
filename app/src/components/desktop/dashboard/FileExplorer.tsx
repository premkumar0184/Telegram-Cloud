import { sourceFolder } from '../../../services/fileIdentity';
import { lazy, useState, useMemo, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import { Plus, ArrowUpDown, ArrowUp, ArrowDown, FolderUp } from 'lucide-react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../../context/SettingsContext';
import { FileCard } from './FileCard';
import { EmptyState } from './EmptyState';
import { TelegramFile, TelegramFolder, type SmartView } from '../../../types';
import { FileListItem } from './FileListItem';
import { Skeleton } from '../../ui';
import { LazyFeatureBoundary } from '../../shared/LazyFeatureBoundary';
import { quietMetrics } from '../../../design/contracts';

const LazyContextMenu = lazy(() => import('./ContextMenu').then(module => ({ default: module.ContextMenu })));

export type SortField = 'name' | 'size' | 'date';
export type SortDirection = 'asc' | 'desc';

const GRID_GAP = quietMetrics.fileGrid.gap;
const MIN_CARD_WIDTH = quietMetrics.fileGrid.minimumCardWidth;
const MIN_CARD_HEIGHT = quietMetrics.fileGrid.minimumCardHeight;
const LIST_ROW_HEIGHT = quietMetrics.listRowHeight.desktop;

interface FileExplorerProps {
    files: TelegramFile[];
    loading: boolean;
    showEmptyFolder?: boolean;
    error: Error | null;
    viewMode: 'grid' | 'list';
    selectedIds: number[];
    activeFolderId: number | null;
    activeSmartView?: SmartView | null;
    onFileClick: (e: React.MouseEvent, file: TelegramFile, orderedFiles: TelegramFile[]) => void;
    onDelete: (file: TelegramFile) => void;
    onDownload: (file: TelegramFile) => void;
    onPreview: (file: TelegramFile, orderedFiles?: TelegramFile[]) => void;
    onOpenFolder?: (file: TelegramFile) => void;
    onManualUpload: () => void;
    onFolderUpload: () => void;
    showFolderUpload: boolean;
    onToggleSelection: (id: number) => void;
    onShare?: (file: TelegramFile) => void;
    onRename?: (file: TelegramFile) => void;
    onFileMove?: (file: TelegramFile) => void;
    folders?: TelegramFolder[];
    cardScale: number;
    sortField: SortField;
    sortDirection: SortDirection;
    onSortChange: (field: SortField) => void;
    onToggleFavorite?: (file: TelegramFile) => void;
    onTogglePinned?: (file: TelegramFile) => void;
    syncProgress?: { active: boolean; count: number };
    selectionDisabled?: boolean;
}


function useGridColumns(containerEl: HTMLDivElement | null) {
    const [columns, setColumns] = useState(4);
    const [containerWidth, setContainerWidth] = useState(800);

    useEffect(() => {
        if (!containerEl) return;

        const updateColumns = () => {
            // clientWidth includes padding — subtract it so card size
            // calculations match the actual grid content area.
            const cs = getComputedStyle(containerEl);
            const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
            const width = containerEl.clientWidth - padX;
            setContainerWidth(width > 0 ? width : 800);
            if (width < 640) setColumns(2);
            else if (width < 768) setColumns(3);
            else if (width < 1024) setColumns(4);
            else if (width < 1280) setColumns(5);
            else setColumns(6);
        };

        updateColumns();
        const observer = new ResizeObserver(updateColumns);
        observer.observe(containerEl);
        return () => observer.disconnect();
    }, [containerEl]);

    return { columns, containerWidth };
}

export function FileExplorer({
    files, loading, showEmptyFolder = true, error, viewMode, selectedIds, activeFolderId, activeSmartView = null,
    onFileClick, onDelete, onDownload, onPreview, onOpenFolder, onManualUpload, onFolderUpload, showFolderUpload, onToggleSelection, onShare, onRename, onFileMove,
    folders, cardScale, sortField, sortDirection, onSortChange, onToggleFavorite, onTogglePinned, syncProgress, selectionDisabled = false,
    searchScope = 'folder'
}: FileExplorerProps & { searchScope?: 'folder' | 'all' }) {
    const [menuOpen, setMenuOpen] = useState(false);
    const [menuRequested, setMenuRequested] = useState(false);
    const [menuPoint, setMenuPoint] = useState<{
        x: number;
        y: number;
        file: TelegramFile;
        align: 'start' | 'end';
    } | null>(null);
    const menuDismissReadyRef = useRef(false);
    const returnFocusTargetRef = useRef<HTMLElement | null>(null);
    const activeTriggerElRef = useRef<HTMLElement | null>(null);
    const suppressedPressEventRef = useRef<Event | null>(null);
    const { t } = useTranslation();
    const { settings } = useSettings();

    const parentRef = useRef<HTMLDivElement | null>(null);
    const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
    const handleScrollRef = useCallback((el: HTMLDivElement | null) => {
        parentRef.current = el;
        setContainerEl(el);
    }, []);
    const { columns: baseColumns, containerWidth } = useGridColumns(containerEl);

    // Scale columns by cardScale: higher scale = fewer columns = larger cards.
    // Keep a compact protected footprint so 50–75% zoom can add columns while
    // long names, metadata, thumbnails, and actions remain clipped per card.
    const desiredColumns = Math.max(1, Math.round(baseColumns / cardScale));
    const safeColumns = Math.max(1, Math.floor((containerWidth + GRID_GAP) / (MIN_CARD_WIDTH + GRID_GAP)));
    const columns = Math.min(desiredColumns, safeColumns);

    const cardWidth = (containerWidth - (GRID_GAP * (columns - 1))) / columns;
    const cardHeight = Math.max(MIN_CARD_HEIGHT, cardWidth * 0.75); // 4:3 until the protected minimum

    useLayoutEffect(() => {
        if (!menuOpen) return;
        const handlePendingKeyDown = (event: KeyboardEvent) => {
            if (menuDismissReadyRef.current) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                setMenuOpen(false);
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
            if (target instanceof Node && activeTriggerElRef.current?.contains(target)) {
                suppressedPressEventRef.current = event;
            }
            setMenuOpen(false);
        };
        window.addEventListener('keydown', handlePendingKeyDown, true);
        window.addEventListener('pointerdown', handlePendingPointerDown, true);
        return () => {
            window.removeEventListener('keydown', handlePendingKeyDown, true);
            window.removeEventListener('pointerdown', handlePendingPointerDown, true);
        };
    }, [menuOpen]);

    const handleMenuOpenChange = useCallback((
        nextOpen: boolean,
        eventDetails?: { reason?: string; event?: Event },
    ) => {
        const target = eventDetails?.event?.target;
        if (
            !nextOpen
            && eventDetails?.reason === 'outside-press'
            && target instanceof Node
            && activeTriggerElRef.current?.contains(target)
        ) {
            suppressedPressEventRef.current = eventDetails.event ?? null;
        } else if (nextOpen) {
            suppressedPressEventRef.current = null;
        }
        setMenuOpen(nextOpen);
    }, []);

    const handleActionsPointerDownCapture = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
        if (suppressedPressEventRef.current && suppressedPressEventRef.current !== e.nativeEvent) {
            suppressedPressEventRef.current = null;
        }
    }, []);

    const handleContextMenu = useCallback((e: React.MouseEvent, file: TelegramFile) => {
        e.preventDefault();
        e.stopPropagation();
        const targetEl = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
        const isTriggerButton = e.type === 'click';

        if (isTriggerButton) {
            if (e.detail > 0 && suppressedPressEventRef.current) {
                suppressedPressEventRef.current = null;
                return;
            }
            suppressedPressEventRef.current = null;
            if (menuOpen && activeTriggerElRef.current === targetEl) {
                setMenuOpen(false);
                return;
            }
        } else {
            suppressedPressEventRef.current = null;
        }

        let x = e.clientX ?? 0;
        let y = e.clientY ?? 0;
        if (x <= 0 && y <= 0) {
            const rect = targetEl?.getBoundingClientRect();
            const isRtl = document.documentElement.dir === 'rtl';
            if (rect) {
                x = isTriggerButton
                    ? (isRtl ? rect.left : rect.right)
                    : rect.left + Math.min(28, rect.width / 2);
                y = isTriggerButton ? rect.bottom : rect.top + rect.height / 2;
            } else {
                x = 16;
                y = 16;
            }
        }

        activeTriggerElRef.current = isTriggerButton ? targetEl : null;
        returnFocusTargetRef.current = targetEl;
        setMenuPoint({
            x,
            y,
            file,
            align: isTriggerButton ? 'end' : 'start',
        });
        setMenuRequested(true);
        setMenuOpen(true);
    }, [menuOpen]);

    const sortedFiles = useMemo(() => {
        return [...files].sort((a, b) => {
            let comparison = 0;
            switch (sortField) {
                case 'name':
                    comparison = a.name.localeCompare(b.name, settings.language, { numeric: true, sensitivity: 'base' });
                    break;
                case 'size':
                    comparison = (a.size || 0) - (b.size || 0);
                    break;
                case 'date':
                    comparison = (a.created_at || '').localeCompare(b.created_at || '');
                    break;
            }
            return sortDirection === 'asc' ? comparison : -comparison;
        });
    }, [files, settings.language, sortField, sortDirection]);

    const handlePreviewRequest = useCallback((file: TelegramFile) => {
        onPreview(file, sortedFiles);
    }, [onPreview, sortedFiles]);


    const gridRows = useMemo(() => {
        const rows: (TelegramFile | 'upload' | 'upload-folder')[][] = [];
        const tail: ('upload' | 'upload-folder')[] = ['upload'];
        if (showFolderUpload) tail.push('upload-folder');
        const itemsWithUpload: (TelegramFile | 'upload' | 'upload-folder')[] = [...sortedFiles, ...tail];
        for (let i = 0; i < itemsWithUpload.length; i += columns) {
            rows.push(itemsWithUpload.slice(i, i + columns));
        }
        return rows;
    }, [sortedFiles, columns, showFolderUpload]);


    const listItems = useMemo(() => {
        const tail: ('upload' | 'upload-folder')[] = ['upload'];
        if (showFolderUpload) tail.push('upload-folder');
        return [...sortedFiles, ...tail];
    }, [sortedFiles, activeFolderId, showFolderUpload]);


    const gridVirtualizer = useVirtualizer({
        count: gridRows.length,
        getScrollElement: () => parentRef.current,
        estimateSize: useCallback(() => cardHeight, [cardHeight]),
        overscan: 2,
        gap: GRID_GAP,
    });

    const listVirtualizer = useVirtualizer({
        count: listItems.length,
        getScrollElement: () => parentRef.current,
        estimateSize: () => LIST_ROW_HEIGHT,
        overscan: 5,
    });

    const scopeKey = `${activeFolderId ?? 'home'}:${activeSmartView ?? ''}:${searchScope}`;
    const lastResetScopeRef = useRef(scopeKey);
    const pendingScrollResetRef = useRef(false);

    useLayoutEffect(() => {
        if (lastResetScopeRef.current !== scopeKey) {
            lastResetScopeRef.current = scopeKey;
            pendingScrollResetRef.current = true;
        }
        const el = parentRef.current;
        if (pendingScrollResetRef.current && el && containerEl === el) {
            pendingScrollResetRef.current = false;
            el.scrollTop = 0;
            gridVirtualizer.scrollToOffset(0);
            listVirtualizer.scrollToOffset(0);
        }
    }, [scopeKey, containerEl, gridVirtualizer, listVirtualizer]);

    // Remeasure the grid virtualizer when columns or cardHeight changes to prevent overlapping
    useLayoutEffect(() => {
        if (viewMode === 'grid') {
            gridVirtualizer.measure();
        }
    }, [columns, cardHeight, viewMode, gridVirtualizer]);

    const SortIcon = ({ field }: { field: SortField }) => {
        if (sortField !== field) return <ArrowUpDown className="h-3 w-3 opacity-40" aria-hidden="true" />;
        return sortDirection === 'asc'
            ? <ArrowUp className="h-3 w-3 text-app-accent-text" aria-hidden="true" />
            : <ArrowDown className="h-3 w-3 text-app-accent-text" aria-hidden="true" />;
    };

    if (loading || (!error && syncProgress?.active && files.length === 0)) {
        return (
            <div className="custom-scrollbar flex-1 overflow-hidden p-3" role="status" aria-label={t('common.loading')}>
                {viewMode === 'grid' ? (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
                        {Array.from({ length: 12 }, (_, index) => (
                            <div key={index} className="h-[90px] overflow-hidden rounded-container border border-app-border-subtle bg-app-surface/35 p-3">
                                <Skeleton className="h-12 w-12" />
                                <Skeleton className="mt-5 h-3 w-4/5" />
                                <Skeleton className="mt-2 h-2.5 w-2/5" />
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="border-y border-app-border-subtle">
                        {Array.from({ length: 10 }, (_, index) => (
                            <div key={index} className="flex h-10 items-center gap-3 border-b border-app-border-subtle px-3 last:border-b-0">
                                <Skeleton className="h-4 w-4" />
                                <Skeleton className="h-3 w-[min(22rem,55%)]" />
                                <Skeleton className="ms-auto h-3 w-16" />
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    }

    if (error) {
        return <div className="flex flex-1 items-center justify-center p-3 text-ui text-app-danger">Error loading files</div>;
    }

    if (files.length === 0) {
        if (!showEmptyFolder) return null;
        return (
            <div className="flex-1 overflow-auto p-3">
                <EmptyState onUpload={onManualUpload} smartView={Boolean(activeSmartView)} />
            </div>
        );
    }

    return (
        <div
            ref={handleScrollRef}
            data-testid="file-explorer"
            onPointerDownCapture={(e) => {
                if (suppressedPressEventRef.current && suppressedPressEventRef.current !== e.nativeEvent) {
                    suppressedPressEventRef.current = null;
                }
            }}
            className="custom-scrollbar flex-1 overflow-auto p-3"
        >
            {syncProgress?.active && syncProgress.count > 0 && (
                <div className="sticky top-0 z-10 mx-auto mb-3 flex w-fit items-center gap-2 rounded-full border border-app-accent/25 bg-app-surface-raised px-3 py-1.5 text-metadata tabular-nums text-app-text-secondary shadow-[var(--shadow-raised)]" role="status" aria-live="polite">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-app-accent motion-reduce:animate-none" aria-hidden="true" />
                    Syncing {syncProgress.count.toLocaleString()} messages…
                </div>
            )}
            {viewMode === 'grid' ? (
                <>
                    <div
                        className="relative w-full"
                        style={{ height: `${gridVirtualizer.getTotalSize()}px` }}
                    >
                        {gridVirtualizer.getVirtualItems().map((virtualRow) => {
                            const row = gridRows[virtualRow.index];
                            return (
                                <div
                                    key={virtualRow.key}
                                    className="absolute top-0 left-0 w-full grid"
                                    style={{
                                        height: `${cardHeight}px`,
                                        transform: `translateY(${virtualRow.start}px)`,
                                        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                                        gap: `${GRID_GAP}px`,
                                    }}
                                >
                                    {row.map((item) => {
                                        if (item === 'upload') {
                                            return (
                                                <button
                                                    key="upload"
                                                    type="button"
                                                    onClick={(e) => { e.stopPropagation(); onManualUpload(); }}
                                                    className="group flex min-w-0 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-container border border-dashed border-app-border bg-app-surface/30 px-2 text-app-text-secondary transition-colors hover:border-app-accent/50 hover:bg-app-surface/60 hover:text-app-accent-text"
                                                    style={{ height: `${cardHeight}px` }}
                                                >
                                                    <Plus className="mb-1.5 h-6 w-6 shrink-0" aria-hidden="true" />
                                                    <span className="max-w-full truncate text-ui font-medium">{t('common.upload_file')}</span>
                                                </button>
                                            );
                                        }
                                        if (item === 'upload-folder') {
                                            return (
                                                <button
                                                    key="upload-folder"
                                                    type="button"
                                                    onClick={(e) => { e.stopPropagation(); onFolderUpload(); }}
                                                    className="group flex min-w-0 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-container border border-dashed border-app-border bg-app-surface/30 px-2 text-app-text-secondary transition-colors hover:border-app-accent/50 hover:bg-app-surface/60 hover:text-app-accent-text"
                                                    style={{ height: `${cardHeight}px` }}
                                                >
                                                    <FolderUp className="mb-1.5 h-6 w-6 shrink-0" aria-hidden="true" />
                                                    <span className="max-w-full truncate text-ui font-medium">{t('common.upload_folder')}</span>
                                                </button>
                                            );
                                        }
                                        const file = item;
                                        return (
                                            <FileCard
                                                key={`${file.folder_id ?? 'home'}:${file.id}`}
                                                file={file}
                                                isSelected={selectedIds.includes(file.id)}
                                                onClick={(e) => onFileClick(e, file, sortedFiles)}
                                                onContextMenu={(e) => handleContextMenu(e, file)}
                                                onDelete={() => onDelete(file)}
                                                onDownload={() => onDownload(file)}
                                                onPreview={() => handlePreviewRequest(file)}
                                                activeFolderId={sourceFolder(file, activeFolderId)}
                                                height={cardHeight}
                                                onToggleSelection={selectionDisabled ? undefined : () => onToggleSelection(file.id)}
                                                onShare={onShare ? () => onShare(file) : undefined}
                                                selectedIds={selectedIds}
                                                disableDrag={selectionDisabled}
                                            />
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </div>
                </>
            ) : (
                <div className="flex w-full flex-col overflow-hidden border-y border-app-border-subtle">
                    {/* List Header */}
                    <div className="grid h-8 grid-cols-[1.75rem_minmax(0,1fr)_2rem] sm:grid-cols-[1.75rem_minmax(0,2fr)_6rem_8rem_2rem] items-center gap-3 border-b border-app-border bg-app-surface/45 px-3 text-metadata font-medium text-app-text-secondary select-none">
                        <div aria-hidden="true" />
                        <button type="button" onClick={() => onSortChange('name')} className="flex cursor-pointer items-center gap-1 transition-colors hover:text-app-text">
                            {t('common.name')} <SortIcon field="name" />
                        </button>
                        <button type="button" onClick={() => onSortChange('size')} className="hidden cursor-pointer sm:flex items-center justify-end gap-1 transition-colors hover:text-app-text">
                            {t('common.size')} <SortIcon field="size" />
                        </button>
                        <button type="button" onClick={() => onSortChange('date')} className="hidden cursor-pointer sm:flex items-center justify-end gap-1 transition-colors hover:text-app-text">
                            {t('common.date')} <SortIcon field="date" />
                        </button>
                        <div aria-hidden="true" />
                    </div>

                    <div
                        className="relative w-full"
                        style={{ height: `${listVirtualizer.getTotalSize()}px` }}
                    >
                        {listVirtualizer.getVirtualItems().map((virtualItem) => {
                            const item = listItems[virtualItem.index];
                            if (item === 'upload') {
                                return (
                                    <div
                                        key="upload"
                                        className="absolute top-0 left-0 w-full"
                                        style={{ transform: `translateY(${virtualItem.start}px)` }}
                                    >
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); onManualUpload(); }}
                                            className="flex h-10 w-full cursor-pointer items-center gap-3 border-b border-dashed border-app-border-subtle px-3 text-app-text-secondary transition-colors hover:bg-app-hover hover:text-app-text"
                                        >
                                            <div className="flex h-5 w-5 items-center justify-center"><Plus className="h-3.5 w-3.5" aria-hidden="true" /></div>
                                            <span className="text-ui font-medium">{t('common.upload_file')}...</span>
                                        </button>
                                    </div>
                                );
                            }
                            if (item === 'upload-folder') {
                                return (
                                    <div
                                        key="upload-folder"
                                        className="absolute top-0 left-0 w-full"
                                        style={{ transform: `translateY(${virtualItem.start}px)` }}
                                    >
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); onFolderUpload(); }}
                                            className="flex h-10 w-full cursor-pointer items-center gap-3 border-b border-dashed border-app-border-subtle px-3 text-app-text-secondary transition-colors hover:bg-app-hover hover:text-app-text"
                                        >
                                            <div className="flex h-5 w-5 items-center justify-center"><FolderUp className="h-3.5 w-3.5" aria-hidden="true" /></div>
                                            <span className="text-ui font-medium">{t('common.upload_folder')}...</span>
                                        </button>
                                    </div>
                                );
                            }
                            const file = item;
                            return (
                                <div
                                    key={`${file.folder_id ?? 'home'}:${file.id}`}
                                    className="absolute top-0 left-0 w-full"
                                    style={{ transform: `translateY(${virtualItem.start}px)` }}
                                >
                                    <FileListItem
                                        file={file}
                                        selectedIds={selectedIds}
                                        onFileClick={(e, clickedFile) => onFileClick(e, clickedFile, sortedFiles)}
                                        handleContextMenu={handleContextMenu}
                                        activeFolderId={sourceFolder(file, activeFolderId)}
                                        isContextMenuOpen={menuOpen && menuPoint?.file.id === file.id && (menuPoint.file.folder_id ?? null) === (file.folder_id ?? null)}
                                        onActionsPointerDownCapture={handleActionsPointerDownCapture}
                                        disableDrag={selectionDisabled}
                                    />
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {menuRequested && menuPoint && (
                <LazyFeatureBoundary loadingFallback={null}>
                    <LazyContextMenu
                        open={menuOpen}
                        onOpenChange={handleMenuOpenChange}
                        menuDismissReadyRef={menuDismissReadyRef}
                        returnFocusTargetRef={returnFocusTargetRef}
                        x={menuPoint.x}
                        y={menuPoint.y}
                        align={menuPoint.align}
                        file={menuPoint.file}
                        onClose={() => setMenuOpen(false)}
                        onDownload={() => {
                            onDownload(menuPoint.file);
                            setMenuOpen(false);
                        }}
                        onDelete={() => {
                            onDelete(menuPoint.file);
                            setMenuOpen(false);
                        }}
                        onPreview={() => {
                            if (menuPoint.file.type === 'folder') {
                                if (onOpenFolder) {
                                    onOpenFolder(menuPoint.file);
                                } else {
                                    onFileClick({ preventDefault: () => { }, stopPropagation: () => { } } as React.MouseEvent, menuPoint.file, sortedFiles);
                                }
                            } else {
                                handlePreviewRequest(menuPoint.file);
                            }
                            setMenuOpen(false);
                        }}
                        onShare={onShare ? () => {
                            onShare(menuPoint.file);
                            setMenuOpen(false);
                        } : undefined}
                        onRename={onRename ? () => {
                            onRename(menuPoint.file);
                            setMenuOpen(false);
                        } : undefined}
                        onMove={onFileMove ? () => {
                            onFileMove(menuPoint.file);
                            setMenuOpen(false);
                        } : undefined}
                        folders={folders}
                        activeFolderId={activeFolderId}
                        onToggleFavorite={onToggleFavorite ? () => {
                            onToggleFavorite(menuPoint.file);
                            setMenuOpen(false);
                        } : undefined}
                        onTogglePinned={onTogglePinned ? () => {
                            onTogglePinned(menuPoint.file);
                            setMenuOpen(false);
                        } : undefined}
                    />
                </LazyFeatureBoundary>
            )}
        </div>
    )
}
