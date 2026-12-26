import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import {
  FolderPlus,
  Globe,
  HardDrive,
  HelpCircle,
  Keyboard,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  type DropdownMenuProps,
} from '../../ui/DropdownMenu';

const menuIcon = 'h-3.5 w-3.5 shrink-0 text-app-text-secondary';

export interface TopBarMoreMenuProps {
  open: boolean;
  onOpenChange: NonNullable<DropdownMenuProps['onOpenChange']>;
  dismissReadyRef: MutableRefObject<boolean>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNewFolderClick: () => void;
  onDownloadFolder: () => void;
  onRemoteUploadClick: () => void;
  onShowShortcuts: () => void;
  onShowHelp: () => void;
  onSettingsClick: () => void;
}

export function TopBarMoreMenu({
  open,
  onOpenChange,
  dismissReadyRef,
  triggerRef,
  theme,
  onToggleTheme,
  onNewFolderClick,
  onDownloadFolder,
  onRemoteUploadClick,
  onShowShortcuts,
  onShowHelp,
  onSettingsClick,
}: TopBarMoreMenuProps) {
  const { t } = useTranslation();
  const skipReturnFocusRef = useRef(false);
  const lastCloseReasonRef = useRef<string | null>(null);

  useEffect(() => {
    if (open) {
      skipReturnFocusRef.current = false;
      lastCloseReasonRef.current = null;
    }
    dismissReadyRef.current = open;
    return () => {
      dismissReadyRef.current = false;
    };
  }, [dismissReadyRef, open]);

  const handleOpenChange: NonNullable<DropdownMenuProps['onOpenChange']> = (nextOpen, eventDetails) => {
    if (nextOpen) {
      skipReturnFocusRef.current = false;
      lastCloseReasonRef.current = null;
    } else {
      lastCloseReasonRef.current = eventDetails.reason;
    }
    onOpenChange(nextOpen, eventDetails);
  };

  const runAction = (action: () => void, opensOverlay = false) => {
    if (opensOverlay) {
      skipReturnFocusRef.current = true;
    }
    action();
  };

  return (
    <DropdownMenu open={open} onOpenChange={handleOpenChange} modal={false}>
      <DropdownMenuContent
        anchor={triggerRef}
        positionMethod="fixed"
        side="bottom"
        align="end"
        sideOffset={6}
        collisionPadding={8}
        sticky
        aria-label={t('common.preferences')}
        className="flex w-56 flex-col gap-0.5 !p-1.5"
        finalFocus={(closeType) => {
          const skip = skipReturnFocusRef.current;
          skipReturnFocusRef.current = false;
          const reason = lastCloseReasonRef.current;
          if (skip || !reason || reason === 'outside-press' || reason === 'focus-out') {
            return false;
          }
          if (reason === 'escape-key' || closeType === 'keyboard') {
            return triggerRef.current ?? true;
          }
          return false;
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <DropdownMenuItem onClick={() => runAction(onNewFolderClick, true)}>
          <FolderPlus className={menuIcon} aria-hidden="true" />
          {t('common.create_folder')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => runAction(onDownloadFolder, false)}>
          <HardDrive className={menuIcon} aria-hidden="true" />
          {t('files.download_folder')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => runAction(onRemoteUploadClick, true)}>
          <Globe className={menuIcon} aria-hidden="true" />
          {t('files.remote_upload')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => runAction(onToggleTheme, false)}>
          {theme === 'dark' ? (
            <Sun className={menuIcon} aria-hidden="true" />
          ) : (
            <Moon className={menuIcon} aria-hidden="true" />
          )}
          {theme === 'dark' ? t('common.light_mode') : t('common.dark_mode')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => runAction(onShowShortcuts, true)}>
          <Keyboard className={menuIcon} aria-hidden="true" />
          {t('ui_copy.keyboard_shortcuts')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => runAction(onShowHelp, true)}>
          <HelpCircle className={menuIcon} aria-hidden="true" />
          {t('ui_copy.help_faq')}
        </DropdownMenuItem>
        <DropdownMenuSeparator className="my-1" />
        <DropdownMenuItem onClick={() => runAction(onSettingsClick, true)}>
          <Settings className={menuIcon} aria-hidden="true" />
          {t('common.preferences')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
