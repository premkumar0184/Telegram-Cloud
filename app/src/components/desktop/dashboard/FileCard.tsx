import {useTranslation} from 'react-i18next';
import { sourceFolder } from '../../../services/fileIdentity';
import { useCallback, useState, useEffect, useSyncExternalStore } from 'react';
import { Folder, Eye, Download, Trash2, Link, Check } from 'lucide-react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { TelegramFile } from '../../../types';
import { forgetThumbnail, getCachedThumbnail, loadThumbnail, subscribeImageCache, imageCacheVersion } from '../../../services/imagePreviewCache';
import { FileTypeIcon } from '../../shared/FileTypeIcon';
import { useVideoMetadata } from '../../../hooks/useVideoMetadata';
import { useCachedVariants } from '../../../hooks/useCachedVariants';
import { VideoMetaBadge } from '../../shared/VideoMetaBadge';
import { Skeleton } from '../../ui';
import { EncryptionBadge } from '../../shared/EncryptionBadge';
import { describeFileActions } from './fileActionDescriptors';
import i18n from '../../../i18n';

interface FileCardProps {
    file: TelegramFile;
    onDelete: () => void;
    onDownload: () => void;
    onPreview?: () => void;
    onShare?: () => void;
    isSelected: boolean;
    onClick?: (e: React.MouseEvent) => void;
    onContextMenu?: (e: React.MouseEvent) => void;
    activeFolderId?: number | null;
    height?: number;
    onToggleSelection?: () => void;
    selectedIds?: number[];
    disableDrag?: boolean;
}

// Check if file is an image type that can have a thumbnail
function hasThumbnail(filename: string): boolean {
    const ext = filename.split('.').pop()?.toLowerCase() || '';
    return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v'].includes(ext);
}


export function FileCard({ file, onDelete, onDownload, onPreview, onShare, isSelected, onClick, onContextMenu, activeFolderId, height, onToggleSelection, selectedIds, disableDrag = false }: FileCardProps) {
    const { t } = useTranslation();
    const sourceFolderId = sourceFolder(file, activeFolderId ?? null);
    const thumbnailVersion = useSyncExternalStore(subscribeImageCache, imageCacheVersion, imageCacheVersion);
    const actions = describeFileActions(file);
    const { isFolder } = actions;
    const canShowThumbnail =
        !isFolder
        && hasThumbnail(file.name)
        && (!file.encryption_state || file.encryption_state === 'plain' || file.encryption_state === 'encrypted_unlocked');
    const [thumbnail, setThumbnail] = useState<string | null>(null);
    const [thumbnailLoading, setThumbnailLoading] = useState(false);
    const [thumbnailReady, setThumbnailReady] = useState(false);
    const fileIds = selectedIds?.includes(file.id) ? selectedIds : [file.id];
    const {
        attributes,
        listeners,
        setNodeRef: setDraggableNodeRef,
        isDragging,
    } = useDraggable({
        id: `telegram-file-${file.folder_id ?? 'home'}-${file.id}`,
        disabled: isFolder || disableDrag,
        data: { kind: 'telegram-files', fileIds, label: file.name },
    });
    const {
        setNodeRef: setDroppableNodeRef,
        isOver,
        active: dragActive,
    } = useDroppable({
        id: `content-folder-${file.id}`,
        disabled: !isFolder,
        data: { kind: 'content-folder', folderId: file.id },
    });
    const setNodeRef = useCallback((node: HTMLDivElement | null) => {
        setDraggableNodeRef(node);
        setDroppableNodeRef(node);
    }, [setDraggableNodeRef, setDroppableNodeRef]);
    const isFileDragOver = isFolder && isOver && dragActive?.data.current?.kind === 'telegram-files';

    // Lazy video metadata badge (.mp4 only)
    const { data: videoMeta, isLoading: videoMetaLoading } = useVideoMetadata(
        file.id,
        sourceFolderId,
        file.name,
    );

    // Cached HLS variants
    const { data: cachedVariants } = useCachedVariants(
        file.id,
        sourceFolderId,
        file.name,
    );
    const cachedQualities = (cachedVariants || []).filter(v => v.available).map(v => v.quality);

    // Lazy load thumbnail for image files
    useEffect(() => {
        if (!canShowThumbnail) {
            setThumbnail(null);
            setThumbnailLoading(false);
            setThumbnailReady(false);
            return;
        }

        let cancelled = false;
        const cached = getCachedThumbnail(file.id, sourceFolderId);
        setThumbnail(cached);
        setThumbnailLoading(!cached);
        setThumbnailReady(Boolean(cached));

        loadThumbnail(file.id, sourceFolderId).then((result) => {
            if (!cancelled && result) {
                if (result !== cached) setThumbnailReady(false);
                setThumbnail(result);
            }
        }).catch(() => {
            // Silently fail - will show icon instead
        }).finally(() => {
            if (!cancelled) setThumbnailLoading(false);
        });

        return () => { cancelled = true; };
    }, [file.id, file.name, file.encryption_state, sourceFolderId, isFolder, thumbnailVersion]);

    const visibleThumbnail = canShowThumbnail ? thumbnail : null;

    return (
        <div
            ref={setNodeRef}
            className="file-card-container relative h-full min-w-0 overflow-hidden"
            style={{ opacity: isDragging ? 0.45 : undefined }}
            {...(!isFolder ? attributes : {})}
            {...(!isFolder ? listeners : {})}
            onKeyDown={event => { if (!isFolder && event.target === event.currentTarget && !(event.key === 'Enter' && !dragActive)) listeners?.onKeyDown?.(event); }}
            aria-disabled={undefined}
            aria-pressed={undefined}
            role="group"
            aria-label={file.name}
            onContextMenu={onContextMenu}
            onClick={onClick}
        >
            <div
                className={`group relative h-full w-full min-w-0 cursor-pointer overflow-hidden rounded-container border transition-[border-color,background-color,box-shadow]
                ${isSelected ? 'border-app-accent bg-app-selected ring-1 ring-app-accent' : 'border-app-border-subtle bg-app-surface/60 hover:border-app-border hover:bg-app-surface-raised/85'}
                ${isFileDragOver ? 'bg-app-selected ring-2 ring-app-accent' : ''}`}
                style={height ? { height: `${height}px` } : { aspectRatio: '4/3' }}
            >
                {/* Thumbnail or Icon */}
                {visibleThumbnail ? (
                    <div className="absolute inset-0">
                        {!thumbnailReady && <Skeleton className="absolute inset-0 rounded-none" />}
                        <img
                            src={visibleThumbnail}
                            alt={file.name}
                            loading="lazy"
                            decoding="async"
                            className={`h-full w-full object-cover transition-opacity duration-300 motion-reduce:transition-none ${thumbnailReady ? 'opacity-100' : 'opacity-0'}`}
                            onLoad={() => setThumbnailReady(true)}
                            onError={() => {
                                forgetThumbnail(file.id, sourceFolderId);
                                setThumbnail(null);
                                setThumbnailReady(false);
                            }}
                        />
                    </div>
                ) : (
                    <div className="file-card-icon absolute inset-x-0 bottom-12 top-0 flex items-center justify-center p-3">
                        {isFolder ? (
                            <Folder className="h-10 w-10 max-h-full max-w-full shrink-0 text-app-accent-text" strokeWidth={1.6} aria-hidden="true" />
                        ) : thumbnailLoading && canShowThumbnail ? (
                            <Skeleton className="h-10 w-10 shrink-0" />
                        ) : (
                            <FileTypeIcon filename={file.name} size="lg" className="h-10 w-10 max-h-full max-w-full shrink-0" />
                        )}
                    </div>
                )}

                {/* Selection Checkmark */}
                <button
                    type="button"
                    aria-label={isSelected ? `Deselect ${file.name}` : t('workspace.select_file', { name: file.name })}
                    aria-pressed={isSelected}
                    disabled={!onToggleSelection}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                        e.stopPropagation();
                        if (onToggleSelection) onToggleSelection();
                    }}
                    className={`absolute start-2 top-2 z-10 flex h-[22px] w-[22px] items-center justify-center rounded-full border transition-opacity ${
                        !onToggleSelection
                            ? 'pointer-events-none opacity-0'
                            : isSelected
                                ? 'cursor-pointer border-app-accent bg-app-accent text-app-accent-contrast'
                                : 'cursor-pointer border-app-border-strong bg-app-surface-raised/90 text-app-text-secondary shadow-sm opacity-0 hover:border-app-accent hover:text-app-text group-hover:opacity-100 focus-visible:opacity-100'
                    }`}
                >
                    {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                </button>

                {/* File info overlay at bottom */}
                <div className={`file-card-info absolute inset-x-0 bottom-0 z-[1] min-h-12 overflow-hidden px-2.5 py-2 ${visibleThumbnail ? 'bg-black/80 text-white' : 'text-app-text'}`}>
                    <h2 className="block w-full min-w-0 truncate text-ui font-medium" title={file.name}>{file.name}</h2>
                    <div className="file-card-metadata mt-0.5 flex h-4 w-full min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap">
                        <p className={`shrink-0 text-metadata tabular-nums ${visibleThumbnail ? 'text-white/90' : 'text-app-text-secondary'}`}>{file.sizeStr}</p>
                        <EncryptionBadge state={file.encryption_state ?? 'plain'} className="shrink-0" />
                        <VideoMetaBadge metadata={videoMeta} isLoading={videoMetaLoading} tone={visibleThumbnail ? 'overlay' : 'default'} />
                        {cachedQualities.length > 0 && (
                            <span className="inline-flex min-w-0 items-center gap-0.5 overflow-hidden">
                                {cachedQualities.map(q => (
                                    <span key={q} className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-badge font-medium tabular-nums ${visibleThumbnail ? 'bg-emerald-950/90 text-emerald-200' : 'border border-app-success/20 bg-app-success/10 text-app-text'}`}>
                                        <Check className="h-2.5 w-2.5" aria-hidden="true" />
                                        {q}
                                    </span>
                                ))}
                            </span>
                        )}
                    </div>
                </div>

                {/* Quick actions on hover */}
                <div className="file-card-actions absolute end-2 top-2 z-10 flex max-w-[calc(100%-2.75rem)] gap-0.5 overflow-hidden rounded-control border border-app-border bg-app-surface-raised p-0.5 text-app-text-secondary opacity-0 shadow-[var(--shadow-raised)] transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    <button type="button" aria-label={i18n.t('common.action_name',{action:i18n.t('files.preview'),name:file.name})} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); if (onPreview) onPreview() }} className="file-action-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-app-text-secondary transition-colors hover:bg-app-hover hover:text-app-text" title={i18n.t("files.preview")}>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" aria-label={i18n.t('common.action_name',{action:i18n.t('files.download'),name:file.name})} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onDownload() }} className="file-action-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-app-text-secondary transition-colors hover:bg-app-hover hover:text-app-text" title={i18n.t("files.download")}>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    {actions.canShare && onShare && (
                        <button type="button" aria-label={i18n.t('common.action_name',{action:i18n.t('files.share'),name:file.name})} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onShare() }} className="file-action-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-app-text-secondary transition-colors hover:bg-app-hover hover:text-app-text" title={i18n.t("files.share")}>
                            <Link className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                    )}
                    <button type="button" aria-label={i18n.t('common.action_name',{action:i18n.t('files.delete'),name:file.name})} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onDelete() }} className="file-action-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-app-text-secondary transition-colors hover:bg-app-danger/10 hover:text-app-danger" title={i18n.t("files.delete")}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                </div>
            </div>
        </div>
    )
}
