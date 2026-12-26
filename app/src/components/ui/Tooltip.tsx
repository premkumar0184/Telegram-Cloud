import {
  createContext,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type RefAttributes,
} from 'react';
import type { TextDirection } from '@base-ui/react/direction-provider';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import {
  mergeStateClassName,
  OverlayDirectionScope,
  OverlayPortalScope,
  useMergedPopupRef,
  useOverlayDirection,
  useOverlayPortalContainer,
} from './OverlayDirection';

interface TooltipA11yContextValue {
  generatedId: string;
  activeId: string | undefined;
  setMountedId: (id: string | undefined) => void;
}

const TooltipA11yContext = /*#__PURE__*/ createContext<TooltipA11yContextValue | null>(null);

export type TooltipProviderProps = BaseTooltip.Provider.Props;

export function TooltipProvider(props: TooltipProviderProps) {
  return <BaseTooltip.Provider {...props} />;
}

export type TooltipProps<Payload = unknown> = BaseTooltip.Root.Props<Payload> & {
  dir?: TextDirection;
};

export function Tooltip<Payload = unknown>({
  dir,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  ...props
}: TooltipProps<Payload>) {
  const generatedId = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(Boolean(defaultOpen));
  const [mountedId, setMountedId] = useState<string | undefined>(undefined);
  const isControlled = openProp !== undefined;
  const isOpen = isControlled ? Boolean(openProp) : uncontrolledOpen;
  const activeId = isOpen ? mountedId : undefined;

  const handleOpenChange: TooltipProps<Payload>['onOpenChange'] = (nextOpen, eventDetails) => {
    onOpenChange?.(nextOpen, eventDetails);
    if (!isControlled && !eventDetails.isCanceled) {
      setUncontrolledOpen(nextOpen);
    }
  };

  const a11yValue = useMemo(
    () => ({ generatedId, activeId, setMountedId }),
    [generatedId, activeId],
  );

  return (
    <OverlayDirectionScope dir={dir}>
      <TooltipA11yContext.Provider value={a11yValue}>
        <BaseTooltip.Root
          open={openProp}
          defaultOpen={defaultOpen}
          onOpenChange={handleOpenChange}
          {...props}
        />
      </TooltipA11yContext.Provider>
    </OverlayDirectionScope>
  );
}

export type TooltipTriggerProps<Payload = unknown> =
  BaseTooltip.Trigger.Props<Payload> & RefAttributes<HTMLElement>;

export function TooltipTrigger<Payload = unknown>({
  type,
  render,
  'aria-describedby': ariaDescribedBy,
  ...props
}: TooltipTriggerProps<Payload>) {
  const a11y = useContext(TooltipA11yContext);
  const resolvedDescribedBy =
    [ariaDescribedBy, a11y?.activeId].filter(Boolean).join(' ') || undefined;

  return (
    <BaseTooltip.Trigger
      render={render}
      type={render ? type : (type ?? 'button')}
      aria-describedby={resolvedDescribedBy}
      {...props}
    />
  );
}

export interface TooltipPortalProps extends Omit<ComponentProps<typeof BaseTooltip.Portal>, 'dir'> {
  dir?: TextDirection;
}

export function TooltipPortal({ dir, container, children, ...props }: TooltipPortalProps) {
  const resolvedDir = useOverlayDirection(dir);
  const resolvedContainer = useOverlayPortalContainer(container);
  return (
    <BaseTooltip.Portal dir={resolvedDir} container={resolvedContainer} {...props}>
      <OverlayPortalScope dir={resolvedDir}>{children}</OverlayPortalScope>
    </BaseTooltip.Portal>
  );
}

export interface TooltipContentProps
  extends Omit<BaseTooltip.Popup.Props, 'dir'>,
    Pick<
      BaseTooltip.Positioner.Props,
      | 'anchor'
      | 'positionMethod'
      | 'side'
      | 'sideOffset'
      | 'align'
      | 'alignOffset'
      | 'collisionBoundary'
      | 'collisionPadding'
      | 'sticky'
      | 'collisionAvoidance'
    >,
    Pick<BaseTooltip.Portal.Props, 'container' | 'keepMounted'> {
  dir?: TextDirection;
}

export function TooltipContent({
  className,
  dir,
  id,
  ref,
  role = 'tooltip',
  anchor,
  positionMethod,
  side = 'top',
  sideOffset = 6,
  align = 'center',
  alignOffset,
  collisionBoundary,
  collisionPadding,
  sticky,
  collisionAvoidance,
  container,
  keepMounted,
  children,
  ...props
}: TooltipContentProps) {
  const resolvedDir = useOverlayDirection(dir);
  const a11y = useContext(TooltipA11yContext);
  const fallbackId = useId();
  const resolvedId = id ?? a11y?.generatedId ?? fallbackId;
  const internalRef = useRef<HTMLDivElement | null>(null);
  const mergedRef = useMergedPopupRef(internalRef, ref);
  const setMountedId = a11y?.setMountedId;

  const setPopupRef = useCallback(
    (node: HTMLDivElement | null) => {
      setMountedId?.(node ? resolvedId : undefined);
      const cleanup = mergedRef(node);
      if (typeof cleanup === 'function') {
        return () => {
          setMountedId?.(undefined);
          cleanup();
        };
      }
      return undefined;
    },
    [mergedRef, setMountedId, resolvedId],
  );

  return (
    <TooltipPortal dir={resolvedDir} container={container} keepMounted={keepMounted}>
      <BaseTooltip.Positioner
        anchor={anchor}
        positionMethod={positionMethod}
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        collisionBoundary={collisionBoundary}
        collisionPadding={collisionPadding}
        sticky={sticky}
        collisionAvoidance={collisionAvoidance}
        className="z-[270] outline-none"
      >
        <BaseTooltip.Popup
          ref={setPopupRef}
          id={resolvedId}
          role={role}
          dir={resolvedDir}
          className={mergeStateClassName(
            'ui-enter-pop max-w-xs rounded-control border border-app-border bg-app-surface-raised px-2.5 py-1 text-ui text-app-text shadow-[var(--shadow-floating)] outline-none',
            className,
          )}
          {...props}
        >
          {children}
        </BaseTooltip.Popup>
      </BaseTooltip.Positioner>
    </TooltipPortal>
  );
}
