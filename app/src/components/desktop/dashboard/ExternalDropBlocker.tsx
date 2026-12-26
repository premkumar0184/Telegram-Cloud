import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';

import type { DropUploadResult } from '../../../types';
import { DragDropOverlay } from './DragDropOverlay';

const LazyExternalDropFallbackDialog = lazy(() => import('./ExternalDropFallbackDialog'));

interface ExternalDropBlockerProps {
    currentFolderName: string;
    enabled?: boolean;
    onFilesDropped: (paths: string[]) => Promise<DropUploadResult> | DropUploadResult;
    onUploadClick?: () => void;
}

/**
 * Handles files dragged from the operating-system file manager. Tauri's native
 * event is the source of truth because browser File objects do not expose
 * portable absolute paths.
 */
export function ExternalDropBlocker({
    currentFolderName,
    enabled = true,
    onFilesDropped,
    onUploadClick,
}: ExternalDropBlockerProps) {
    const [isDragging, setIsDragging] = useState(false);
    const [detectedCount, setDetectedCount] = useState(0);
    const [showFallback, setShowFallback] = useState(false);
    const onFilesDroppedRef = useRef(onFilesDropped);
    const lastDropRef = useRef<{ signature: string; timestamp: number } | null>(null);

    onFilesDroppedRef.current = onFilesDropped;

    useEffect(() => {
        if (!enabled) {
            setShowFallback(false);
            setIsDragging(false);
            setDetectedCount(0);
            return;
        }

        // Browser-only development cannot turn dropped File objects into paths
        // the Rust upload command can read. Preserve the gesture and direct the
        // developer to the normal file picker instead.
        if (!isTauri()) {
            const handleDragEnter = (event: DragEvent) => {
                if (!event.dataTransfer?.types.includes('Files')) return;
                event.preventDefault();
                setDetectedCount(event.dataTransfer.items.length || event.dataTransfer.files.length);
                setIsDragging(true);
            };
            const handleDragOver = (event: DragEvent) => {
                if (!event.dataTransfer?.types.includes('Files')) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
            };
            const handleDragLeave = (event: DragEvent) => {
                if (event.relatedTarget !== null) return;
                setIsDragging(false);
                setDetectedCount(0);
            };
            const handleDrop = (event: DragEvent) => {
                if (!event.dataTransfer?.types.includes('Files')) return;
                event.preventDefault();
                setIsDragging(false);
                setDetectedCount(0);
                setShowFallback(true);
            };

            document.addEventListener('dragenter', handleDragEnter, true);
            document.addEventListener('dragover', handleDragOver, true);
            document.addEventListener('dragleave', handleDragLeave, true);
            document.addEventListener('drop', handleDrop, true);
            return () => {
                document.removeEventListener('dragenter', handleDragEnter, true);
                document.removeEventListener('dragover', handleDragOver, true);
                document.removeEventListener('dragleave', handleDragLeave, true);
                document.removeEventListener('drop', handleDrop, true);
            };
        }

        let disposed = false;
        let unlisten: (() => void) | undefined;

        getCurrentWebview().onDragDropEvent(async (event) => {
            if (disposed) return;

            switch (event.payload.type) {
                case 'enter':
                    setDetectedCount(event.payload.paths.length);
                    setIsDragging(event.payload.paths.length > 0);
                    break;
                case 'over':
                    break;
                case 'leave':
                    setIsDragging(false);
                    setDetectedCount(0);
                    break;
                case 'drop': {
                    setIsDragging(false);
                    setDetectedCount(0);
                    const paths = event.payload.paths.filter(path => path.trim().length > 0);
                    if (paths.length === 0) return;

                    // Guard against duplicate native delivery during webview/window
                    // transitions without suppressing a later intentional re-drop.
                    const signature = [...paths].sort().join('\u0000');
                    const now = Date.now();
                    const lastDrop = lastDropRef.current;
                    if (lastDrop && lastDrop.signature === signature && now - lastDrop.timestamp < 750) {
                        return;
                    }
                    lastDropRef.current = { signature, timestamp: now };

                    try {
                        await onFilesDroppedRef.current(paths);
                    } catch (error) {
                        console.error('[ExternalDropBlocker] Failed to queue dropped files:', error);
                    }
                    break;
                }
            }
        }).then(listener => {
            if (disposed) listener();
            else unlisten = listener;
        }).catch(error => {
            console.error('[ExternalDropBlocker] Failed to register native drop listener:', error);
            if (!disposed) setShowFallback(true);
        });

        return () => {
            disposed = true;
            unlisten?.();
        };
    }, [enabled]);

    return (
        <>
            {isDragging && (
                <DragDropOverlay
                    currentFolderName={currentFolderName}
                    fileCount={detectedCount}
                />
            )}

            {enabled && showFallback && (
                <Suspense fallback={null}>
                    <LazyExternalDropFallbackDialog
                        onClose={() => setShowFallback(false)}
                        onUploadClick={onUploadClick}
                    />
                </Suspense>
            )}
        </>
    );
}
