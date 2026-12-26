import i18n from '../../../i18n';
import { useEffect, useMemo, useRef, type MutableRefObject, type RefObject } from 'react';
import { Eye, HardDrive, Trash2, FolderOpen, Pencil, Play, FileText, Link, Copy, ArrowRightLeft, Star, Pin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TelegramFile, TelegramFolder } from '../../../types';
import { toast } from 'sonner';
import { describeFileActions, resolvePublicFolderUsername } from './fileActionDescriptors';
import { requestFileOrganization } from '../../../services/workspace';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    type DropdownMenuProps,
} from '../../ui/DropdownMenu';

export interface ContextMenuProps {
    x: number;
    y: number;
    file: TelegramFile;
    onClose: () => void;
    onDownload: () => void;
    onDelete: () => void;
    onPreview: () => void;
    onShare?: () => void;
    onRename?: () => void;
    onMove?: () => void;
    folders?: TelegramFolder[];
    activeFolderId?: number | null;
    onToggleFavorite?: () => void;
    onTogglePinned?: () => void;
    open?: boolean;
    onOpenChange?: DropdownMenuProps['onOpenChange'];
    onOpenChangeComplete?: (open: boolean) => void;
    menuDismissReadyRef?: MutableRefObject<boolean>;
    returnFocusTargetRef?: RefObject<HTMLElement | null>;
    align?: 'start' | 'end';
}

export function ContextMenu({
    x,
    y,
    file,
    onClose,
    onDownload,
    onDelete,
    onPreview,
    onShare,
    onRename,
    onMove,
    folders,
    activeFolderId,
    onToggleFavorite,
    onTogglePinned,
    open = true,
    onOpenChange,
    onOpenChangeComplete,
    menuDismissReadyRef,
    returnFocusTargetRef,
    align = 'start',
}: ContextMenuProps) {
    const { t } = useTranslation();
    const actions = describeFileActions(file);
    const skipReturnFocusRef = useRef(false);
    const lastCloseReasonRef = useRef<string | null>(null);

    useEffect(() => {
        if (open) {
            skipReturnFocusRef.current = false;
            lastCloseReasonRef.current = null;
        }
        if (!menuDismissReadyRef) return;
        menuDismissReadyRef.current = open;
        return () => {
            menuDismissReadyRef.current = false;
        };
    }, [menuDismissReadyRef, open]);

    const virtualAnchor = useMemo(
        () => ({
            getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }),
        }),
        [x, y],
    );

    const handleOpenChange: NonNullable<DropdownMenuProps['onOpenChange']> = (nextOpen, eventDetails) => {
        if (nextOpen) {
            skipReturnFocusRef.current = false;
            lastCloseReasonRef.current = null;
        } else {
            lastCloseReasonRef.current = eventDetails.reason;
        }
        if (onOpenChange) {
            onOpenChange(nextOpen, eventDetails);
        } else if (!nextOpen) {
            onClose();
        }
    };

    const runAction = (action?: () => void, opensOverlay = false) => {
        if (opensOverlay) {
            skipReturnFocusRef.current = true;
        }
        action?.();
    };

    const publicUsername = !actions.isFolder
        ? resolvePublicFolderUsername(file, folders, activeFolderId)
        : null;

    const handleCopyLink = async () => {
        if (!publicUsername) return;
        const url = `https://t.me/${publicUsername}/${file.id}`;
        try {
            await navigator.clipboard.writeText(url);
            toast.success(t('notifications.telegram_link_copied'));
        } catch {
            toast.error(t('notifications.copy_link_failed'));
        }
        onClose();
    };

    return (
        <DropdownMenu
            open={open}
            onOpenChange={handleOpenChange}
            onOpenChangeComplete={onOpenChangeComplete}
            modal={false}
        >
            <DropdownMenuContent
                anchor={virtualAnchor}
                positionMethod="fixed"
                side="bottom"
                align={align}
                sideOffset={2}
                collisionPadding={8}
                sticky
                aria-label={t('workspace.file_actions', { name: file.name })}
                className="flex !max-h-[min(70vh,var(--available-height))] !min-w-[220px] flex-col gap-0.5 !p-1.5"
                finalFocus={(closeType) => {
                    const skip = skipReturnFocusRef.current;
                    skipReturnFocusRef.current = false;
                    if (
                        skip
                        || lastCloseReasonRef.current === 'outside-press'
                        || lastCloseReasonRef.current === 'focus-out'
                    ) {
                        return false;
                    }
                    if (lastCloseReasonRef.current === 'escape-key' || (!skip && closeType === 'keyboard')) {
                        return returnFocusTargetRef?.current?.isConnected ? returnFocusTargetRef.current : true;
                    }
                    return false;
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
                onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                }}
            >
                <div
                    role="presentation"
                    className="mb-1 max-w-[208px] truncate border-b border-app-border-subtle px-3 py-1.5 text-metadata font-medium text-app-text-secondary"
                >
                    {file.name}
                </div>

                {!actions.isFolder && (
                    <DropdownMenuItem
                        className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start"
                        onClick={() => runAction(onPreview, true)}
                    >
                        {actions.previewAction === 'play' ? (
                            <>
                                <Play className="h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
                                {t('common.play')}
                            </>
                        ) : actions.previewAction === 'view_pdf' ? (
                            <>
                                <FileText className="h-4 w-4 shrink-0 text-app-danger" aria-hidden="true" />
                                {t('files.view_pdf')}
                            </>
                        ) : (
                            <>
                                <Eye className="h-4 w-4 shrink-0 text-app-info" aria-hidden="true" />
                                {t('files.preview')}
                            </>
                        )}
                    </DropdownMenuItem>
                )}

                {actions.isFolder && (
                    <DropdownMenuItem
                        className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start"
                        onClick={() => runAction(onPreview, false)}
                    >
                        <FolderOpen className="h-4 w-4 shrink-0 text-app-warning" aria-hidden="true" />
                        {t('files.open')}
                    </DropdownMenuItem>
                )}

                <DropdownMenuItem
                    className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start"
                    onClick={() => runAction(onDownload, true)}
                >
                    <HardDrive className="h-4 w-4 shrink-0 text-app-success" aria-hidden="true" />
                    {t('files.download')}
                </DropdownMenuItem>

                {!actions.isFolder && onToggleFavorite && (
                    <DropdownMenuItem
                        className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start"
                        onClick={() => runAction(onToggleFavorite, false)}
                    >
                        <Star
                            className={`h-4 w-4 shrink-0 ${file.is_favorite ? 'fill-app-warning text-app-warning' : 'text-app-warning'}`}
                            aria-hidden="true"
                        />
                        {file.is_favorite ? i18n.t('navigation_copy.favorite_remove') : i18n.t('navigation_copy.favorite_add')}
                    </DropdownMenuItem>
                )}

                {!actions.isFolder && (
                    <DropdownMenuItem
                        className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start"
                        onClick={() => runAction(() => {
                            requestFileOrganization(file, activeFolderId ?? null);
                            onClose();
                        }, true)}
                    >
                        <FolderOpen className="h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
                        {t('workspace.organize_file')}
                    </DropdownMenuItem>
                )}

                {!actions.isFolder && onTogglePinned && (
                    <DropdownMenuItem
                        className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start"
                        onClick={() => runAction(onTogglePinned, false)}
                    >
                        <Pin
                            className={`h-4 w-4 shrink-0 ${file.is_pinned ? 'fill-app-info text-app-info' : 'text-app-info'}`}
                            aria-hidden="true"
                        />
                        {file.is_pinned ? i18n.t('navigation_copy.unpin') : i18n.t('navigation_copy.pin')}
                    </DropdownMenuItem>
                )}

                {actions.canShare && onShare && (
                    <DropdownMenuItem
                        className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start"
                        onClick={() => runAction(onShare, true)}
                    >
                        <Link className="h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
                        {t('files.share_link')}
                    </DropdownMenuItem>
                )}

                {!actions.isFolder && (
                    publicUsername ? (
                        <DropdownMenuItem
                            className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start"
                            onClick={() => runAction(handleCopyLink, false)}
                        >
                            <Copy className="h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
                            {t('files.copy_telegram_link')}
                        </DropdownMenuItem>
                    ) : (
                        <DropdownMenuItem
                            disabled
                            title={i18n.t('navigation_copy.public_only')}
                            className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start text-app-text-secondary"
                        >
                            <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                            {t('files.copy_telegram_link')}
                        </DropdownMenuItem>
                    )
                )}

                {actions.canMove && onMove && (
                    <DropdownMenuItem
                        className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start"
                        onClick={() => runAction(onMove, true)}
                    >
                        <ArrowRightLeft className="h-4 w-4 shrink-0 text-app-warning" aria-hidden="true" />
                        {t('files.move_to_folder')}
                    </DropdownMenuItem>
                )}

                {actions.canRename && onRename && (
                    <DropdownMenuItem
                        className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start"
                        onClick={() => runAction(onRename, true)}
                    >
                        <Pencil className="h-4 w-4 shrink-0 text-app-info" aria-hidden="true" />
                        {t('files.rename')}
                    </DropdownMenuItem>
                )}

                {actions.canRename && !onRename && (
                    <DropdownMenuItem
                        disabled
                        className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start text-app-text-secondary"
                    >
                        <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {t('files.rename')}
                    </DropdownMenuItem>
                )}

                <DropdownMenuSeparator className="my-1" />

                <DropdownMenuItem
                    tone="danger"
                    className="min-h-9 gap-2.5 px-2.5 py-1.5 text-start data-[highlighted]:bg-app-danger/10"
                    onClick={() => runAction(onDelete, true)}
                >
                    <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {t('files.delete')}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

