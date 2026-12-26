import { useEffect, useMemo, useRef, type MutableRefObject, type RefObject } from 'react';
import { Pencil, Trash2, EyeOff, Eye, Link } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { FolderGroup } from '../../../types';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    type DropdownMenuProps,
} from '../../ui';

export interface SidebarFolderMenuPoint {
    x: number;
    y: number;
}

export interface SidebarFolderMenuProps {
    open: boolean;
    onOpenChange: NonNullable<DropdownMenuProps['onOpenChange']>;
    onOpenChangeComplete?: (open: boolean) => void;
    menuDismissReadyRef?: MutableRefObject<boolean>;
    label: string;
    folderId: number;
    isPublic?: boolean;
    groups?: FolderGroup[];
    triggerRef: RefObject<HTMLButtonElement | null>;
    returnFocusTargetRef: RefObject<HTMLElement | null>;
    menuPoint: SidebarFolderMenuPoint | null;
    onRename?: () => void;
    onToggleVisibility?: () => void;
    onExportInvite?: () => void;
    onAssignFolderToGroup?: (folderId: number, groupId: number | null) => void;
    onDelete: () => void;
}

export function SidebarFolderMenu({
    open,
    onOpenChange,
    onOpenChangeComplete,
    menuDismissReadyRef,
    label,
    folderId,
    isPublic,
    groups,
    triggerRef,
    returnFocusTargetRef,
    menuPoint,
    onRename,
    onToggleVisibility,
    onExportInvite,
    onAssignFolderToGroup,
    onDelete,
}: SidebarFolderMenuProps) {
    const { t } = useTranslation();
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
        () =>
            menuPoint
                ? {
                    getBoundingClientRect: () =>
                        DOMRect.fromRect({ x: menuPoint.x, y: menuPoint.y, width: 0, height: 0 }),
                }
                : null,
        [menuPoint],
    );

    const handleOpenChange: NonNullable<DropdownMenuProps['onOpenChange']> = (nextOpen, eventDetails) => {
        if (nextOpen) {
            skipReturnFocusRef.current = false;
            lastCloseReasonRef.current = null;
        } else {
            lastCloseReasonRef.current = eventDetails.reason;
        }
        onOpenChange(nextOpen, eventDetails);
    };

    const runAction = (action?: () => void, opensOverlay = false) => {
        if (opensOverlay) {
            skipReturnFocusRef.current = true;
        }
        action?.();
    };

    const hasPrimaryActions = Boolean(onRename || onToggleVisibility || onExportInvite);
    const hasGroupSection = Boolean(onAssignFolderToGroup && groups && groups.length > 0);

    return (
        <DropdownMenu
            open={open}
            onOpenChange={handleOpenChange}
            onOpenChangeComplete={onOpenChangeComplete}
            modal={false}
        >
            <DropdownMenuContent
                anchor={virtualAnchor ?? triggerRef}
                positionMethod="fixed"
                side="bottom"
                align={menuPoint ? 'start' : 'end'}
                sideOffset={menuPoint ? 2 : 4}
                collisionPadding={8}
                sticky
                aria-label={t('files.folder_settings')}
                className="flex !max-h-[min(70vh,var(--available-height))] !min-w-[232px] flex-col gap-0.5 !p-1.5"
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
                    if (lastCloseReasonRef.current === 'escape-key' || closeType === 'keyboard') {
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
                    className="mb-1 max-w-[216px] truncate border-b border-app-border-subtle px-3 py-2 text-ui font-medium text-app-text-secondary"
                >
                    {label}
                </div>
                {onRename && (
                    <DropdownMenuItem
                        className="min-h-10 gap-3 px-3 py-2"
                        onClick={() => runAction(onRename, true)}
                    >
                        <Pencil className="h-4 w-4 shrink-0 text-app-info" aria-hidden="true" />
                        {t('files.rename')}
                    </DropdownMenuItem>
                )}
                {onToggleVisibility && (
                    <DropdownMenuItem
                        className="min-h-10 gap-3 px-3 py-2"
                        onClick={() => runAction(onToggleVisibility, Boolean(isPublic))}
                    >
                        {isPublic ? (
                            <>
                                <EyeOff className="h-4 w-4 shrink-0 text-app-warning" aria-hidden="true" />
                                {t('files.make_private')}
                            </>
                        ) : (
                            <>
                                <Eye className="h-4 w-4 shrink-0 text-app-success" aria-hidden="true" />
                                {t('files.make_public')}
                            </>
                        )}
                    </DropdownMenuItem>
                )}
                {onExportInvite && (
                    <DropdownMenuItem
                        className="min-h-10 gap-3 px-3 py-2"
                        onClick={() => runAction(onExportInvite)}
                    >
                        <Link className="h-4 w-4 shrink-0 text-app-accent-text" aria-hidden="true" />
                        {t('files.copy_link')}
                    </DropdownMenuItem>
                )}

                {hasGroupSection && onAssignFolderToGroup && groups && (
                    <>
                        {hasPrimaryActions && <DropdownMenuSeparator className="my-1.5" />}
                        <DropdownMenuGroup>
                            <DropdownMenuLabel className="px-3 py-1.5 text-badge font-medium text-app-text-tertiary">
                                {t('files.move_to_group')}
                            </DropdownMenuLabel>
                            <DropdownMenuItem
                                className="min-h-10 gap-3 px-3 py-2 text-metadata"
                                onClick={() => runAction(() => onAssignFolderToGroup(folderId, null))}
                            >
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-app-text-secondary" aria-hidden="true" />
                                {t('common.unassigned')}
                            </DropdownMenuItem>
                            {groups.map(group => (
                                <DropdownMenuItem
                                    key={group.id}
                                    className="min-h-10 gap-3 px-3 py-2 text-metadata"
                                    onClick={() => runAction(() => onAssignFolderToGroup(folderId, group.id))}
                                >
                                    <span
                                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                                        style={{ backgroundColor: group.color_hex }}
                                        aria-hidden="true"
                                    />
                                    <span className="truncate">{group.name}</span>
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuGroup>
                    </>
                )}

                {(hasPrimaryActions || hasGroupSection) && <DropdownMenuSeparator className="my-1.5" />}

                <DropdownMenuItem
                    tone="danger"
                    className="min-h-10 gap-3 px-3 py-2 data-[highlighted]:bg-app-danger/10"
                    onClick={() => runAction(onDelete, true)}
                >
                    <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {t('files.delete')}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
