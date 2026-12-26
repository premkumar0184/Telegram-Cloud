import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { ArrowDown, ArrowUp, ZoomIn, ZoomOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '../../ui/IconButton';
import { Popover, PopoverContent, type PopoverProps } from '../../ui/Popover';
import type { SortDirection, SortField } from './FileExplorer';
import { LazyTooltip } from './LazyTooltip';

export interface TopBarSortPopoverProps {
  open: boolean;
  onOpenChange: NonNullable<PopoverProps['onOpenChange']>;
  dismissReadyRef: MutableRefObject<boolean>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  sortField: SortField;
  sortDirection: SortDirection;
  onSortChange: (field: SortField) => void;
  viewMode: 'grid' | 'list';
  cardScale: number;
  onCardScaleChange: (scale: number) => void;
}

export function TopBarSortPopover({
  open,
  onOpenChange,
  dismissReadyRef,
  triggerRef,
  sortField,
  sortDirection,
  onSortChange,
  viewMode,
  cardScale,
  onCardScaleChange,
}: TopBarSortPopoverProps) {
  const { t } = useTranslation();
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

  return (
    <Popover open={open} onOpenChange={handleOpenChange} modal={false}>
      <PopoverContent
        anchor={triggerRef}
        positionMethod="fixed"
        side="bottom"
        align="end"
        sideOffset={6}
        collisionPadding={8}
        sticky
        aria-label={t('ui_copy.sort_files')}
        className="w-64 !p-1.5"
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
        <div className="px-2 pb-2 pt-1 text-badge font-medium text-app-text-tertiary">
          {t('ui_copy.sort_files')}
        </div>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label={t('ui_copy.sort_files')}>
          {(['name', 'size', 'date'] as const).map((field) => (
            <button
              key={field}
              type="button"
              aria-pressed={sortField === field}
              onClick={() => onSortChange(field)}
              className={`quiet-control flex h-8 min-w-0 items-center justify-center gap-1 px-1.5 text-metadata font-medium ${sortField === field ? 'bg-app-selected text-app-accent-text' : 'text-app-text-secondary hover:text-app-text'}`}
            >
              <span className="truncate">{t(`common.${field}`)}</span>
              {sortField === field && (
                sortDirection === 'asc'
                  ? <ArrowUp className="h-3 w-3 shrink-0" aria-hidden="true" />
                  : <ArrowDown className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
        {viewMode === 'grid' && (
          <>
            <div className="my-1 h-px bg-app-border-subtle" />
            <div className="flex h-8 items-center gap-1 px-1">
              <LazyTooltip label={t('common.zoom_out')} side="top">
                <IconButton
                  size="xs"
                  label={t('common.zoom_out')}
                  title={undefined}
                  onClick={() => onCardScaleChange(Math.max(0.5, cardScale - 0.25))}
                  disabled={cardScale <= 0.5}
                >
                  <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                </IconButton>
              </LazyTooltip>
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.25"
                value={cardScale}
                onChange={(event) => onCardScaleChange(parseFloat(event.target.value))}
                className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-app-border [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-app-accent-text"
                aria-label={t('ui_copy.thumbnail_size')}
              />
              <LazyTooltip label={t('common.zoom_in')} side="top">
                <IconButton
                  size="xs"
                  label={t('common.zoom_in')}
                  title={undefined}
                  onClick={() => onCardScaleChange(Math.min(2, cardScale + 0.25))}
                  disabled={cardScale >= 2}
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                </IconButton>
              </LazyTooltip>
              <span className="w-9 text-end text-badge tabular-nums text-app-text-tertiary">
                {Math.round(cardScale * 100)}%
              </span>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
