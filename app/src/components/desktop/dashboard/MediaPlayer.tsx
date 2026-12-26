import {useTranslation} from 'react-i18next';
import { useEffect, useState, useRef } from 'react';
import { X, ChevronLeft, ChevronRight, Maximize2, Minimize2 } from 'lucide-react';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { TelegramFile } from '../../../types';
import { isVideoFile, isAudioFile } from '../../../utils';
import { AdaptiveMediaPlayer } from './AdaptiveMediaPlayer';
import { shouldHandleMediaShortcut } from '../../../services/mediaKeyboard';
import { isTopModal, useModalFocus } from '../../../hooks/useModalFocus';
import { useMediaFullscreen } from './useMediaFullscreen';
import { useDesktopPlayback } from '../../../hooks/useDesktopPlayback';
import { PlaybackControls } from '../playback/PlaybackControls';
import i18n from '../../../i18n';

interface StreamInfo {
    token: string;
    base_url: string;
    operation_token?: string | null;
}

interface MediaPlayerProps {
    file: TelegramFile;
    onClose: () => void;
    onNext?: () => void;
    onPrev?: () => void;
    currentIndex?: number;
    totalItems?: number;
    activeFolderId: number | null;
    ownerId?: string;
    restart?: boolean;
    onPlayFile?: (file: TelegramFile) => void;
    /** Path returned by the account-scoped offline file service. */
    localPath?: string;
}

const KBD_CLS = 'px-1 py-0.5 rounded bg-white/10 text-white/70 text-[9px] font-mono';
const NAV_CLS = 'viewer-navigation absolute top-1/2 z-10 -translate-y-1/2 disabled:pointer-events-none disabled:opacity-0';

function isMp4Video(name: string): boolean {
    return name.toLowerCase().endsWith('.mp4');
}

export function MediaPlayer({ file, onClose, onNext, onPrev, currentIndex, totalItems, activeFolderId, ownerId, restart, onPlayFile, localPath }: MediaPlayerProps) {
    useTranslation();
    const [streamInfo, setStreamInfo] = useState<StreamInfo | null>(null);
    const overlayRef = useRef<HTMLDivElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const sourceFolder = file.folder_id === undefined ? activeFolderId : file.folder_id;
    const playback = useDesktopPlayback(file, sourceFolder, ownerId, restart, onPlayFile);
    const { isFullscreen, toggleFullscreen, handleModalEscape, handleClose } = useMediaFullscreen({
        getFullscreenElement: () => containerRef.current,
        onClose,
    });

    useEffect(() => {
        let cancelled = false;
        setStreamInfo(null);
        if (localPath) return;
        invoke<StreamInfo>('cmd_get_stream_info').then(info => {
            if (!cancelled) setStreamInfo(info);
        }).catch(() => {});
        return () => { cancelled = true; };
    }, [localPath]);

    const folderIdParam = sourceFolder !== null ? sourceFolder.toString() : 'home';
    const streamCredential = streamInfo?.operation_token
        ? `&credential=${encodeURIComponent(streamInfo.operation_token)}`
        : '';
    const streamUrl = localPath ? convertFileSrc(localPath) : streamInfo
        ? `${streamInfo.base_url}/stream/${folderIdParam}/${file.id}?token=${encodeURIComponent(streamInfo.token)}${streamCredential}`
        : null;

    const isVideo = isVideoFile(file.name);
    const isAudio = isAudioFile(file.name);
    const isMp4 = isMp4Video(file.name);
    const usesAdaptive = isMp4 && Boolean(streamUrl) && !localPath;

    useModalFocus(overlayRef, handleModalEscape, !usesAdaptive);

    useEffect(() => {
        // The adaptive child owns its own controls. Keeping this listener alive
        // while it is mounted toggles playback twice for a single keypress.
        if (isMp4 && streamUrl && !localPath) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!shouldHandleMediaShortcut(e) || !isTopModal(overlayRef.current)) return;

            const key = e.key.toLowerCase();
            const isRtl = document.documentElement.dir === 'rtl';

            if (e.key === 'ArrowRight') {
                e.preventDefault();
                (isRtl ? onPrev : onNext)?.();
                return;
            }

            if (e.key === 'ArrowLeft') {
                e.preventDefault();
                (isRtl ? onNext : onPrev)?.();
                return;
            }

            if (key === 'l') {
                e.preventDefault();
                onNext?.();
                return;
            }

            if (key === 'j') {
                e.preventDefault();
                onPrev?.();
                return;
            }

            if (key === 'f') {
                e.preventDefault();
                toggleFullscreen();
            }

            if (key === 'm') {
                e.preventDefault();
                const media = containerRef.current?.querySelector('video, audio') as HTMLMediaElement | null;
                if (media) {
                    media.muted = !media.muted;
                }
            }

            if (e.key === ' ') {
                e.preventDefault();
                const media = containerRef.current?.querySelector('video, audio') as HTMLMediaElement | null;
                if (media) {
                    media.paused ? media.play().catch(() => {}) : media.pause();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isMp4, streamUrl, localPath, onNext, onPrev, toggleFullscreen]);

    // MP4 files: use adaptive streaming with quality controls + throttling
    if (isMp4 && streamUrl && !localPath) {
        return (
            <AdaptiveMediaPlayer
                file={file}
                streamUrl={streamUrl}
                activeFolderId={sourceFolder}
                onClose={handleClose}
                onNext={onNext}
                onPrev={onPrev}
                currentIndex={currentIndex}
                totalItems={totalItems}
                playback={playback}
            />
        );
    }

    return (
        <div ref={overlayRef} role="dialog" aria-modal="true" aria-label={file.name} tabIndex={-1} className={`viewer-overlay fixed inset-0 z-[275] ${isFullscreen ? 'p-0' : 'flex items-center justify-center p-4'}`} onClick={handleClose}>
            <div ref={containerRef} className={`relative ${isFullscreen ? 'w-full h-full' : 'media-viewer-shell w-full max-w-6xl flex flex-col items-center'}`} onClick={e => e.stopPropagation()}>
                <div className={`viewer-toolbar z-30 ${isFullscreen ? 'absolute end-4 top-4' : 'relative mb-2 self-end shrink-0'}`}>
                    <button
                        type="button"
                        onClick={toggleFullscreen}
                        className="viewer-control"
                        title={i18n.t(isFullscreen ? 'viewer.exit_fullscreen_shortcut' : 'viewer.fullscreen_shortcut')}
                        aria-label={i18n.t(isFullscreen ? 'workspace.exit_fullscreen' : 'viewer.enter_fullscreen')}
                    >
                        {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
                    </button>
                    <button
                        type="button"
                        onClick={handleClose}
                        className="viewer-control"
                        title={i18n.t('viewer.close_shortcut')}
                        aria-label={i18n.t('viewer.close_player')}
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
                <button
                    type="button"
                    onClick={onPrev}
                    disabled={!onPrev}
                    className={`${NAV_CLS} ${isFullscreen ? 'start-4' : 'start-2'}`}
                    title={i18n.t('viewer.previous_shortcut')}
                    aria-label={i18n.t('viewer.previous_file')}
                >
                    <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
                </button>

                <button
                    type="button"
                    onClick={onNext}
                    disabled={!onNext}
                    className={`${NAV_CLS} ${isFullscreen ? 'end-4' : 'end-2'}`}
                    title={i18n.t('viewer.next_shortcut')}
                    aria-label={i18n.t('viewer.next_file')}
                >
                    <ChevronRight className="h-5 w-5 rtl:rotate-180" />
                </button>

                <div className={`flex items-center justify-center overflow-hidden bg-black ${isFullscreen ? 'h-full w-full rounded-none shadow-none' : 'viewer-panel media-viewer-stage aspect-video w-full'}`}>
                    {!streamUrl ? (
                        <div className="flex flex-col items-center gap-4 text-white">
                            <div className="w-10 h-10 border-4 border-app-accent border-t-transparent rounded-full animate-spin"></div>
                            <p>{i18n.t('viewer.preparing_stream')}</p>
                        </div>
                    ) : isVideo ? (
                        <video
                            ref={playback.attachMedia}
                            src={streamUrl}
                            controls
                            controlsList="nodownload"
                            autoPlay
                            className="w-full h-full object-contain"
                        />
                    ) : isAudio ? (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-app-accent/20 to-black">
                            <div className={`${isFullscreen ? 'w-32 h-32 mb-8' : 'media-viewer-audio-art'} rounded-full border border-white/10 bg-white/10 flex items-center justify-center shadow-xl`}>
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-1/2 h-1/2 text-app-accent-text" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>
                            </div>
                            <audio ref={playback.attachMedia} src={streamUrl} controls autoPlay className="w-full max-w-md" />
                        </div>
                    ) : (
                        <div className="text-white">{i18n.t('viewer.unsupported_media')}</div>
                    )}
                </div>

                {!isFullscreen && <div className="media-viewer-file-info w-full text-start">
                    <h3 className="truncate text-ui font-medium text-white" title={file.name}>{file.name}</h3>
                    <p className="text-metadata text-white/70">
                        {i18n.t(localPath ? 'playback.offline_source' : 'playback.remote_source')}
                        {typeof currentIndex === 'number' && typeof totalItems === 'number' && totalItems > 0 && (
                            <span className="ms-2">• {currentIndex + 1}/{totalItems}</span>
                        )}
                    </p>
                </div>}

                {!isFullscreen && <PlaybackControls playback={playback} />}

                {/* Keyboard shortcut hints */}
                {!isFullscreen && <div className="media-viewer-shortcuts flex flex-wrap items-center justify-center text-[10px] text-white/70 select-none">
                    {([
                        ['← →', i18n.t('viewer.navigate')],
                        [i18n.t('viewer.space'), i18n.t('viewer.play_pause')],
                        ['F', i18n.t('workspace.fullscreen')],
                        ['Esc', i18n.t('common.close')],
                        ['M', i18n.t('viewer.mute')],
                    ] as const).map(([k, label]) => (
                        <span key={k} className="flex items-center gap-1"><kbd className={KBD_CLS}>{k}</kbd> {label}</span>
                    ))}
                </div>}
            </div>
        </div>
    );
}
