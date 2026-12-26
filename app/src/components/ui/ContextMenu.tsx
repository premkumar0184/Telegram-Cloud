import { type ComponentProps } from 'react';
import type { TextDirection } from '@base-ui/react/direction-provider';
import { ContextMenu as BaseContextMenu } from '@base-ui/react/context-menu';
import { Check, ChevronRight } from 'lucide-react';
import { cx } from './cx';
import {
  mergeStateClassName,
  OverlayDirectionScope,
  OverlayPortalScope,
  useOverlayDirection,
  useOverlayPortalContainer,
} from './OverlayDirection';

const contextPopupBaseClass =
  'ui-enter-pop min-w-44 max-h-[70vh] overflow-y-auto rounded-container border border-app-border bg-app-surface-raised p-1 text-ui text-app-text shadow-[var(--shadow-floating)] outline-none';

const contextItemBaseClass =
  'flex w-full cursor-pointer select-none items-center gap-2 rounded-control px-2 py-1.5 text-ui outline-none transition-colors data-[highlighted]:bg-app-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-45';

export type ContextMenuProps = BaseContextMenu.Root.Props & {
  dir?: TextDirection;
};

export function ContextMenu({ dir, ...props }: ContextMenuProps) {
  return (
    <OverlayDirectionScope dir={dir}>
      <BaseContextMenu.Root {...props} />
    </OverlayDirectionScope>
  );
}

export type ContextMenuTriggerProps = BaseContextMenu.Trigger.Props;

export function ContextMenuTrigger(props: ContextMenuTriggerProps) {
  return <BaseContextMenu.Trigger {...props} />;
}

export interface ContextMenuPortalProps
  extends Omit<ComponentProps<typeof BaseContextMenu.Portal>, 'dir'> {
  dir?: TextDirection;
}

export function ContextMenuPortal({ dir, container, children, ...props }: ContextMenuPortalProps) {
  const resolvedDir = useOverlayDirection(dir);
  const resolvedContainer = useOverlayPortalContainer(container);
  return (
    <BaseContextMenu.Portal dir={resolvedDir} container={resolvedContainer} {...props}>
      <OverlayPortalScope dir={resolvedDir}>{children}</OverlayPortalScope>
    </BaseContextMenu.Portal>
  );
}

export interface ContextMenuContentProps
  extends Omit<BaseContextMenu.Popup.Props, 'dir'>,
    Pick<
      BaseContextMenu.Positioner.Props,
      | 'anchor'
      | 'side'
      | 'sideOffset'
      | 'align'
      | 'alignOffset'
      | 'collisionBoundary'
      | 'collisionPadding'
      | 'sticky'
      | 'collisionAvoidance'
    >,
    Pick<BaseContextMenu.Portal.Props, 'container' | 'keepMounted'> {
  dir?: TextDirection;
}

export function ContextMenuContent({
  className,
  dir,
  anchor,
  side,
  sideOffset,
  align,
  alignOffset,
  collisionBoundary,
  collisionPadding,
  sticky,
  collisionAvoidance,
  container,
  keepMounted,
  children,
  ...props
}: ContextMenuContentProps) {
  const resolvedDir = useOverlayDirection(dir);
  return (
    <ContextMenuPortal dir={resolvedDir} container={container} keepMounted={keepMounted}>
      <BaseContextMenu.Positioner
        anchor={anchor}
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
        <BaseContextMenu.Popup
          dir={resolvedDir}
          className={mergeStateClassName(contextPopupBaseClass, className)}
          {...props}
        >
          {children}
        </BaseContextMenu.Popup>
      </BaseContextMenu.Positioner>
    </ContextMenuPortal>
  );
}

export type ContextMenuGroupProps = BaseContextMenu.Group.Props;

export function ContextMenuGroup(props: ContextMenuGroupProps) {
  return <BaseContextMenu.Group {...props} />;
}

export type ContextMenuLabelProps = BaseContextMenu.GroupLabel.Props;

export function ContextMenuLabel({ className, ...props }: ContextMenuLabelProps) {
  return (
    <BaseContextMenu.GroupLabel
      className={mergeStateClassName('px-2 py-1 text-badge font-semibold text-app-text-tertiary', className)}
      {...props}
    />
  );
}

export interface ContextMenuItemProps extends BaseContextMenu.Item.Props {
  tone?: 'default' | 'danger';
  inset?: boolean;
}

export function ContextMenuItem({
  className,
  tone = 'default',
  inset = false,
  ...props
}: ContextMenuItemProps) {
  return (
    <BaseContextMenu.Item
      className={mergeStateClassName(
        cx(contextItemBaseClass, tone === 'danger' ? 'text-app-danger' : 'text-app-text', inset && 'ps-8'),
        className,
      )}
      {...props}
    />
  );
}

export type ContextMenuCheckboxItemProps = BaseContextMenu.CheckboxItem.Props;

export function ContextMenuCheckboxItem({
  className,
  children,
  ...props
}: ContextMenuCheckboxItemProps) {
  return (
    <BaseContextMenu.CheckboxItem
      className={mergeStateClassName(
        cx(contextItemBaseClass, 'relative pe-2 ps-8 text-app-text data-[checked]:bg-app-selected'),
        className,
      )}
      {...props}
    >
      <span className="pointer-events-none absolute start-2 flex h-4 w-4 items-center justify-center">
        <BaseContextMenu.CheckboxItemIndicator>
          <Check className="h-3.5 w-3.5 text-app-accent-text" aria-hidden="true" />
        </BaseContextMenu.CheckboxItemIndicator>
      </span>
      {children}
    </BaseContextMenu.CheckboxItem>
  );
}

export type ContextMenuRadioGroupProps = BaseContextMenu.RadioGroup.Props;

export function ContextMenuRadioGroup(props: ContextMenuRadioGroupProps) {
  return <BaseContextMenu.RadioGroup {...props} />;
}

export type ContextMenuRadioItemProps = BaseContextMenu.RadioItem.Props;

export function ContextMenuRadioItem({
  className,
  children,
  ...props
}: ContextMenuRadioItemProps) {
  return (
    <BaseContextMenu.RadioItem
      className={mergeStateClassName(
        cx(contextItemBaseClass, 'relative pe-2 ps-8 text-app-text data-[checked]:bg-app-selected'),
        className,
      )}
      {...props}
    >
      <span className="pointer-events-none absolute start-2 flex h-4 w-4 items-center justify-center">
        <BaseContextMenu.RadioItemIndicator>
          <span className="h-2 w-2 rounded-full bg-app-accent" />
        </BaseContextMenu.RadioItemIndicator>
      </span>
      {children}
    </BaseContextMenu.RadioItem>
  );
}

export type ContextMenuSeparatorProps = BaseContextMenu.Separator.Props;

export function ContextMenuSeparator({ className, ...props }: ContextMenuSeparatorProps) {
  return (
    <BaseContextMenu.Separator
      className={mergeStateClassName('my-1 h-px bg-app-border-subtle', className)}
      {...props}
    />
  );
}

export type ContextMenuSubProps = BaseContextMenu.SubmenuRoot.Props;

export function ContextMenuSub(props: ContextMenuSubProps) {
  return <BaseContextMenu.SubmenuRoot {...props} />;
}

export interface ContextMenuSubTriggerProps extends BaseContextMenu.SubmenuTrigger.Props {
  inset?: boolean;
}

export function ContextMenuSubTrigger({
  className,
  inset = false,
  children,
  ...props
}: ContextMenuSubTriggerProps) {
  return (
    <BaseContextMenu.SubmenuTrigger
      className={mergeStateClassName(cx(contextItemBaseClass, 'text-app-text', inset && 'ps-8'), className)}
      {...props}
    >
      {children}
      <ChevronRight className="ms-auto h-3.5 w-3.5 text-app-text-tertiary rtl:rotate-180" aria-hidden="true" />
    </BaseContextMenu.SubmenuTrigger>
  );
}

export function ContextMenuSubContent({
  side = 'inline-end',
  align = 'start',
  sideOffset = 4,
  ...props
}: ContextMenuContentProps) {
  return <ContextMenuContent side={side} align={align} sideOffset={sideOffset} {...props} />;
}
