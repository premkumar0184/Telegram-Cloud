import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

interface UseMediaFullscreenOptions {
    getFullscreenElement: () => HTMLElement | null;
    onClose: () => void;
    preferDom?: boolean;
}

let activeFullscreenHooks = 0;
const setTauriFs = (v: boolean) => getCurrentWindow().setFullscreen(v).then(() => true, () => false);

export function useMediaFullscreen({ getFullscreenElement, onClose, preferDom = false }: UseMediaFullscreenOptions) {
    const [isFullscreen, setIsFullscreen] = useState(false);
    const isFullscreenRef = useRef(false);
    const tauriFsRef = useRef(false);
    const mutatedRef = useRef(false);
    const mutationSeqRef = useRef(0);
    const getElementRef = useRef(getFullscreenElement);
    getElementRef.current = getFullscreenElement;

    const setFs = useCallback((v: boolean) => {
        isFullscreenRef.current = v;
        setIsFullscreen(v);
    }, []);

    const enterFullscreen = useCallback(async () => {
        const seq = ++mutationSeqRef.current;
        const reqDom = async () => {
            try {
                const el = getElementRef.current();
                if (!el?.requestFullscreen) return false;
                await el.requestFullscreen({ navigationUI: 'hide' });
                return true;
            } catch { return false; }
        };
        const reqTauri = async () => (await setTauriFs(true)) && seq === mutationSeqRef.current ? (tauriFsRef.current = true) : false;

        if ((preferDom ? (await reqDom()) || (await reqTauri()) : (await reqTauri()) || (await reqDom())) && seq === mutationSeqRef.current) {
            mutatedRef.current = true;
            setFs(true);
        }
    }, [preferDom, setFs]);

    const exitFullscreen = useCallback(async () => {
        mutationSeqRef.current += 1;
        mutatedRef.current = true;
        if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
        tauriFsRef.current = false;
        await setTauriFs(false);
        setFs(false);
    }, [setFs]);

    const toggleFullscreen = useCallback(
        () => (isFullscreenRef.current ? exitFullscreen() : enterFullscreen()),
        [enterFullscreen, exitFullscreen],
    );

    useEffect(() => {
        activeFullscreenHooks += 1;
        let mounted = true;
        let unlistenFn: (() => void) | undefined;
        let domFs = Boolean(document.fullscreenElement);
        const sync = () => { if (mounted) setFs(tauriFsRef.current || domFs); };
        if (domFs) sync();

        const attach = async () => {
            const win = getCurrentWindow();
            try {
                const seq = mutationSeqRef.current;
                if (await win.isFullscreen() && !mutatedRef.current && seq === mutationSeqRef.current) {
                    tauriFsRef.current = true;
                    sync();
                }
            } catch {}
            const dispose = await win.onResized(async () => {
                const seq = mutationSeqRef.current;
                if (!mounted) return;
                try {
                    const fs = await win.isFullscreen();
                    if (mounted && seq === mutationSeqRef.current) {
                        tauriFsRef.current = fs;
                        sync();
                    }
                } catch {}
            });
            mounted ? (unlistenFn = dispose) : dispose();
        };
        void attach().catch(() => {});

        const onFsChange = () => {
            domFs = Boolean(document.fullscreenElement);
            sync();
        };
        document.addEventListener('fullscreenchange', onFsChange);

        return () => {
            mounted = false;
            unlistenFn?.();
            document.removeEventListener('fullscreenchange', onFsChange);
            activeFullscreenHooks -= 1;
            if (isFullscreenRef.current) {
                queueMicrotask(() => {
                    if (activeFullscreenHooks === 0) {
                        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
                        void setTauriFs(false);
                    }
                });
            }
        };
    }, [setFs]);

    const handleModalEscape = useCallback(() => {
        isFullscreenRef.current ? void exitFullscreen() : onClose();
    }, [exitFullscreen, onClose]);

    const handleClose = useCallback(() => {
        if (isFullscreenRef.current) void exitFullscreen();
        onClose();
    }, [exitFullscreen, onClose]);

    return {
        isFullscreen,
        exitFullscreen,
        toggleFullscreen,
        handleModalEscape,
        handleClose,
    };
}
