import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Folder, Heart, Plane, Briefcase, Film, BookOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Collection, SavedSearch, WorkspaceFile, WorkspaceMutation } from '../../services/workspace';
import { WorkspaceThumbnail } from './MediaTimeline';
import { Button, IconButton, Input, Select } from '../ui';

export const collectionIcons = { folder: Folder, heart: Heart, plane: Plane, briefcase: Briefcase, film: Film, book: BookOpen };
export const collectionColors = { blue: '#60a5fa', green: '#4ade80', amber: '#fbbf24', rose: '#fb7185', violet: '#a78bfa', slate: '#94a3b8' };
const control = 'min-h-11 w-full rounded-xl';

export function CollectionsPanel({ ownerId, files, collections, searches, active, onSelect, onSearch, onEditSearch, mutate, reportError }: {
    ownerId: string; files: WorkspaceFile[];
    collections: Collection[]; searches: SavedSearch[]; active: string | null;
    onSelect: (id: string | null) => void; onSearch: (search: SavedSearch) => void;
    onEditSearch: (search: SavedSearch) => void;
    mutate: (mutation: WorkspaceMutation) => Promise<void>; reportError: (error: unknown) => void;
}) {
    const { t } = useTranslation();
    const [editing, setEditing] = useState<Collection | null>(null);
    const [busy, setBusy] = useState(false);
    const mountedRef = useRef(true);
    const currentOwner = useRef(ownerId);
    currentOwner.current = ownerId;
    const epoch = useRef(0);
    const sequence = useRef(0);
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            epoch.current++;
        };
    }, []);
    useEffect(() => {
        epoch.current++;
        setEditing(null);
        setBusy(false);
    }, [ownerId]);
    const perform = async (operation: (isCurrent: () => boolean) => Promise<void>) => {
        const expectedOwner = ownerId;
        const expectedEpoch = epoch.current;
        const token = ++sequence.current;
        const isCurrent = () => mountedRef.current && currentOwner.current === expectedOwner && epoch.current === expectedEpoch;
        setBusy(true);
        try {
            await operation(isCurrent);
        } catch (error) {
            if (isCurrent()) reportError(error);
        } finally {
            if (isCurrent() && token === sequence.current) setBusy(false);
        }
    };
    return <aside aria-label={t('workspace.collections')} className="min-w-0 space-y-5 rounded-2xl border border-app-border bg-app-surface/60 p-3">
        <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">{t('workspace.collections')}</h2><IconButton label={t('workspace.create_collection')} onClick={() => setEditing({ id: crypto.randomUUID(), name: '', color: 'blue', icon: 'folder', coverKey: null })} className="min-h-11 min-w-11 rounded-xl text-app-text"><Plus className="h-4 w-4" /></IconButton></div>
        <button type="button" onClick={() => onSelect(null)} aria-pressed={active === null} className={`quiet-control min-h-11 w-full rounded-xl border px-3 text-start text-sm ${active === null ? 'border-app-accent bg-app-selected text-app-accent-text' : 'border-app-border bg-app-surface text-app-text'}`}>{t('common.all')}</button>
        <ul className="space-y-1">{collections.map(collection => {
            const Icon = collectionIcons[collection.icon as keyof typeof collectionIcons] || Folder;
            const cover = files.find(file => file.key === collection.coverKey);
            return <li key={collection.id} className="flex min-w-0 gap-1"><button type="button" aria-pressed={active === collection.id} onClick={() => onSelect(collection.id)} className={`quiet-control flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-3 text-start text-sm text-app-text ${active === collection.id ? 'bg-app-selected' : ''}`}>
                {cover ? <span className="h-9 w-12 shrink-0 overflow-hidden rounded-lg" data-testid={`collection-cover-${collection.id}`}><WorkspaceThumbnail ownerId={ownerId} file={cover} /></span> : <Icon className="h-4 w-4 shrink-0" style={{ color: collectionColors[collection.color as keyof typeof collectionColors] }} />}<span className="truncate">{collection.name}</span></button><IconButton label={t('workspace.edit_collection', { name: collection.name })} onClick={() => setEditing(collection)} className="min-h-11 min-w-11 rounded-xl"><Pencil className="h-3.5 w-3.5" /></IconButton></li>;
        })}</ul>
        {editing && <form onSubmit={event => { event.preventDefault(); const trimmedName = editing.name.trim(); if (busy || !trimmedName) return; const nextCollection = { ...editing, name: trimmedName }; void perform(async isCurrent => { await mutate({ type: 'save_collection', collection: nextCollection }); if (!isCurrent()) return; onSelect(nextCollection.id); setEditing(null); }); }} className="space-y-3 rounded-xl border border-app-border bg-app-surface p-3">
            <label className="block text-xs text-app-text-secondary">{t('common.name')}<Input autoFocus required maxLength={120} value={editing.name} onChange={event => setEditing({ ...editing, name: event.target.value })} className={`${control} mt-1 bg-app-surface-sunken/45 text-sm`} /></label>
            <label className="block text-xs text-app-text-secondary">{t('workspace.color')}<Select className={`${control} mt-1 text-sm`} value={editing.color} onChange={event => setEditing({ ...editing, color: event.target.value })}>{Object.keys(collectionColors).map(color => <option key={color} value={color}>{t(`workspace.colors.${color}`)}</option>)}</Select></label>
            <label className="block text-xs text-app-text-secondary">{t('workspace.icon')}<Select className={`${control} mt-1 text-sm`} value={editing.icon} onChange={event => setEditing({ ...editing, icon: event.target.value })}>{Object.keys(collectionIcons).map(icon => <option key={icon} value={icon}>{t(`workspace.icons.${icon}`)}</option>)}</Select></label>
            <div className="flex flex-wrap gap-2"><Button type="submit" variant="primary" disabled={busy} className="min-h-11 rounded-lg text-sm">{t('common.save')}</Button><Button variant="ghost" onClick={() => setEditing(null)} className="min-h-11 rounded-lg text-sm">{t('common.cancel')}</Button></div>
            {collections.some(c => c.id === editing.id) && <Button variant="danger" disabled={busy} onClick={() => { const targetId = editing.id; void perform(async isCurrent => { await mutate({ type: 'remove_collection', id: targetId }); if (!isCurrent()) return; if (active === targetId) onSelect(null); setEditing(null); }); }} leadingIcon={<Trash2 className="h-4 w-4" />} className="min-h-11 justify-start rounded-lg text-start text-xs">{t('workspace.remove_collection')}</Button>}
            <p className="text-xs leading-relaxed text-app-text-secondary">{t('workspace.collection_local')}</p>
        </form>}
        <div><h2 className="mb-2 text-sm font-semibold">{t('workspace.saved_searches')}</h2><ul className="space-y-1">{searches.map(search => <li key={search.id} className="flex min-w-0 items-center gap-1"><button type="button" onClick={() => onSearch(search)} className="quiet-control min-h-11 min-w-0 flex-1 truncate rounded-xl px-3 text-start text-sm text-app-text">{search.name}</button><IconButton onClick={() => onEditSearch(search)} label={t('workspace.edit_search', { name: search.name })} className="min-h-11 min-w-11 rounded-xl"><Pencil className="h-3.5 w-3.5" /></IconButton><IconButton disabled={busy} onClick={() => void perform(() => mutate({ type: 'remove_search', id: search.id }))} label={t('workspace.remove_search', { name: search.name })} className="min-h-11 min-w-11 rounded-xl"><Trash2 className="h-3.5 w-3.5" /></IconButton></li>)}</ul></div>
    </aside>;
}
