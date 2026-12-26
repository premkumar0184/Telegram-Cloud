import { lazy, useLayoutEffect } from 'react';
import {
    ArrowUpDown,
    Download,
    Filter,
    FolderInput,
    LayoutGrid,
    List,
    MoreHorizontal,
    Share2,
    Trash2,
    UploadCloud,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../context/ThemeContext';
import { useSettings } from '../../../context/SettingsContext';
import { Button, IconButton, SearchField } from '../../ui';
import { LazyFeatureBoundary } from '../../shared/LazyFeatureBoundary';
import type { SortDirection, SortField } from './FileExplorer';
import { DEFAULT_SEARCH_FILTERS, type FileSearchFilters } from '../../../services/fileSearch';
import { LazyTooltip } from './LazyTooltip';
import { stopControlShortcuts, useTopBarController } from './useTopBarController';

const LazyTopBarMoreMenu = lazy(() =>
    import('./TopBarMoreMenu').then(module => ({ default: module.TopBarMoreMenu })),
);
const LazyTopBarSortPopover = lazy(() =>
    import('./TopBarSortPopover').then(module => ({ default: module.TopBarSortPopover })),
);
const LazyTopBarFilterPopover = lazy(() =>
    import('./TopBarFilterPopover').then(module => ({ default: module.TopBarFilterPopover })),
);

const toolbarIcon = 'h-3.5 w-3.5';
const filterPill = (active: boolean) => `quiet-control min-h-8 border px-3 text-badge font-medium ${active ? 'border-app-accent/25 bg-app-selected text-app-accent-text' : 'border-app-border text-app-text-secondary hover:text-app-text'}`;

interface TopBarProps {
    currentFolderName: string;
    fileCount?: number;
    selectedIds: number[];
    onShowMoveModal: () => void;
    onBulkDownload: () => void;
    onBulkDelete: () => void;
    onBulkShare: () => void;
    onDownloadFolder: () => void;
    onClearSelection: () => void;
    onUploadClick: () => void;
    viewMode: 'grid' | 'list';
    setViewMode: (mode: 'grid' | 'list') => void;
    cardScale: number;
    onCardScaleChange: (scale: number) => void;
    sortField: SortField;
    sortDirection: SortDirection;
    onSortChange: (field: SortField) => void;
    searchTerm: string;
    onSearchChange: (term: string) => void;
    onSettingsClick: () => void;
    onRemoteUploadClick: () => void;
    onNewFolderClick: () => void;
    onShowShortcuts: () => void;
    onShowHelp: () => void;
    searchFilters: FileSearchFilters;
    onSearchFiltersChange: (filters: FileSearchFilters) => void;
}

export function TopBar({
    currentFolderName,
    fileCount,
    selectedIds,
    onShowMoveModal,
    onBulkDownload,
    onBulkDelete,
    onBulkShare,
    onDownloadFolder,
    onClearSelection,
    onUploadClick,
    viewMode,
    setViewMode,
    cardScale,
    onCardScaleChange,
    sortField,
    sortDirection,
    onSortChange,
    searchTerm,
    onSearchChange,
    onSettingsClick,
    onRemoteUploadClick,
    onNewFolderClick,
    onShowShortcuts,
    onShowHelp,
    searchFilters,
    onSearchFiltersChange,
}: TopBarProps) {
    const { theme, toggleTheme, customThemes, activeCustomThemeId } = useTheme();
    const activeCustomTheme = activeCustomThemeId
        ? customThemes.find((entry) => entry.id === activeCustomThemeId)
        : undefined;
    const effectiveTheme = activeCustomTheme ? (activeCustomTheme.isDark ? 'dark' : 'light') : theme;
    const { t } = useTranslation();
    const { settings } = useSettings();
    const {
        proxyStatus,
        showMore,
        moreRequested,
        showViewOptions,
        sortRequested,
        showSearchFilters,
        filterRequested,
        filterAnchorEl,
        moreTriggerRef,
        sortTriggerRef,
        filterButtonRef,
        moreDismissReadyRef,
        sortDismissReadyRef,
        filterDismissReadyRef,
        onMoreOpenChange,
        onSortOpenChange,
        onFilterOpenChange,
        handleMoreTriggerPointerDownCapture,
        handleSortTriggerPointerDownCapture,
        handleFilterTriggerPointerDownCapture,
        handleMoreTriggerKeyDown,
        handleSortTriggerKeyDown,
        handleFilterTriggerKeyDown,
        toggleSearchFilters,
        toggleViewOptions,
        toggleMore,
        reconcileFilterAnchor,
    } = useTopBarController(settings.proxyEnabled, settings.proxyLiveStateEnabled);

    useLayoutEffect(() => {
        reconcileFilterAnchor();
    }, [reconcileFilterAnchor, searchFilters]);
    const hasSearchFilters = Object.entries(searchFilters).some(([key, value]) => value !== DEFAULT_SEARCH_FILTERS[key as keyof FileSearchFilters]);
    const hasSelection = selectedIds.length > 0;

    const sortLabel = t(`common.${sortField}`);
    const searchScopeLabel = searchFilters.scope === 'all' ? t('workspace.all_folders') : currentFolderName;
    const searchLabel = `${t('common.search_placeholder')} · ${searchScopeLabel}`;

    return (
        <>
            <header
                className="desktop-chrome-row quiet-toolbar sticky top-0 z-20 gap-2.5 px-3"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={stopControlShortcuts}
            >
                <div className="flex min-w-0 flex-[0_1_12rem] items-center gap-1.5 text-ui">
                    <span className="shrink-0 text-app-text-tertiary">{t('common.files')}</span>
                    <span className="shrink-0 text-app-text-tertiary" aria-hidden="true">/</span>
                    <span className="truncate font-medium text-app-text" title={currentFolderName}>{currentFolderName}</span>
                </div>
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <SearchField
                        data-file-search
                        aria-label={searchLabel}
                        containerClassName="min-w-0 flex-1"
                        placeholder={searchLabel}
                        value={searchTerm}
                        onChange={(event) => onSearchChange(event.target.value)}
                    />
                    <div className="relative shrink-0">
                        <LazyTooltip label={t('common.search_filters')} side="bottom">
                            <IconButton
                                ref={filterButtonRef}
                                data-file-filter-trigger
                                label={t('common.search_filters')}
                                title={undefined}
                                size="lg"
                                aria-haspopup="dialog"
                                aria-controls={showSearchFilters ? 'search-filter-panel' : undefined}
                                data-active={hasSearchFilters}
                                onPointerDownCapture={handleFilterTriggerPointerDownCapture}
                                onClick={toggleSearchFilters}
                                onKeyDown={handleFilterTriggerKeyDown}
                                aria-expanded={showSearchFilters}
                                className="search-filter-trigger"
                            >
                                <Filter className={toolbarIcon} />
                            </IconButton>
                        </LazyTooltip>
                    </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    {settings.proxyEnabled && settings.proxyLiveStateEnabled && (
                        <div className="quiet-control hidden h-7 items-center gap-1.5 px-2 text-badge text-app-text-secondary xl:flex" title={!proxyStatus ? 'Proxy status: checking…' : proxyStatus.reachable ? `Proxy active: ${proxyStatus.latency_ms}ms latency` : 'Proxy status: unreachable'}>
                            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${!proxyStatus ? 'bg-app-warning animate-pulse' : proxyStatus.reachable ? 'bg-app-success' : 'bg-app-danger'}`} />
                            <span className="font-mono">{!proxyStatus ? '…' : proxyStatus.reachable ? `${proxyStatus.latency_ms}ms` : '—'}</span>
                        </div>
                    )}
                    <Button variant="primary" onClick={onUploadClick} leadingIcon={<UploadCloud className={toolbarIcon} />} className="toolbar-upload-action">{t('common.upload')}</Button>
                    <LazyTooltip label={t('common.preferences')} side="bottom">
                        <IconButton
                            ref={moreTriggerRef}
                            label={t('common.preferences')}
                            title={undefined}
                            aria-haspopup="menu"
                            aria-expanded={showMore}
                            onPointerDownCapture={handleMoreTriggerPointerDownCapture}
                            onClick={toggleMore}
                            onKeyDown={handleMoreTriggerKeyDown}
                        >
                            <MoreHorizontal className={toolbarIcon} />
                        </IconButton>
                    </LazyTooltip>
                </div>
            </header>

            <section className="space-y-3 border-b border-app-border-subtle px-4 pb-3 pt-4 md:px-6" aria-label={t('common.files')} onKeyDown={stopControlShortcuts}>
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="truncate text-xl font-semibold tracking-[-0.01em] text-app-text" title={currentFolderName}>{currentFolderName}</h1>
                        <p className="mt-1 text-metadata text-app-text-secondary">
                            {fileCount === undefined ? t(`common.${sortField}`) : `${t('workspace.result_count', { count: fileCount })} · ${sortLabel}`}
                            <span className="ms-1" aria-hidden="true">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                        </p>
                    </div>
                    <div className="relative flex flex-wrap items-center gap-1.5">
                        <button type="button" onClick={() => onSearchFiltersChange(DEFAULT_SEARCH_FILTERS)} className={filterPill(!hasSearchFilters)} aria-pressed={!hasSearchFilters}>
                            {t('common.all')} {t('common.files')}
                        </button>
                        {([
                            ['type', searchFilters.type !== 'all', searchFilters.type === 'all' ? t('workspace.file_type') : t(`workspace.types.${searchFilters.type}`)],
                            ['date', searchFilters.date !== 'any', searchFilters.date === 'any' ? t('common.date') : t(`workspace.dates.${searchFilters.date}`)],
                            ['size', true, searchFilters.size !== 'any' && t(`workspace.sizes.${searchFilters.size}`)],
                            ['scope', true, searchFilters.scope === 'all' && t('workspace.all_folders')],
                        ] as const).map(([key, active, label]) => label && (
                            <button
                                key={key}
                                type="button"
                                data-file-filter-trigger
                                onPointerDownCapture={handleFilterTriggerPointerDownCapture}
                                onClick={toggleSearchFilters}
                                onKeyDown={handleFilterTriggerKeyDown}
                                className={filterPill(active)}
                                aria-expanded={showSearchFilters}
                            >
                                {label}
                            </button>
                        ))}
                        <div className="ms-1 flex items-center rounded-control border border-app-border bg-app-surface-sunken/45 p-0.5" role="group" aria-label={`${t('files.switch_list')} / ${t('files.switch_grid')}`}>
                            <LazyTooltip label={t('files.switch_list')} side="bottom">
                                <IconButton label={t('files.switch_list')} title={undefined} aria-pressed={viewMode === 'list'} className={viewMode === 'list' ? 'bg-app-surface-raised !text-app-text shadow-sm' : ''} onClick={() => setViewMode('list')}><List className={toolbarIcon} /></IconButton>
                            </LazyTooltip>
                            <LazyTooltip label={t('files.switch_grid')} side="bottom">
                                <IconButton label={t('files.switch_grid')} title={undefined} aria-pressed={viewMode === 'grid'} className={viewMode === 'grid' ? 'bg-app-surface-raised !text-app-text shadow-sm' : ''} onClick={() => setViewMode('grid')}><LayoutGrid className={toolbarIcon} /></IconButton>
                            </LazyTooltip>
                        </div>
                        <LazyTooltip label={t('ui_copy.sort_files')} side="bottom">
                            <IconButton
                                ref={sortTriggerRef}
                                label={t('ui_copy.sort_files')}
                                title={undefined}
                                aria-haspopup="dialog"
                                aria-expanded={showViewOptions}
                                onPointerDownCapture={handleSortTriggerPointerDownCapture}
                                onClick={toggleViewOptions}
                                onKeyDown={handleSortTriggerKeyDown}
                                className={showViewOptions ? 'bg-app-selected !text-app-accent-text' : ''}
                            >
                                <ArrowUpDown className={toolbarIcon} />
                            </IconButton>
                        </LazyTooltip>
                    </div>
                </div>
                {hasSelection && <div className="flex flex-wrap items-center gap-2 rounded-control border border-app-accent/20 bg-app-selected/60 px-3 py-2" aria-label={t('workspace.selected_count', { count: selectedIds.length })}>
                        <span className="me-auto min-w-0 truncate text-ui font-semibold text-app-accent-text">{t('workspace.selected_count', { count: selectedIds.length })}</span>
                        <Button size="sm" onClick={onBulkDownload} leadingIcon={<Download className={toolbarIcon} />}>{t('files.download')}</Button>
                        <Button size="sm" onClick={onShowMoveModal} leadingIcon={<FolderInput className={toolbarIcon} />}>{t('files.move_to')}</Button>
                        <Button size="sm" onClick={onBulkShare} leadingIcon={<Share2 className={toolbarIcon} />}>{t('files.share')}</Button>
                        <Button size="sm" variant="ghost" onClick={onClearSelection}>{t('files.clear_selection')}</Button>
                        <Button size="sm" variant="danger" onClick={onBulkDelete} leadingIcon={<Trash2 className={toolbarIcon} />}>{t('files.delete')}</Button>
                </div>}
            </section>

            {moreRequested && (
                <LazyFeatureBoundary loadingFallback={null}>
                    <LazyTopBarMoreMenu
                        open={showMore}
                        onOpenChange={onMoreOpenChange}
                        dismissReadyRef={moreDismissReadyRef}
                        triggerRef={moreTriggerRef}
                        theme={effectiveTheme}
                        onToggleTheme={toggleTheme}
                        onNewFolderClick={onNewFolderClick}
                        onDownloadFolder={onDownloadFolder}
                        onRemoteUploadClick={onRemoteUploadClick}
                        onShowShortcuts={onShowShortcuts}
                        onShowHelp={onShowHelp}
                        onSettingsClick={onSettingsClick}
                    />
                </LazyFeatureBoundary>
            )}

            {sortRequested && (
                <LazyFeatureBoundary loadingFallback={null}>
                    <LazyTopBarSortPopover
                        open={showViewOptions}
                        onOpenChange={onSortOpenChange}
                        dismissReadyRef={sortDismissReadyRef}
                        triggerRef={sortTriggerRef}
                        sortField={sortField}
                        sortDirection={sortDirection}
                        onSortChange={onSortChange}
                        viewMode={viewMode}
                        cardScale={cardScale}
                        onCardScaleChange={onCardScaleChange}
                    />
                </LazyFeatureBoundary>
            )}

            {filterRequested && (
                <LazyFeatureBoundary loadingFallback={null}>
                    <LazyTopBarFilterPopover
                        open={showSearchFilters}
                        onOpenChange={onFilterOpenChange}
                        dismissReadyRef={filterDismissReadyRef}
                        triggerRef={filterButtonRef}
                        anchorEl={filterAnchorEl}
                        searchFilters={searchFilters}
                        onSearchFiltersChange={onSearchFiltersChange}
                    />
                </LazyFeatureBoundary>
            )}
        </>
    );
}
