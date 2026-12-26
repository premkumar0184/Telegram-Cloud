import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { DirectionProvider, type TextDirection } from '@base-ui/react/direction-provider';
import { cx } from './cx';

const OverlayDirectionOverrideContext = /*#__PURE__*/ createContext<TextDirection | undefined>(undefined);

function subscribeToDocumentDir(onStoreChange: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return () => undefined;
  }
  const observer = new MutationObserver(onStoreChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['dir'],
  });
  return () => observer.disconnect();
}

function getDocumentDirSnapshot(): TextDirection {
  if (typeof document === 'undefined') return 'ltr';
  return document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';
}

export function useOverlayDirection(dir?: TextDirection): TextDirection {
  const override = useContext(OverlayDirectionOverrideContext);
  const documentDir = useSyncExternalStore<TextDirection>(
    subscribeToDocumentDir,
    getDocumentDirSnapshot,
    () => 'ltr',
  );
  return dir ?? override ?? documentDir;
}

export function OverlayDirectionScope({
  dir,
  children,
}: {
  dir?: TextDirection;
  children: ReactNode;
}) {
  const resolved = useOverlayDirection(dir);
  return (
    <OverlayDirectionOverrideContext.Provider value={resolved}>
      <DirectionProvider direction={resolved}>{children}</DirectionProvider>
    </OverlayDirectionOverrideContext.Provider>
  );
}

const OVERLAY_PORTAL_ROOT_ID = 'app-overlay-portal-root';
const InsideOverlayPortalContext = /*#__PURE__*/ createContext(false);

function getOverlayPortalContainer(): HTMLElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  let container = document.getElementById(OVERLAY_PORTAL_ROOT_ID);
  if (!container || container.parentElement !== document.body) {
    container = document.createElement('div');
    container.id = OVERLAY_PORTAL_ROOT_ID;
    container.setAttribute('role', 'region');
    document.body.appendChild(container);
  } else if (container.getAttribute('role') !== 'region') {
    container.setAttribute('role', 'region');
  }
  return container;
}

export function useOverlayPortalContainer<T extends HTMLElement | ShadowRoot>(
  container?: T | RefObject<T | null> | null,
): T | HTMLElement | RefObject<T | null> | null | undefined {
  const insidePortal = useContext(InsideOverlayPortalContext);
  const [defaultContainer] = useState<HTMLElement | null>(() =>
    container === undefined && !insidePortal ? getOverlayPortalContainer() : null,
  );
  if (container !== undefined) return container;
  if (insidePortal) return undefined;
  return defaultContainer?.isConnected ? defaultContainer : getOverlayPortalContainer();
}

export function OverlayPortalScope({
  dir,
  children,
}: {
  dir?: TextDirection;
  children: ReactNode;
}) {
  return (
    <InsideOverlayPortalContext.Provider value={true}>
      <OverlayDirectionScope dir={dir}>{children}</OverlayDirectionScope>
    </InsideOverlayPortalContext.Provider>
  );
}

export function mergeStateClassName<State>(
  base: string,
  className?: string | ((state: State) => string | undefined),
): string | ((state: State) => string | undefined) {
  if (typeof className === 'function') {
    return (state) => cx(base, className(state));
  }
  return cx(base, className);
}

const Z_INDEX_CLASS_RE = /(?:^|\s)(?:[^\s:]+:)*!?-?z-(?:\[[^\]]+\]|\d+|auto)(?=\s|$)/;

export function mergeLayerClassName<State>(
  base: string,
  defaultZIndexClassName: string,
  zIndexClassName: string | undefined,
  className?: string | ((state: State) => string | undefined),
): string | ((state: State) => string | undefined) {
  if (typeof className === 'function') {
    return (state) => {
      const resolved = className(state);
      const activeZ =
        resolved && Z_INDEX_CLASS_RE.test(resolved)
          ? undefined
          : (zIndexClassName ?? defaultZIndexClassName);
      return cx(base, activeZ, resolved);
    };
  }
  const activeZ =
    className && Z_INDEX_CLASS_RE.test(className)
      ? undefined
      : (zIndexClassName ?? defaultZIndexClassName);
  return cx(base, activeZ, className);
}

interface DialogEscapeContextValue {
  isOpen: boolean;
  close: () => void;
}

interface DialogEscapeEntry {
  popup: HTMLElement;
  order: number;
}

const DialogEscapeContext = /*#__PURE__*/ createContext<DialogEscapeContextValue | null>(null);
const openDialogEntries: DialogEscapeEntry[] = [];
const registeredDialogPopups = new Set<HTMLElement>();
let nextDialogOrder = 0;

function getLayerZIndex(element: HTMLElement): number {
  let current: HTMLElement | null = element;
  while (current && current !== document.body && current !== document.documentElement) {
    const z = getComputedStyle(current).zIndex;
    if (z !== 'auto') {
      const parsed = Number.parseInt(z, 10);
      if (!Number.isNaN(parsed)) return parsed;
    }
    current = current.parentElement;
  }
  return 0;
}

function isActiveDialogPopup(popup: HTMLElement): boolean {
  return (
    popup.isConnected &&
    !popup.hasAttribute('hidden') &&
    !popup.hasAttribute('data-closed') &&
    !popup.closest('[hidden], [inert]')
  );
}

function isTopmostDialog(entry: DialogEscapeEntry): boolean {
  if (!isActiveDialogPopup(entry.popup)) return false;
  const entryZ = getLayerZIndex(entry.popup);
  for (const candidate of openDialogEntries) {
    if (candidate === entry || !isActiveDialogPopup(candidate.popup)) continue;
    const candidateZ = getLayerZIndex(candidate.popup);
    if (candidateZ > entryZ || (candidateZ === entryZ && candidate.order > entry.order)) {
      return false;
    }
  }
  return true;
}

function isVisibleFloatingPopup(element: HTMLElement): boolean {
  return (
    element.isConnected &&
    element.getClientRects().length > 0 &&
    !element.closest('[hidden], [inert], [aria-hidden="true"], [data-base-ui-inert], [data-closed]')
  );
}

function hasOpenNonDialogPopupAbove(entry: DialogEscapeEntry, includeTooltip = true): boolean {
  const portal = entry.popup.closest('[data-base-ui-portal]');
  const entryZ = getLayerZIndex(entry.popup);
  const selector = includeTooltip
    ? '[role="menu"][data-open], [role="listbox"][data-open], [role="tooltip"][data-open], [role="dialog"][data-open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'
    : '[role="menu"][data-open], [role="listbox"][data-open], [role="dialog"][data-open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';
  const candidates = document.querySelectorAll<HTMLElement>(selector);
  for (const element of candidates) {
    if (registeredDialogPopups.has(element) || !isVisibleFloatingPopup(element)) continue;
    if (portal?.contains(element) || getLayerZIndex(element) >= entryZ) {
      return true;
    }
  }
  return false;
}

const TABBABLE_CANDIDATE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  'details',
  'iframe',
  'object',
  'embed',
  'audio[controls]',
  'video[controls]',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',');

function getDetailsSummary(details: HTMLElement): HTMLElement | null {
  for (const child of Array.from(details.children)) {
    if (child instanceof HTMLElement && child.tagName === 'SUMMARY') {
      return child;
    }
  }
  return null;
}

function isElementTabbable(element: HTMLElement, root: HTMLElement): boolean {
  if (!element.isConnected) return false;
  if (element.hasAttribute('data-base-ui-focus-guard') || element.closest('[data-base-ui-focus-guard]')) {
    return false;
  }
  if (element.hasAttribute('disabled') || element.matches(':disabled')) {
    return false;
  }
  if (element.closest('[hidden], [inert], [data-base-ui-inert]')) {
    return false;
  }
  if (element instanceof HTMLInputElement && element.type === 'hidden') {
    return false;
  }
  if (element.tagName === 'SUMMARY') {
    const parent = element.parentElement;
    if (!parent || parent.tagName !== 'DETAILS' || getDetailsSummary(parent) !== element) {
      return false;
    }
  }
  if (element.tagName === 'DETAILS' && getDetailsSummary(element) !== null) {
    return false;
  }

  let tabIndex = element.tabIndex;
  if (
    tabIndex < 0 &&
    !element.hasAttribute('tabindex') &&
    (element.tagName === 'DETAILS' ||
      element.tagName === 'AUDIO' ||
      element.tagName === 'VIDEO' ||
      element.isContentEditable)
  ) {
    tabIndex = 0;
  }
  if (tabIndex < 0) {
    return false;
  }

  let current: HTMLElement | null = element;
  while (current && current !== root) {
    const parent: HTMLElement | null = current.parentElement;
    if (parent && parent.tagName === 'DETAILS' && !(parent as HTMLDetailsElement).open) {
      const summary = getDetailsSummary(parent);
      if (!summary || (current !== summary && !summary.contains(current))) {
        return false;
      }
    }
    if (getComputedStyle(current).display === 'none') {
      return false;
    }
    current = parent;
  }

  const style = getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
    return false;
  }
  if (element.getClientRects().length === 0) {
    return false;
  }
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getNamedRadio(element: HTMLElement): HTMLInputElement | null {
  if (!(element instanceof HTMLInputElement)) return null;
  return element.type === 'radio' && element.name !== '' ? element : null;
}

function isSameRadioGroup(a: HTMLElement | null, b: HTMLElement): boolean {
  const radioA = a ? getNamedRadio(a) : null;
  const radioB = getNamedRadio(b);
  return radioA !== null && radioB !== null && radioA.name === radioB.name && radioA.form === radioB.form;
}

function isTabbableRadio(element: HTMLElement, candidates: HTMLElement[]): boolean {
  const radio = getNamedRadio(element);
  if (!radio) return true;
  const checkedRadio = candidates.find((candidate) => {
    const other = getNamedRadio(candidate);
    return other !== null && other.name === radio.name && other.form === radio.form && other.checked;
  });
  if (checkedRadio) {
    return checkedRadio === radio;
  }
  return (
    candidates.find((candidate) => {
      const other = getNamedRadio(candidate);
      return other !== null && other.name === radio.name && other.form === radio.form;
    }) === radio
  );
}

function getTabbableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(TABBABLE_CANDIDATE_SELECTOR))
    .filter((element) => element instanceof HTMLElement && isElementTabbable(element, container));
  const tabbables = candidates.filter((element) => isTabbableRadio(element, candidates));
  if (tabbables.some((element) => element.tabIndex > 0)) {
    tabbables.sort((a, b) => {
      const ai = a.tabIndex > 0 ? a.tabIndex : Number.MAX_SAFE_INTEGER;
      const bi = b.tabIndex > 0 ? b.tabIndex : Number.MAX_SAFE_INTEGER;
      return ai - bi;
    });
  }
  return tabbables;
}

export function DialogEscapeProvider({
  isOpen,
  actionsRef,
  children,
}: {
  isOpen: boolean;
  actionsRef: RefObject<{ close: () => void } | null>;
  children: ReactNode;
}) {
  const close = useCallback(() => {
    actionsRef.current?.close();
  }, [actionsRef]);
  const value = useMemo(() => ({ isOpen, close }), [isOpen, close]);
  return <DialogEscapeContext.Provider value={value}>{children}</DialogEscapeContext.Provider>;
}

export function DialogEscapeBridge({
  popupRef,
}: {
  popupRef: RefObject<HTMLElement | null>;
}) {
  const ctx = useContext(DialogEscapeContext);
  const closeRef = useRef(ctx?.close);
  closeRef.current = ctx?.close;
  const isOpen = ctx?.isOpen ?? false;

  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    const popup = popupRef.current;
    if (!popup) return undefined;

    const entry: DialogEscapeEntry = {
      popup,
      order: ++nextDialogOrder,
    };
    openDialogEntries.push(entry);
    registeredDialogPopups.add(popup);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;

      if (event.key === 'Escape') {
        if (!isTopmostDialog(entry) || hasOpenNonDialogPopupAbove(entry)) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        closeRef.current?.();
        return;
      }

      if (
        event.key !== 'Tab' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        popup.getAttribute('aria-modal') !== 'true'
      ) {
        return;
      }
      if (!isTopmostDialog(entry) || hasOpenNonDialogPopupAbove(entry, false)) return;

      const tabbables = getTabbableElements(popup);
      if (tabbables.length === 0) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        popup.focus({ preventScroll: true });
        return;
      }

      const first = tabbables[0];
      const last = tabbables[tabbables.length - 1];
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;

      let target: HTMLElement | null = null;
      if (!active || !popup.contains(active) || active === popup) {
        target = event.shiftKey ? last : first;
      } else if (event.shiftKey && (active === first || isSameRadioGroup(active, first))) {
        target = last;
      } else if (!event.shiftKey && (active === last || isSameRadioGroup(active, last))) {
        target = first;
      } else if (!tabbables.includes(active)) {
        if (!event.shiftKey && Boolean(last.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING)) {
          target = first;
        } else if (
          event.shiftKey &&
          (active.contains(first) ||
            Boolean(first.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_PRECEDING))
        ) {
          target = last;
        }
      }

      if (target) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        target.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      const index = openDialogEntries.indexOf(entry);
      if (index !== -1) openDialogEntries.splice(index, 1);
      registeredDialogPopups.delete(popup);
    };
  }, [isOpen, popupRef]);

  return null;
}

export function useMergedPopupRef<T extends HTMLElement>(
  internalRef: RefObject<T | null>,
  forwardedRef?: Ref<T>,
): (node: T | null) => (() => void) | void {
  return useCallback(
    (node: T | null) => {
      internalRef.current = node;
      if (typeof forwardedRef === 'function') {
        const cleanup = forwardedRef(node);
        if (typeof cleanup === 'function') {
          return () => {
            internalRef.current = null;
            cleanup();
          };
        }
        return undefined;
      }
      if (forwardedRef && typeof forwardedRef === 'object') {
        (forwardedRef as { current: T | null }).current = node;
      }
      return undefined;
    },
    [internalRef, forwardedRef],
  );
}
