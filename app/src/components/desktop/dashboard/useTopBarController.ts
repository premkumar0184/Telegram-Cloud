import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { invoke } from '@tauri-apps/api/core';
import { dismissActiveTooltips } from './LazyTooltip';

interface ProxyStatus {
  reachable: boolean;
  latency_ms: number;
}

export function stopControlShortcuts(event: ReactKeyboardEvent) {
  if ((event.target as HTMLElement).closest('button, select, summary') && !event.metaKey && !event.ctrlKey && !event.altKey) event.stopPropagation();
}

function getDismissTarget(eventDetails?: { reason?: string; event?: Event }): EventTarget | null | undefined {
  if (eventDetails?.reason === 'outside-press') return eventDetails.event?.target;
  if (eventDetails?.reason === 'focus-out') return (eventDetails.event as FocusEvent | undefined)?.relatedTarget;
  return undefined;
}

export function useTopBarController(proxyEnabled: boolean, proxyLiveStateEnabled: boolean) {
  const [proxyStatus, setProxyStatus] = useState<ProxyStatus | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [moreRequested, setMoreRequested] = useState(false);
  const [showViewOptions, setShowViewOptions] = useState(false);
  const [sortRequested, setSortRequested] = useState(false);
  const [showSearchFilters, setShowSearchFilters] = useState(false);
  const [filterRequested, setFilterRequested] = useState(false);
  const [filterAnchorEl, setFilterAnchorEl] = useState<HTMLElement | null>(null);
  const showSearchFiltersRef = useRef(false);
  const showViewOptionsRef = useRef(false);
  const showMoreRef = useRef(false);
  const filterAnchorElRef = useRef<HTMLElement | null>(null);

  const updateShowMore = useCallback((next: boolean) => {
    showMoreRef.current = next;
    setShowMore(next);
  }, []);

  const updateShowViewOptions = useCallback((next: boolean) => {
    showViewOptionsRef.current = next;
    setShowViewOptions(next);
  }, []);

  const updateShowSearchFilters = useCallback((next: boolean) => {
    showSearchFiltersRef.current = next;
    setShowSearchFilters(next);
  }, []);

  const updateFilterAnchor = useCallback((el: HTMLElement | null) => {
    filterAnchorElRef.current = el;
    setFilterAnchorEl(el);
  }, []);

  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const sortTriggerRef = useRef<HTMLButtonElement>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);

  const moreDismissReadyRef = useRef(false);
  const sortDismissReadyRef = useRef(false);
  const filterDismissReadyRef = useRef(false);

  const suppressedMorePressRef = useRef<Event | null>(null);
  const suppressedSortPressRef = useRef<Event | null>(null);
  const suppressedFilterPressRef = useRef<Event | null>(null);

  useEffect(() => {
    if (!proxyEnabled || !proxyLiveStateEnabled) {
      setProxyStatus(null);
      return;
    }
    let disposed = false;
    let requestSeq = 0;
    const checkProxy = async () => {
      const seq = ++requestSeq;
      try {
        const status = await invoke<ProxyStatus>('cmd_get_proxy_status');
        if (disposed || seq !== requestSeq) return;
        setProxyStatus(status);
      } catch {
        if (disposed || seq !== requestSeq) return;
        setProxyStatus({ reachable: false, latency_ms: -1 });
      }
    };
    void checkProxy();
    const interval = setInterval(checkProxy, 5000);
    return () => {
      disposed = true;
      clearInterval(interval);
    };
  }, [proxyEnabled, proxyLiveStateEnabled]);

  useLayoutEffect(() => {
    if (!showMore && !showViewOptions && !showSearchFilters) return;

    const handlePendingKeyDown = (event: KeyboardEvent) => {
      const anyPending =
        (showMore && !moreDismissReadyRef.current)
        || (showViewOptions && !sortDismissReadyRef.current)
        || (showSearchFilters && !filterDismissReadyRef.current);

      if (event.key === 'Escape') {
        const targetInFloating = event.target instanceof Element && Boolean(event.target.closest('[role="menu"], [role="dialog"], [role="alertdialog"]'));
        const tooltipOpen = Boolean(document.querySelector('[role="tooltip"][data-open]'));
        const externalModalOpen = Boolean(
          document.querySelector(
            '[role="dialog"][aria-modal="true"]:not([hidden]):not([data-closed]), [role="alertdialog"][aria-modal="true"]:not([hidden]):not([data-closed])',
          ),
        );
        if (!anyPending && (targetInFloating || tooltipOpen || externalModalOpen)) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        if (showSearchFilters) {
          updateShowSearchFilters(false);
          updateFilterAnchor(null);
          filterButtonRef.current?.focus();
        } else if (showViewOptions) {
          updateShowViewOptions(false);
          sortTriggerRef.current?.focus();
        } else if (showMore) {
          updateShowMore(false);
          moreTriggerRef.current?.focus();
        }
        return;
      }

      if (!anyPending) return;
      if (
        event.key === 'Delete'
        || event.key === 'Backspace'
        || event.key === 'F2'
        || event.key === 'Enter'
        || ((event.metaKey || event.ctrlKey) && ['a', 'd', 'f', 's'].includes(event.key.toLowerCase()))
        || event.key === '?'
        || (event.key === '/' && event.shiftKey)
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const handlePendingPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (showMore && !moreDismissReadyRef.current) {
        if (target instanceof Node && moreTriggerRef.current?.contains(target)) {
          suppressedMorePressRef.current = event;
        }
        updateShowMore(false);
      }
      if (showViewOptions && !sortDismissReadyRef.current) {
        if (target instanceof Node && sortTriggerRef.current?.contains(target)) {
          suppressedSortPressRef.current = event;
        }
        updateShowViewOptions(false);
      }
      if (showSearchFilters && !filterDismissReadyRef.current) {
        const trigger = target instanceof Element ? target.closest('[data-file-filter-trigger]') : null;
        if (trigger && trigger === filterAnchorElRef.current) {
          suppressedFilterPressRef.current = event;
        }
        updateShowSearchFilters(false);
        updateFilterAnchor(null);
      }
    };

    window.addEventListener('keydown', handlePendingKeyDown, true);
    window.addEventListener('pointerdown', handlePendingPointerDown, true);
    return () => {
      window.removeEventListener('keydown', handlePendingKeyDown, true);
      window.removeEventListener('pointerdown', handlePendingPointerDown, true);
    };
  }, [showMore, showViewOptions, showSearchFilters, updateFilterAnchor, updateShowMore, updateShowSearchFilters, updateShowViewOptions]);

  const onMoreOpenChange = useCallback((nextOpen: boolean, eventDetails?: { reason?: string; event?: Event }) => {
    const target = getDismissTarget(eventDetails);
    if (
      !nextOpen
      && target instanceof Node
      && moreTriggerRef.current?.contains(target)
    ) {
      suppressedMorePressRef.current = eventDetails?.event ?? null;
    } else if (nextOpen) {
      suppressedMorePressRef.current = null;
    }
    updateShowMore(nextOpen);
  }, [updateShowMore]);

  const onSortOpenChange = useCallback((nextOpen: boolean, eventDetails?: { reason?: string; event?: Event }) => {
    const target = getDismissTarget(eventDetails);
    if (
      !nextOpen
      && target instanceof Node
      && sortTriggerRef.current?.contains(target)
    ) {
      suppressedSortPressRef.current = eventDetails?.event ?? null;
    } else if (nextOpen) {
      suppressedSortPressRef.current = null;
    }
    updateShowViewOptions(nextOpen);
  }, [updateShowViewOptions]);

  const onFilterOpenChange = useCallback((nextOpen: boolean, eventDetails?: { reason?: string; event?: Event }) => {
    const target = getDismissTarget(eventDetails);
    const trigger = target instanceof Element ? target.closest('[data-file-filter-trigger]') : null;
    if (!nextOpen && trigger && trigger === filterAnchorElRef.current) {
      suppressedFilterPressRef.current = eventDetails?.event ?? null;
    } else if (nextOpen) {
      suppressedFilterPressRef.current = null;
    }
    if (!nextOpen) {
      updateFilterAnchor(null);
    }
    updateShowSearchFilters(nextOpen);
  }, [updateFilterAnchor, updateShowSearchFilters]);

  const handleMoreTriggerPointerDownCapture = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (suppressedMorePressRef.current && suppressedMorePressRef.current !== event.nativeEvent) {
      suppressedMorePressRef.current = null;
    }
  }, []);

  const handleSortTriggerPointerDownCapture = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (suppressedSortPressRef.current && suppressedSortPressRef.current !== event.nativeEvent) {
      suppressedSortPressRef.current = null;
    }
  }, []);

  const handleFilterTriggerPointerDownCapture = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (suppressedFilterPressRef.current && suppressedFilterPressRef.current !== event.nativeEvent) {
      suppressedFilterPressRef.current = null;
    }
  }, []);

  const handleMoreTriggerKeyDown = useCallback((event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' || event.key === ' ') suppressedMorePressRef.current = null;
  }, []);

  const handleSortTriggerKeyDown = useCallback((event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' || event.key === ' ') suppressedSortPressRef.current = null;
  }, []);

  const handleFilterTriggerKeyDown = useCallback((event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' || event.key === ' ') suppressedFilterPressRef.current = null;
  }, []);

  const toggleSearchFilters = useCallback((event?: ReactMouseEvent<HTMLElement>) => {
    if (event && event.detail > 0 && suppressedFilterPressRef.current) {
      suppressedFilterPressRef.current = null;
      return;
    }
    suppressedFilterPressRef.current = null;
    const clickedTrigger = event?.currentTarget instanceof HTMLElement ? event.currentTarget : filterButtonRef.current;
    updateShowMore(false);
    updateShowViewOptions(false);
    if (showSearchFiltersRef.current && clickedTrigger && filterAnchorElRef.current && clickedTrigger !== filterAnchorElRef.current) {
      dismissActiveTooltips();
      updateFilterAnchor(clickedTrigger);
      setFilterRequested(true);
      return;
    }
    const next = !showSearchFiltersRef.current;
    if (next) {
      dismissActiveTooltips();
    }
    updateShowSearchFilters(next);
    if (next) {
      updateFilterAnchor(clickedTrigger ?? null);
      setFilterRequested(true);
    } else {
      updateFilterAnchor(null);
    }
  }, [updateFilterAnchor, updateShowMore, updateShowSearchFilters, updateShowViewOptions]);

  const toggleViewOptions = useCallback((event?: ReactMouseEvent<HTMLElement>) => {
    if (event && event.detail > 0 && suppressedSortPressRef.current) {
      suppressedSortPressRef.current = null;
      return;
    }
    suppressedSortPressRef.current = null;
    updateShowMore(false);
    updateShowSearchFilters(false);
    updateFilterAnchor(null);
    const next = !showViewOptionsRef.current;
    if (next) {
      dismissActiveTooltips();
      setSortRequested(true);
    }
    updateShowViewOptions(next);
  }, [updateFilterAnchor, updateShowMore, updateShowSearchFilters, updateShowViewOptions]);

  const toggleMore = useCallback((event?: ReactMouseEvent<HTMLElement>) => {
    if (event && event.detail > 0 && suppressedMorePressRef.current) {
      suppressedMorePressRef.current = null;
      return;
    }
    suppressedMorePressRef.current = null;
    updateShowViewOptions(false);
    updateShowSearchFilters(false);
    updateFilterAnchor(null);
    const next = !showMoreRef.current;
    if (next) {
      dismissActiveTooltips();
      setMoreRequested(true);
    }
    updateShowMore(next);
  }, [updateFilterAnchor, updateShowMore, updateShowSearchFilters, updateShowViewOptions]);

  const reconcileFilterAnchor = useCallback(() => {
    if (showSearchFilters && filterAnchorEl && !filterAnchorEl.isConnected) {
      updateFilterAnchor(filterButtonRef.current);
    }
  }, [showSearchFilters, filterAnchorEl, updateFilterAnchor]);

  return {
    proxyStatus,
    showMore,
    moreRequested,
    showViewOptions,
    sortRequested,
    showSearchFilters,
    filterRequested,
    filterAnchorEl,
    moreTriggerRef,
    sortTriggerRef,
    filterButtonRef,
    moreDismissReadyRef,
    sortDismissReadyRef,
    filterDismissReadyRef,
    onMoreOpenChange,
    onSortOpenChange,
    onFilterOpenChange,
    handleMoreTriggerPointerDownCapture,
    handleSortTriggerPointerDownCapture,
    handleFilterTriggerPointerDownCapture,
    handleMoreTriggerKeyDown,
    handleSortTriggerKeyDown,
    handleFilterTriggerKeyDown,
    toggleSearchFilters,
    toggleViewOptions,
    toggleMore,
    reconcileFilterAnchor,
  };
}
