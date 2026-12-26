import { type ComponentProps, type RefAttributes } from 'react';
import type { TextDirection } from '@base-ui/react/direction-provider';
import { Popover as BasePopover } from '@base-ui/react/popover';
import { cx } from './cx';
import {
  mergeStateClassName,
  OverlayDirectionScope,
  OverlayPortalScope,
  useOverlayDirection,
  useOverlayPortalContainer,
} from './OverlayDirection';

export type PopoverProps<Payload = unknown> = BasePopover.Root.Props<Payload> & {
  dir?: TextDirection;
};

export function Popover<Payload = unknown>({ dir, ...props }: PopoverProps<Payload>) {
  return (
    <OverlayDirectionScope dir={dir}>
      <BasePopover.Root {...props} />
    </OverlayDirectionScope>
  );
}

export type PopoverTriggerProps<Payload = unknown> =
  BasePopover.Trigger.Props<Payload> & RefAttributes<HTMLElement>;

export function PopoverTrigger<Payload = unknown>(props: PopoverTriggerProps<Payload>) {
  return <BasePopover.Trigger {...props} />;
}

export interface PopoverPortalProps extends Omit<ComponentProps<typeof BasePopover.Portal>, 'dir'> {
  dir?: TextDirection;
}

export function PopoverPortal({ dir, container, children, ...props }: PopoverPortalProps) {
  const resolvedDir = useOverlayDirection(dir);
  const resolvedContainer = useOverlayPortalContainer(container);
  return (
    <BasePopover.Portal dir={resolvedDir} container={resolvedContainer} {...props}>
      <OverlayPortalScope dir={resolvedDir}>{children}</OverlayPortalScope>
    </BasePopover.Portal>
  );
}

export interface PopoverContentProps
  extends Omit<BasePopover.Popup.Props, 'dir'>,
    Pick<
      BasePopover.Positioner.Props,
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
    Pick<BasePopover.Portal.Props, 'container' | 'keepMounted'> {
  dir?: TextDirection;
}

export function PopoverContent({
  className,
  dir,
  anchor,
  positionMethod,
  side = 'bottom',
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
}: PopoverContentProps) {
  const resolvedDir = useOverlayDirection(dir);
  return (
    <PopoverPortal dir={resolvedDir} container={container} keepMounted={keepMounted}>
      <BasePopover.Positioner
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
        className="z-[260] outline-none"
      >
        <BasePopover.Popup
          dir={resolvedDir}
          className={mergeStateClassName(
            'ui-enter-pop w-72 rounded-container border border-app-border bg-app-surface-raised p-3 text-ui text-app-text shadow-[var(--shadow-floating)] outline-none',
            className,
          )}
          {...props}
        >
          {children}
        </BasePopover.Popup>
      </BasePopover.Positioner>
    </PopoverPortal>
  );
}

export type PopoverHeaderProps = ComponentProps<'div'>;

export function PopoverHeader({ className, ...props }: PopoverHeaderProps) {
  return <div className={cx('flex flex-col gap-1', className)} {...props} />;
}

export type PopoverTitleProps = BasePopover.Title.Props;

export function PopoverTitle({ className, ...props }: PopoverTitleProps) {
  return (
    <BasePopover.Title
      className={mergeStateClassName('text-ui font-semibold text-app-text', className)}
      {...props}
    />
  );
}

export type PopoverDescriptionProps = BasePopover.Description.Props;

export function PopoverDescription({ className, ...props }: PopoverDescriptionProps) {
  return (
    <BasePopover.Description
      className={mergeStateClassName('text-metadata text-app-text-secondary', className)}
      {...props}
    />
  );
}

export type PopoverCloseProps = ComponentProps<typeof BasePopover.Close>;

export function PopoverClose(props: PopoverCloseProps) {
  return <BasePopover.Close {...props} />;
}
