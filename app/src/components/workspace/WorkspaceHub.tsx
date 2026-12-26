import { useLocalFileSearch } from '../../hooks/useGlobalFileSearch';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, ArrowLeft, Check, Download, FolderPlus, HardDrive, Image, Library, Loader2, Play, RefreshCw, Tag, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { DEFAULT_SEARCH_FILTERS, type FileSearchFilters } from '../../services/fileSearch';
import { savedSearchFolder, type WorkspaceFile, type SavedSearch } from '../../services/workspace';
import type { TelegramFile, TelegramFolder } from '../../types';
import { isImageFile, isVideoFile, isMediaFile } from '../../utils';
import { CollectionsPanel } from './CollectionsPanel';
import { MediaTimeline, WorkspaceThumbnail } from './MediaTimeline';
import { PhotoSlideshow } from './PhotoSlideshow';
import { mutatePlayback, toPlaybackFile } from '../../services/playbackHistory';
import { Button, IconButton, Input, SearchField, Select, Surface } from '../ui';

const ContinueWatchingShelf = lazy(() => import('../desktop/playback/ContinueWatchingShelf').then(module => ({ default: module.ContinueWatchingShelf })));
const OfflinePacksPanel = lazy(() => import('./OfflinePacksPanel').then(module => ({ default: module.OfflinePacksPanel })));
const CleanupPanel = lazy(() => import('./CleanupPanel').then(module => ({ default: module.CleanupPanel })));
const StoragePanel = lazy(() => import('./StoragePanel').then(module => ({ default: module.StoragePanel })));
const ActivityPanel = lazy(() => import('./ActivityPanel').then(module => ({ default: module.ActivityPanel })));
const control = 'min-h-11 rounded-xl';

export interface WorkspaceHubProps { folders: TelegramFolder[]; initialKeys?: string[]; onClose: () => void; onOpen: (file: TelegramFile, orderedFiles?: TelegramFile[], localPath?: string) => void; onFolder: (id: number | null) => void }

export function WorkspaceHub({ folders, initialKeys = [], onClose, onOpen, onFolder }: WorkspaceHubProps) {
    const { t } = useTranslation();
    const workspace = useWorkspace();
    const [tab, setTab] = useState<'library' | 'timeline' | 'watch' | 'offline' | 'cleanup' | 'activity' | 'storage'>('library');
    const [collection, setCollection] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [filters, setFilters] = useState<FileSearchFilters>({ ...DEFAULT_SEARCH_FILTERS, scope: 'all' });
    const [folder, setFolder] = useState<number | null | 'all'>('all');
    const [tagFilters, setTagFilters] = useState<string[]>([]);
    const [favoritesOnly, setFavoritesOnly] = useState(false);
    const [selected, setSelected] = useState<Set<string>>(() => new Set(initialKeys));
    const [targetCollection, setTargetCollection] = useState('');
    const [tag, setTag] = useState('');
    const [savedName, setSavedName] = useState('');
    const [saveSearchOpen, setSaveSearchOpen] = useState(false);
    const [editingSearchId, setEditingSearchId] = useState<string | null>(null);
    const [slideshow, setSlideshow] = useState<{ key?: string; keys: string[]; autoPlay: boolean } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const selectionControls = useRef<HTMLDivElement>(null);
    const owner = workspace.ownerId;
    const currentOwner = useRef(owner);
    currentOwner.current = owner;
    const mountedRef = useRef(true);
    const performEpoch = useRef(0);
    const performSeq = useRef(0);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const data = workspace.data?.ownerId === owner ? workspace.data : undefined;
    const searching = Boolean(query.trim() || collection || tagFilters.length || favoritesOnly || folder !== 'all' || filters.type !== 'all' || filters.size !== 'any' || filters.date !== 'any' || filters.protection && filters.protection !== 'any');
    const localSearch = useLocalFileSearch({ ...filters, query, collectionId: collection, tags: tagFilters, favoritesOnly, folderKey: folder === 'all' ? null : folder === null ? 'saved' : String(folder) }, owner, searching, data);
    const files = useMemo(() => (searching ? localSearch.results : data?.files || [])
        .filter(file => tab !== 'timeline' || isImageFile(file.name) || isVideoFile(file.name, file.mime_type)), [data?.files, localSearch.results, searching, tab]);
    const photos = useMemo(() => files.filter(file => isImageFile(file.name)), [files]);
    const knownFiles = useMemo(() => [...new Map([...(data?.files || []), ...localSearch.results].map(file => [file.key, file])).values()], [data?.files, localSearch.results]);
    const selectedFiles = useMemo(() => knownFiles.filter(file => selected.has(file.key)), [knownFiles, selected]);
    const tags = useMemo(() => [...new Set(data?.files.flatMap(file => file.tags) || [])].sort(), [data?.files]);
    const activeCollection = useMemo(() => (collection ? data?.collections.find(item => item.id === collection) : undefined), [collection, data?.collections]);
    const reportError = useCallback((reason: unknown) => {
        if (!mountedRef.current) return;
        const message = String(reason);
        setError(t(message.includes('ACCOUNT_') ? 'workspace.error_account' : message.includes('NETWORK_') ? 'workspace.error_network' : message.includes('STORAGE_') ? 'workspace.error_storage' : message.includes('ENCRYPTED_') ? 'workspace.error_protected' : 'workspace.error_operation'));
    }, [t]);
    const perform = async (action: (isCurrent: () => boolean) => Promise<unknown>) => {
        const expectedOwner = owner;
        const expectedEpoch = performEpoch.current;
        const token = ++performSeq.current;
        const isCurrent = () => mountedRef.current && currentOwner.current === expectedOwner && performEpoch.current === expectedEpoch;
        setBusy(true);
        setError(null);
        try {
            await action(isCurrent);
        } catch (reason) {
            if (isCurrent()) reportError(reason);
        } finally {
            if (isCurrent() && token === performSeq.current) setBusy(false);
        }
    };
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            performEpoch.current++;
        };
    }, []);
    useEffect(() => {
        performEpoch.current++;
        setError(null);
        setBusy(false);
        setSaveSearchOpen(false);
        setEditingSearchId(null);
        setSlideshow(null);
        setCollection(null);
        setTargetCollection('');
        setTag('');
    }, [owner]);
    useEffect(() => { setSelected(new Set(initialKeys)); }, [initialKeys.join('|'), owner]);
    useEffect(() => {
        const overlaySelector = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"][data-open], [role="tooltip"][data-open], [data-base-ui-inert], [data-group-editor], [data-archive-folder-menu], .viewer-overlay';
        const handleKeyDown = (event: KeyboardEvent) => {
            if (
                event.key !== 'Escape'
                || event.defaultPrevented
                || event.isComposing
                || event.keyCode === 229
                || event.altKey
                || event.ctrlKey
                || event.metaKey
                || event.shiftKey
            ) {
                return;
            }
            const target = event.target instanceof Element ? event.target : null;
            const active = document.activeElement instanceof Element ? document.activeElement : null;
            if (
                target?.closest(`[data-testid="transfer-center"], ${overlaySelector}, input, textarea, select, [contenteditable]:not([contenteditable="false"])`)
                || active?.closest(`[data-testid="transfer-center"], ${overlaySelector}`)
            ) {
                return;
            }
            const hasHigherOverlay = Array.from(document.querySelectorAll<HTMLElement>(overlaySelector)).some(
                element =>
                    element.isConnected
                    && element.getClientRects().length > 0
                    && !element.closest('[hidden], [inert], [aria-hidden="true"], [data-closed]'),
            );
            if (hasHigherOverlay) return;
            event.preventDefault();
            onCloseRef.current();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);
    const open = (file: WorkspaceFile, orderedFiles: WorkspaceFile[] = files) => {
        if (isImageFile(file.name)) { setSlideshow({ key: file.key, keys: orderedFiles.filter(item => isImageFile(item.name)).map(item => item.key), autoPlay: false }); return; }
        onOpen(file, files);
    };
    const favorite = (file: WorkspaceFile) => { void perform(() => workspace.mutate({ type: 'favorite', key: file.key, value: !file.is_favorite })); };
    const select = (key: string) => setSelected(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
    const selectSearch = (search: SavedSearch) => {
        setQuery(search.query); setFilters({ ...DEFAULT_SEARCH_FILTERS, ...search.filters });
        setTagFilters(search.tags ?? []); setFolder(savedSearchFolder(search));
        setCollection(search.collectionId ?? null); setFavoritesOnly(search.favoritesOnly ?? false);
    };
    const editSearch = (search: SavedSearch) => {
        selectSearch(search); setEditingSearchId(search.id); setSavedName(search.name); setSaveSearchOpen(true);
    };
    const slideshowFiles = useMemo(() => {
        const byKey = new Map(knownFiles.map(file => [file.key, file]));
        return slideshow?.keys.flatMap(key => { const file = byKey.get(key); return file ? [file] : []; }) ?? [];
    }, [knownFiles, slideshow]);
    const prepareOffline = async (isCurrent: () => boolean) => {
        const stored = new Set(data?.files.map(file => file.key));
        const missingFolders = [...new Set(selectedFiles.filter(file => !stored.has(file.key)).map(file => file.folder_id))];
        if (missingFolders.length) await workspace.index(missingFolders);
        if (isCurrent()) setTab('offline');
    };
    const addQueue = async () => {
        if (!owner) return;
        const media = selectedFiles.filter(file => isMediaFile(file.name));
        if (!media.length) return;
        await mutatePlayback(owner, { type: 'enqueue', files: media.map(file => toPlaybackFile(file)) });
    };

    return <div className="fixed inset-0 z-40 overflow-y-auto bg-app-canvas text-app-text" data-testid="workspace-hub">
        <header className="sticky top-0 z-20 border-b border-app-border bg-app-canvas/95 px-4 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 pb-3"><IconButton label={t('workspace.back')} onClick={onClose} className="min-h-11 min-w-11 rounded-xl text-app-text"><ArrowLeft className="h-5 w-5 rtl:rotate-180" /></IconButton><div className="min-w-0 flex-1"><h1 className="text-xl font-semibold">{t('workspace.title')}</h1><p className="mt-1 text-xs text-app-text-secondary">{t('workspace.subtitle')}</p></div><Button variant="secondary" disabled={!owner || workspace.indexing || busy} onClick={() => void perform(() => workspace.index([null, ...folders.map(folder => folder.id)]))} leadingIcon={<RefreshCw className={`h-4 w-4 ${workspace.indexing ? 'animate-spin' : ''}`} />} className={control}>{t(workspace.indexing ? 'workspace.scanning' : 'workspace.scan')}</Button></div>
            <nav className="mx-auto flex max-w-[1600px] gap-1 overflow-x-auto" aria-label={t('workspace.views')}>{([['library', Library], ['timeline', Image], ['watch', Play], ['offline', Download], ['cleanup', Trash2], ['activity', Activity], ['storage', HardDrive]] as const).map(([value, Icon]) => <button key={value} type="button" aria-current={tab === value ? 'page' : undefined} onClick={() => setTab(value)} className={`flex min-h-12 shrink-0 items-center gap-2 border-b-2 px-4 text-sm transition-colors ${tab === value ? 'border-app-accent text-app-accent-text' : 'border-transparent text-app-text-secondary hover:text-app-text'}`}><Icon className="h-4 w-4" />{t(`workspace.tabs.${value}`)}</button>)}</nav>
        </header>
        <div className="mx-auto max-w-[1600px] space-y-4 p-4 pb-[max(2rem,env(safe-area-inset-bottom))] md:p-6">
            {(error || workspace.accountError || workspace.error) && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-app-danger/30 bg-app-danger/10 p-3 text-sm text-app-text"><p>{error || t(workspace.accountError ? 'workspace.error_account' : 'workspace.error_operation')}</p><IconButton label={t('common.close')} onClick={() => setError(null)} className="min-h-11 min-w-11 text-app-text"><X className="h-4 w-4" /></IconButton></div>}
            {(workspace.isLoading || busy) && <p role="status" className="flex items-center gap-2 text-sm text-app-text-secondary"><Loader2 className="h-4 w-4 animate-spin" />{t('common.loading')}</p>}
            {workspace.indexing && <p role="status" className="text-sm text-app-text-secondary">{t('workspace.scan_progress', { count: data?.files.length || 0 })}</p>}
            {owner && tab === 'watch' && <Suspense fallback={<p className="text-sm text-app-text-secondary">{t('common.loading')}</p>}><ContinueWatchingShelf ownerId={owner} onPlay={file => onOpen(file)} /></Suspense>}
            {owner && tab === 'offline' && <Suspense fallback={<p className="text-sm text-app-text-secondary">{t('common.loading')}</p>}><OfflinePacksPanel ownerId={owner} selectedFiles={selectedFiles} collectionName={activeCollection?.name} onOpen={(file,path,isCurrent) => { if (!isCurrent || isCurrent()) onOpen(file,undefined,path); }} /></Suspense>}
            {owner && data && tab === 'cleanup' && <Suspense fallback={<p className="text-sm text-app-text-secondary">{t('common.loading')}</p>}><CleanupPanel ownerId={owner} files={data.files} onOpen={file => open(file)} onFolder={onFolder} /></Suspense>}
            {owner && tab === 'storage' && <Suspense fallback={<p className="text-sm text-app-text-secondary">{t('common.loading')}</p>}><StoragePanel ownerId={owner}/></Suspense>}
            {owner && tab === 'activity' && <Suspense fallback={<p className="text-sm text-app-text-secondary">{t('common.loading')}</p>}><ActivityPanel ownerId={owner}/></Suspense>}
            {owner && data && (tab === 'library' || tab === 'timeline') && <div className="grid min-w-0 gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
                <CollectionsPanel ownerId={owner} files={data.files} collections={data.collections} searches={data.searches} active={collection} onSelect={setCollection} onSearch={selectSearch} onEditSearch={editSearch} mutate={workspace.mutate} reportError={reportError} />
                <div className="min-w-0 space-y-4">
                    <div className="flex flex-wrap items-center gap-2"><SearchField aria-label={t('common.search_placeholder')} placeholder={t('common.search_placeholder')} value={query} onChange={event => setQuery(event.target.value)} containerClassName="min-w-48 flex-1 min-h-12 rounded-xl bg-app-surface px-3" className="text-sm" /><Button variant="secondary" onClick={() => { setEditingSearchId(null); setSavedName(''); setSaveSearchOpen(value => !value); }} className={control}>{t('workspace.save_search')}</Button>{photos.length > 0 && <Button variant="secondary" onClick={() => setSlideshow({ keys: photos.map(file => file.key), autoPlay: true })} leadingIcon={<Play className="h-4 w-4" />} className={control}>{t('workspace.slideshow')}</Button>}</div>
                    <div className="flex flex-wrap gap-2">
                        <Select aria-label={t('common.folders')} className={`${control} bg-app-surface text-sm`} value={folder === null ? 'saved' : folder} onChange={event => setFolder(event.target.value === 'all' ? 'all' : event.target.value === 'saved' ? null : Number(event.target.value))}><option value="all">{t('workspace.all_folders')}</option><option value="saved">{t('common.saved_messages')}</option>{folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</Select>
                        <Select aria-label={t('workspace.file_type')} className={`${control} bg-app-surface text-sm`} value={filters.type} onChange={event => setFilters({ ...filters, type: event.target.value as FileSearchFilters['type'] })}>{['all', 'image', 'video', 'audio', 'document', 'archive', 'other'].map(type => <option key={type} value={type}>{t(`workspace.types.${type}`)}</option>)}</Select>
                        <Select aria-label={t('common.size')} className={`${control} bg-app-surface text-sm`} value={filters.size} onChange={event => setFilters({ ...filters, size: event.target.value as FileSearchFilters['size'] })}>{['any', 'small', 'medium', 'large'].map(size => <option key={size} value={size}>{t(`workspace.sizes.${size}`)}</option>)}</Select>
                        <Select aria-label={t('common.date')} className={`${control} bg-app-surface text-sm`} value={filters.date} onChange={event => setFilters({ ...filters, date: event.target.value as FileSearchFilters['date'] })}>{['any', '7d', '30d', '1y'].map(date => <option key={date} value={date}>{t(`workspace.dates.${date}`)}</option>)}</Select>
                        <Select aria-label={t('workspace.tags')} className={`${control} bg-app-surface text-sm`} value="" onChange={event => { if (event.target.value) setTagFilters(current => [...current, event.target.value]); }}><option value="">{t('workspace.add_tag_filter')}</option>{tags.filter(tag => !tagFilters.includes(tag)).map(tag => <option key={tag}>{tag}</option>)}</Select>{tagFilters.map(tag => <Button key={tag} variant="secondary" className={control} trailingIcon={<X className="h-3.5 w-3.5" />} aria-label={t('workspace.remove_tag_filter', { tag })} onClick={() => setTagFilters(current => current.filter(value => value !== tag))}>{tag}</Button>)}
                        <Select aria-label={t('workspace.protection')} className={`${control} bg-app-surface text-sm`} value={filters.protection ?? 'any'} onChange={event => setFilters({ ...filters, protection: event.target.value as FileSearchFilters['protection'] })}><option value="any">{t('common.all')}</option><option value="plain">{t('workspace.protection_plain')}</option><option value="protected">{t('settings.protected')}</option><option value="locked">{t('workspace.protection_locked')}</option><option value="unlocked">{t('workspace.protection_unlocked')}</option></Select>
                        <label className="quiet-control flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-app-border bg-app-surface px-3 text-sm text-app-text"><input type="checkbox" className="accent-app-accent" checked={favoritesOnly} onChange={event => setFavoritesOnly(event.target.checked)} />{t('common.favorites')}</label>
                    </div>
                    {saveSearchOpen && <form aria-label={t(editingSearchId ? 'workspace.edit_saved_search' : 'workspace.save_search')} className="flex flex-wrap gap-2 rounded-xl border border-app-border bg-app-surface p-3" onSubmit={event => { event.preventDefault(); const trimmedName = savedName.trim(); if (!trimmedName || busy) return; void perform(async isCurrent => { await workspace.mutate({ type: 'save_search', search: { id: editingSearchId ?? crypto.randomUUID(), name: trimmedName, query, filters, tags: tagFilters, folderKey: folder === 'all' ? null : folder === null ? 'saved' : String(folder), collectionId: collection, favoritesOnly } }); if (!isCurrent()) return; setSavedName(''); setSaveSearchOpen(false); setEditingSearchId(null); }); }}><label className="flex min-w-48 flex-1 items-center gap-2 text-sm">{t('common.name')}<Input required maxLength={120} value={savedName} onChange={event => setSavedName(event.target.value)} className={`${control} min-w-0 flex-1`} /></label><Button type="submit" variant="primary" className={control} disabled={busy}>{t('common.save')}</Button><Button type="button" variant="secondary" className={control} onClick={() => { setSaveSearchOpen(false); setEditingSearchId(null); }}>{t('common.cancel')}</Button><p className="w-full text-xs text-app-text-secondary">{t('workspace.search_rules', { query: query || '*', type: t(`workspace.types.${filters.type}`), size: t(`workspace.sizes.${filters.size}`), date: t(`workspace.dates.${filters.date}`), tags: tagFilters.join(', ') || '*', folder: folder === 'all' ? t('workspace.all_folders') : folder === null ? t('common.saved_messages') : folders.find(item => item.id === folder)?.name ?? String(folder), collection: activeCollection?.name ?? t('common.all'), favorites: t(favoritesOnly ? 'workspace.favorites_only' : 'common.all') })}</p></form>}
                    {localSearch.error && <p role="alert" className="text-sm text-app-danger">{t('workspace.error_operation')}</p>}
                    {localSearch.reply && <p role="status" className="text-xs text-app-text-secondary">{t(localSearch.reply.complete ? 'workspace.search_complete' : 'workspace.search_partial', { count: localSearch.reply.total })}{localSearch.reply.offline ? ` · ${t('settings.offline')}` : ''}</p>}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-app-text-secondary"><span>{t('workspace.result_count', { count: files.length })}</span><div className="flex gap-2"><Button variant="ghost" onClick={() => setSelected(new Set(files.map(file => file.key)))} className="min-h-11 rounded-lg px-3">{t('workspace.select_all')}</Button><Button variant="ghost" onClick={() => setSelected(new Set())} className="min-h-11 rounded-lg px-3">{t('workspace.clear_selection')}</Button></div></div>
                    {selected.size > 0 && <div ref={selectionControls} tabIndex={-1} className="space-y-3 rounded-2xl border border-app-accent/40 bg-app-selected p-3 outline-none">
                        <p className="flex items-center gap-2 text-sm font-medium"><Check className="h-4 w-4 text-app-accent-text" />{t('workspace.selected_count', { count: selectedFiles.length })}</p>
                        <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => void perform(prepareOffline)} disabled={busy || workspace.indexing} leadingIcon={<Download className="h-4 w-4" />} className={`${control} text-app-accent-text`}>{t('workspace.prepare_offline')}</Button><Select aria-label={t('workspace.choose_collection')} value={targetCollection} onChange={event => setTargetCollection(event.target.value)} className={`${control} min-w-40 bg-app-surface text-sm`}><option value="">{t('workspace.choose_collection')}</option>{data.collections.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select><Button variant="secondary" disabled={!targetCollection || busy} onClick={() => void perform(() => workspace.mutate({ type: 'assign', keys: [...selected], collection: targetCollection, add: true }))} leadingIcon={<FolderPlus className="h-4 w-4" />} className={control}>{t('workspace.add_to_collection')}</Button><Button variant="secondary" disabled={!targetCollection || busy} onClick={() => void perform(() => workspace.mutate({ type: 'assign', keys: [...selected], collection: targetCollection, add: false }))} className={control}>{t('workspace.remove_membership')}</Button>
                        {activeCollection && selectedFiles.length === 1 && isImageFile(selectedFiles[0].name) && <Button variant="secondary" disabled={busy} onClick={() => void perform(() => workspace.mutate({ type: 'save_collection', collection: { ...activeCollection, coverKey: selectedFiles[0].key } }))} className={control}>{t('workspace.use_cover')}</Button>}</div>
                        <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); const trimmedTag = tag.trim(); if (!trimmedTag || busy) return; void perform(async isCurrent => { await workspace.mutate({ type: 'tag', keys: [...selected], tag: trimmedTag, add: true }); if (isCurrent()) setTag(''); }); }}><Input aria-label={t('workspace.tag_name')} placeholder={t('workspace.tag_name')} required maxLength={40} value={tag} onChange={event => setTag(event.target.value)} className={`${control} min-w-36 flex-1 bg-app-surface text-sm`} /><Button type="submit" variant="secondary" disabled={busy || !tag.trim()} leadingIcon={<Tag className="h-4 w-4" />} className={control}>{t('workspace.add_tag')}</Button><Button variant="secondary" disabled={busy || !tag.trim()} onClick={() => { const trimmedTag = tag.trim(); if (!trimmedTag) return; void perform(async isCurrent => { await workspace.mutate({ type: 'tag', keys: [...selected], tag: trimmedTag, add: false }); if (isCurrent()) setTag(''); }); }} className={control}>{t('workspace.remove_tag')}</Button>{selectedFiles.some(file => isMediaFile(file.name)) && <Button variant="secondary" disabled={busy} onClick={() => void perform(addQueue)} className={control}>{t('workspace.add_queue')}</Button>}</form>
                        <p className="text-xs text-app-text-secondary">{t('workspace.collection_local')}</p>
                    </div>}
                    {activeCollection && (() => { const cover = data.files.find(file => file.key === activeCollection.coverKey); return cover ? <Surface className="flex items-center gap-4 rounded-2xl border border-app-border p-3"><div className="h-20 w-28 overflow-hidden rounded-xl"><WorkspaceThumbnail ownerId={owner} file={cover} /></div><div><h2 className="text-lg font-semibold">{activeCollection.name}</h2><p className="text-xs text-app-text-secondary">{t('workspace.cover_selected')}</p></div></Surface> : null; })()}
                    <MediaTimeline ownerId={owner} files={files} selected={selected} onSelect={select} onOpen={open} onFolder={onFolder} onFavorite={favorite} onOrganize={file => { setSelected(new Set([file.key])); requestAnimationFrame(() => { if (selectionControls.current?.isConnected) { selectionControls.current.scrollIntoView({ block: 'nearest' }); selectionControls.current.focus(); } }); }} gallery={tab === 'timeline'} />
                </div>
            </div>}
        </div>
        {slideshow && owner && <PhotoSlideshow ownerId={owner} files={slideshowFiles} initialKey={slideshow.key} autoPlay={slideshow.autoPlay} onClose={() => setSlideshow(null)} onFavorite={favorite} />}
    </div>;
}
