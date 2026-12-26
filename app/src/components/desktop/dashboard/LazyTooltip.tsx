import {
  cloneElement,
  lazy,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactElement,
  type Ref,
  type RefObject,
} from 'react';
import { LazyFeatureBoundary } from '../../shared/LazyFeatureBoundary';

type TooltipSide = 'top' | 'bottom' | 'left' | 'right';
type TooltipAlign = 'start' | 'center' | 'end';

interface LazyTooltipPopupProps {
  open: boolean;
  onClose: () => void;
  triggerRef: RefObject<HTMLElement | null>;
  label: string;
  side: TooltipSide;
  sideOffset: number;
  align: TooltipAlign;
  tooltipId: string;
  onPopupMountedChange: (mounted: boolean) => void;
}

const LazyTooltipView = lazy(() =>
  import('../../ui/Tooltip').then(({ Tooltip, TooltipContent }) => ({
    default: function LazyTooltipPopup({
      open,
      onClose,
      triggerRef,
      label,
      side,
      sideOffset,
      align,
      tooltipId,
      onPopupMountedChange,
    }: LazyTooltipPopupProps) {
      const handlePopupRef = useCallback(
        (node: HTMLDivElement | null) => onPopupMountedChange(Boolean(node)),
        [onPopupMountedChange],
      );

      return (
        <Tooltip
          open={open}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) onClose();
          }}
          disableHoverablePopup
        >
          <TooltipContent
            anchor={triggerRef}
            positionMethod="fixed"
            side={side}
            sideOffset={sideOffset}
            align={align}
            collisionPadding={8}
            sticky
            id={tooltipId}
            ref={handlePopupRef}
            className="pointer-events-none"
          >
            {label}
          </TooltipContent>
        </Tooltip>
      );
    },
  })),
);

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') {
    ref(value);
  } else if (ref && typeof ref === 'object') {
    (ref as { current: T | null }).current = value;
  }
}

interface ActiveTooltipEntry {
  isVisible: () => boolean;
  dismiss: () => void;
}

const activeTooltipEntries = new Set<ActiveTooltipEntry>();

export function dismissActiveTooltips() {
  for (const entry of Array.from(activeTooltipEntries)) {
    entry.dismiss();
  }
}

function hasExternalModal(triggerEl: HTMLElement | null): boolean {
  return Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'),
  ).some(
    (el) =>
      el.isConnected
      && el.getClientRects().length > 0
      && !el.closest('[hidden], [inert], [data-closed]')
      && (!triggerEl || !el.contains(triggerEl)),
  );
}

function handleTooltipWindowEscape(event: globalThis.KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
  let consumed = false;
  for (const entry of Array.from(activeTooltipEntries)) {
    if (entry.isVisible()) {
      consumed = true;
    }
    entry.dismiss();
  }
  if (consumed) {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  }
}

export interface LazyTooltipProps {
  label: string;
  side?: TooltipSide;
  sideOffset?: number;
  align?: TooltipAlign;
  disabled?: boolean;
  children: ReactElement<Record<string, unknown>>;
}

export function LazyTooltip({
  label,
  side = 'top',
  sideOffset = 6,
  align = 'center',
  disabled = false,
  children,
}: LazyTooltipProps) {
  const tooltipId = useId();
  const triggerRef = useRef<HTMLElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const hadPointerDownRef = useRef(false);
  const [requested, setRequested] = useState(false);
  const [open, setOpen] = useState(false);
  const [hoverPending, setHoverPending] = useState(false);
  const [popupMounted, setPopupMounted] = useState(false);

  const childProps = children.props as {
    disabled?: boolean;
    'aria-expanded'?: boolean | 'true' | 'false';
    'aria-describedby'?: string;
    ref?: Ref<HTMLElement>;
    onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
    onPointerEnter?: (event: PointerEvent<HTMLElement>) => void;
    onPointerLeave?: (event: PointerEvent<HTMLElement>) => void;
    onFocus?: (event: FocusEvent<HTMLElement>) => void;
    onBlur?: (event: FocusEvent<HTMLElement>) => void;
    onClick?: (event: MouseEvent<HTMLElement>) => void;
    onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  };
  const childRef = childProps.ref ?? (children as unknown as { ref?: Ref<HTMLElement> }).ref;

  const isSuppressed = Boolean(
    disabled
    || childProps.disabled
    || childProps['aria-expanded'] === true
    || childProps['aria-expanded'] === 'true',
  );
  const isSuppressedRef = useRef(isSuppressed);
  isSuppressedRef.current = isSuppressed;

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoverPending((pending) => (pending ? false : pending));
  }, []);

  useEffect(() => clearHoverTimer, [clearHoverTimer]);

  useEffect(() => {
    if (isSuppressed) {
      clearHoverTimer();
      setOpen(false);
    }
  }, [isSuppressed, clearHoverTimer]);

  useLayoutEffect(() => {
    if (!hoverPending && !open) return;

    const entry: ActiveTooltipEntry = {
      isVisible: () => {
        const triggerEl = triggerRef.current;
        const isInert = Boolean(
          triggerEl?.closest('[inert], [aria-hidden="true"], [data-base-ui-inert]'),
        );
        return open && popupMounted && !isInert && !hasExternalModal(triggerEl);
      },
      dismiss: () => {
        clearHoverTimer();
        setOpen(false);
      },
    };

    const handleDocumentFocusIn = () => {
      const triggerEl = triggerRef.current;
      if (
        hasExternalModal(triggerEl)
        || triggerEl?.closest('[inert], [aria-hidden="true"], [data-base-ui-inert]')
      ) {
        entry.dismiss();
      }
    };

    if (activeTooltipEntries.size === 0) {
      window.addEventListener('keydown', handleTooltipWindowEscape, true);
    }
    activeTooltipEntries.add(entry);
    document.addEventListener('focusin', handleDocumentFocusIn, true);
    return () => {
      document.removeEventListener('focusin', handleDocumentFocusIn, true);
      activeTooltipEntries.delete(entry);
      if (activeTooltipEntries.size === 0) {
        window.removeEventListener('keydown', handleTooltipWindowEscape, true);
      }
    };
  }, [hoverPending, open, popupMounted, clearHoverTimer]);

  const mergedTriggerRef = useCallback(
    (node: HTMLElement | null) => {
      triggerRef.current = node;
      assignRef(childRef, node);
    },
    [childRef],
  );

  const handleClose = useCallback(() => {
    clearHoverTimer();
    setOpen(false);
  }, [clearHoverTimer]);

  const activeTooltipId = open && popupMounted ? tooltipId : undefined;
  const mergedDescribedBy = [childProps['aria-describedby'], activeTooltipId].filter(Boolean).join(' ') || undefined;

  const triggerElement = cloneElement(children, {
    ref: mergedTriggerRef,
    title: undefined,
    'aria-describedby': mergedDescribedBy,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      hadPointerDownRef.current = true;
      clearHoverTimer();
      setOpen(false);
      requestAnimationFrame(() => {
        hadPointerDownRef.current = false;
      });
      childProps.onPointerDown?.(event);
    },
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      childProps.onPointerEnter?.(event);
      if (event.pointerType === 'touch' || isSuppressed || hasExternalModal(triggerRef.current)) return;
      setRequested(true);
      clearHoverTimer();
      setHoverPending(true);
      hoverTimerRef.current = window.setTimeout(() => {
        hoverTimerRef.current = null;
        setHoverPending(false);
        const triggerEl = triggerRef.current;
        if (
          isSuppressedRef.current
          || !triggerEl?.isConnected
          || triggerEl.closest('[inert], [aria-hidden="true"], [data-base-ui-inert]')
          || hasExternalModal(triggerEl)
        ) {
          return;
        }
        setOpen(true);
      }, 220);
    },
    onPointerLeave: (event: PointerEvent<HTMLElement>) => {
      clearHoverTimer();
      setOpen(false);
      childProps.onPointerLeave?.(event);
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      childProps.onFocus?.(event);
      if (isSuppressed || hasExternalModal(triggerRef.current)) return;
      let shouldShow = !hadPointerDownRef.current;
      try {
        if (event.currentTarget instanceof HTMLElement) {
          shouldShow = event.currentTarget.matches(':focus-visible');
        }
      } catch {
        // Fallback to !hadPointerDownRef.current
      }
      if (!shouldShow) return;
      clearHoverTimer();
      setRequested(true);
      setOpen(true);
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      clearHoverTimer();
      setOpen(false);
      childProps.onBlur?.(event);
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
      clearHoverTimer();
      setOpen(false);
      childProps.onClick?.(event);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Escape' && open && popupMounted) {
        event.preventDefault();
        event.stopPropagation();
        clearHoverTimer();
        setOpen(false);
      }
      childProps.onKeyDown?.(event);
    },
  });

  return (
    <>
      {triggerElement}
      {requested && (
        <LazyFeatureBoundary loadingFallback={null}>
          <LazyTooltipView
            open={open}
            onClose={handleClose}
            triggerRef={triggerRef}
            label={label}
            side={side}
            sideOffset={sideOffset}
            align={align}
            tooltipId={tooltipId}
            onPopupMountedChange={setPopupMounted}
          />
        </LazyFeatureBoundary>
      )}
    </>
  );
}
