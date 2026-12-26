import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_SEARCH_FILTERS, type FileSearchFilters } from '../../../services/fileSearch';
import { Button } from '../../ui/Button';
import { Select } from '../../ui/FormControls';
import { IconButton } from '../../ui/IconButton';
import { Popover, PopoverClose, PopoverContent, type PopoverProps } from '../../ui/Popover';
import { LazyTooltip } from './LazyTooltip';

const filterField = 'search-filter-field text-xs font-medium text-app-text-secondary';

export interface TopBarFilterPopoverProps {
  open: boolean;
  onOpenChange: NonNullable<PopoverProps['onOpenChange']>;
  dismissReadyRef: MutableRefObject<boolean>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  anchorEl?: HTMLElement | null;
  searchFilters: FileSearchFilters;
  onSearchFiltersChange: (filters: FileSearchFilters) => void;
}

export function TopBarFilterPopover({
  open,
  onOpenChange,
  dismissReadyRef,
  triggerRef,
  anchorEl,
  searchFilters,
  onSearchFiltersChange,
}: TopBarFilterPopoverProps) {
  const { t } = useTranslation();
  const firstSelectRef = useRef<HTMLSelectElement | null>(null);
  const lastCloseReasonRef = useRef<string | null>(null);

  useEffect(() => {
    if (open) {
      lastCloseReasonRef.current = null;
    }
    dismissReadyRef.current = open;
    return () => {
      dismissReadyRef.current = false;
    };
  }, [dismissReadyRef, open]);

  const handleOpenChange: NonNullable<PopoverProps['onOpenChange']> = (nextOpen, eventDetails) => {
    if (nextOpen) {
      lastCloseReasonRef.current = null;
    } else {
      lastCloseReasonRef.current = eventDetails.reason;
    }
    onOpenChange(nextOpen, eventDetails);
  };

  const connectedAnchor = anchorEl && anchorEl.isConnected ? anchorEl : null;
  const resolvedAnchor = connectedAnchor ?? triggerRef;
  const isPillTrigger = Boolean(connectedAnchor && connectedAnchor !== triggerRef.current);

  return (
    <Popover open={open} onOpenChange={handleOpenChange} modal={false}>
      <PopoverContent
        id="search-filter-panel"
        anchor={resolvedAnchor}
        positionMethod="fixed"
        side="bottom"
        align={isPillTrigger ? 'start' : 'end'}
        sideOffset={8}
        collisionPadding={8}
        sticky
        aria-label={t('common.search_filters')}
        initialFocus={firstSelectRef}
        className="quiet-menu search-filter-panel !p-0 !max-h-[min(calc(100dvh-7rem),var(--available-height))]"
        finalFocus={() => {
          const reason = lastCloseReasonRef.current;
          return reason === 'escape-key' || reason === 'close-press'
            ? (triggerRef.current ?? true)
            : false;
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-app-border-subtle px-4 py-2">
          <span className="text-ui font-semibold text-app-text">{t('common.search_filters')}</span>
          <LazyTooltip label={t('common.close')} side="bottom">
            <PopoverClose
              render={
                <IconButton size="xs" label={t('common.close')} title={undefined}>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </IconButton>
              }
            />
          </LazyTooltip>
        </div>
        <div className="grid gap-3 p-4">
          <label className={filterField}>
            {t('ui_copy.search_scope')}
            <Select
              ref={firstSelectRef}
              value={searchFilters.scope}
              onChange={(event) => onSearchFiltersChange({ ...searchFilters, scope: event.target.value as FileSearchFilters['scope'] })}
              className="search-filter-select"
            >
              <option value="folder">{t('ui_copy.current_scope')}</option>
              <option value="all">{t('ui_copy.global_scope')}</option>
            </Select>
          </label>
          <label className={filterField}>
            {t('workspace.file_type')}
            <Select
              value={searchFilters.type}
              onChange={(event) => onSearchFiltersChange({ ...searchFilters, type: event.target.value as FileSearchFilters['type'] })}
              className="search-filter-select"
            >
              <option value="all">{t('workspace.types.all')}</option>
              <option value="image">{t('workspace.types.image')}</option>
              <option value="video">{t('workspace.types.video')}</option>
              <option value="audio">{t('workspace.types.audio')}</option>
              <option value="document">{t('workspace.types.document')}</option>
              <option value="archive">{t('workspace.types.archive')}</option>
              <option value="other">{t('workspace.types.other')}</option>
            </Select>
          </label>
          <label className={filterField}>
            {t('common.size')}
            <Select
              value={searchFilters.size}
              onChange={(event) => onSearchFiltersChange({ ...searchFilters, size: event.target.value as FileSearchFilters['size'] })}
              className="search-filter-select"
            >
              <option value="any">{t('workspace.sizes.any')}</option>
              <option value="small">{t('workspace.sizes.small')}</option>
              <option value="medium">{t('workspace.sizes.medium')}</option>
              <option value="large">{t('workspace.sizes.large')}</option>
            </Select>
          </label>
          <label className={filterField}>
            {t('common.date')}
            <Select
              value={searchFilters.date}
              onChange={(event) => onSearchFiltersChange({ ...searchFilters, date: event.target.value as FileSearchFilters['date'] })}
              className="search-filter-select"
            >
              <option value="any">{t('workspace.sizes.any')}</option>
              <option value="7d">{t('workspace.dates.7d')}</option>
              <option value="30d">{t('workspace.dates.30d')}</option>
              <option value="1y">{t('workspace.dates.1y')}</option>
            </Select>
          </label>
          <label className={filterField}>
            {t('workspace.protection')}
            <Select
              aria-label={t('workspace.protection')}
              value={searchFilters.protection ?? 'any'}
              onChange={(event) => onSearchFiltersChange({ ...searchFilters, protection: event.target.value as FileSearchFilters['protection'] })}
              className="search-filter-select"
            >
              <option value="any">{t('common.all')}</option>
              <option value="plain">{t('workspace.protection_plain')}</option>
              <option value="protected">{t('settings.protected')}</option>
              <option value="locked">{t('workspace.protection_locked')}</option>
              <option value="unlocked">{t('workspace.protection_unlocked')}</option>
            </Select>
          </label>
        </div>
        <div className="border-t border-app-border-subtle p-3">
          <Button className="w-full" onClick={() => onSearchFiltersChange(DEFAULT_SEARCH_FILTERS)}>
            {t('ui_copy.reset_filters')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
