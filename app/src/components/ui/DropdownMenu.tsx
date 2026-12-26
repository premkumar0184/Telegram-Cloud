import { type ComponentProps, type RefAttributes } from 'react';
import type { TextDirection } from '@base-ui/react/direction-provider';
import { Menu as BaseMenu } from '@base-ui/react/menu';
import { Check, ChevronRight } from 'lucide-react';
import { cx } from './cx';
import {
  mergeStateClassName,
  OverlayDirectionScope,
  OverlayPortalScope,
  useOverlayDirection,
  useOverlayPortalContainer,
} from './OverlayDirection';

const menuPopupBaseClass =
  'ui-enter-pop min-w-44 max-h-[70vh] overflow-y-auto rounded-container border border-app-border bg-app-surface-raised p-1 text-ui text-app-text shadow-[var(--shadow-floating)] outline-none';

const menuItemBaseClass =
  'flex w-full cursor-pointer select-none items-center gap-2 rounded-control px-2 py-1.5 text-ui outline-none transition-colors data-[highlighted]:bg-app-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-45';

export type DropdownMenuProps<Payload = unknown> = BaseMenu.Root.Props<Payload> & {
  dir?: TextDirection;
};

export function DropdownMenu<Payload = unknown>({ dir, ...props }: DropdownMenuProps<Payload>) {
  return (
    <OverlayDirectionScope dir={dir}>
      <BaseMenu.Root {...props} />
    </OverlayDirectionScope>
  );
}

export type DropdownMenuTriggerProps<Payload = unknown> =
  BaseMenu.Trigger.Props<Payload> & RefAttributes<HTMLElement>;

export function DropdownMenuTrigger<Payload = unknown>(props: DropdownMenuTriggerProps<Payload>) {
  return <BaseMenu.Trigger {...props} />;
}

export interface DropdownMenuPortalProps extends Omit<ComponentProps<typeof BaseMenu.Portal>, 'dir'> {
  dir?: TextDirection;
}

export function DropdownMenuPortal({ dir, container, children, ...props }: DropdownMenuPortalProps) {
  const resolvedDir = useOverlayDirection(dir);
  const resolvedContainer = useOverlayPortalContainer(container);
  return (
    <BaseMenu.Portal dir={resolvedDir} container={resolvedContainer} {...props}>
      <OverlayPortalScope dir={resolvedDir}>{children}</OverlayPortalScope>
    </BaseMenu.Portal>
  );
}

export interface DropdownMenuContentProps
  extends Omit<BaseMenu.Popup.Props, 'dir'>,
    Pick<
      BaseMenu.Positioner.Props,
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
    Pick<BaseMenu.Portal.Props, 'container' | 'keepMounted'> {
  dir?: TextDirection;
}

export function DropdownMenuContent({
  className,
  dir,
  anchor,
  positionMethod,
  side = 'bottom',
  sideOffset = 4,
  align = 'start',
  alignOffset,
  collisionBoundary,
  collisionPadding,
  sticky,
  collisionAvoidance,
  container,
  keepMounted,
  children,
  ...props
}: DropdownMenuContentProps) {
  const resolvedDir = useOverlayDirection(dir);
  return (
    <DropdownMenuPortal dir={resolvedDir} container={container} keepMounted={keepMounted}>
      <BaseMenu.Positioner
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
        <BaseMenu.Popup
          dir={resolvedDir}
          className={mergeStateClassName(menuPopupBaseClass, className)}
          {...props}
        >
          {children}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </DropdownMenuPortal>
  );
}

export type DropdownMenuGroupProps = BaseMenu.Group.Props;

export function DropdownMenuGroup(props: DropdownMenuGroupProps) {
  return <BaseMenu.Group {...props} />;
}

export type DropdownMenuLabelProps = BaseMenu.GroupLabel.Props;

export function DropdownMenuLabel({ className, ...props }: DropdownMenuLabelProps) {
  return (
    <BaseMenu.GroupLabel
      className={mergeStateClassName('px-2 py-1 text-badge font-semibold text-app-text-tertiary', className)}
      {...props}
    />
  );
}

export interface DropdownMenuItemProps extends BaseMenu.Item.Props {
  tone?: 'default' | 'danger';
  inset?: boolean;
}

export function DropdownMenuItem({
  className,
  tone = 'default',
  inset = false,
  ...props
}: DropdownMenuItemProps) {
  return (
    <BaseMenu.Item
      className={mergeStateClassName(
        cx(menuItemBaseClass, tone === 'danger' ? 'text-app-danger' : 'text-app-text', inset && 'ps-8'),
        className,
      )}
      {...props}
    />
  );
}

export type DropdownMenuCheckboxItemProps = BaseMenu.CheckboxItem.Props;

export function DropdownMenuCheckboxItem({
  className,
  children,
  ...props
}: DropdownMenuCheckboxItemProps) {
  return (
    <BaseMenu.CheckboxItem
      className={mergeStateClassName(
        cx(menuItemBaseClass, 'relative pe-2 ps-8 text-app-text data-[checked]:bg-app-selected'),
        className,
      )}
      {...props}
    >
      <span className="pointer-events-none absolute start-2 flex h-4 w-4 items-center justify-center">
        <BaseMenu.CheckboxItemIndicator>
          <Check className="h-3.5 w-3.5 text-app-accent-text" aria-hidden="true" />
        </BaseMenu.CheckboxItemIndicator>
      </span>
      {children}
    </BaseMenu.CheckboxItem>
  );
}

export type DropdownMenuRadioGroupProps = BaseMenu.RadioGroup.Props;

export function DropdownMenuRadioGroup(props: DropdownMenuRadioGroupProps) {
  return <BaseMenu.RadioGroup {...props} />;
}

export type DropdownMenuRadioItemProps = BaseMenu.RadioItem.Props;

export function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: DropdownMenuRadioItemProps) {
  return (
    <BaseMenu.RadioItem
      className={mergeStateClassName(
        cx(menuItemBaseClass, 'relative pe-2 ps-8 text-app-text data-[checked]:bg-app-selected'),
        className,
      )}
      {...props}
    >
      <span className="pointer-events-none absolute start-2 flex h-4 w-4 items-center justify-center">
        <BaseMenu.RadioItemIndicator>
          <span className="h-2 w-2 rounded-full bg-app-accent" />
        </BaseMenu.RadioItemIndicator>
      </span>
      {children}
    </BaseMenu.RadioItem>
  );
}

export type DropdownMenuSeparatorProps = BaseMenu.Separator.Props;

export function DropdownMenuSeparator({ className, ...props }: DropdownMenuSeparatorProps) {
  return (
    <BaseMenu.Separator
      className={mergeStateClassName('my-1 h-px bg-app-border-subtle', className)}
      {...props}
    />
  );
}

export type DropdownMenuSubProps = BaseMenu.SubmenuRoot.Props;

export function DropdownMenuSub(props: DropdownMenuSubProps) {
  return <BaseMenu.SubmenuRoot {...props} />;
}

export interface DropdownMenuSubTriggerProps extends BaseMenu.SubmenuTrigger.Props {
  inset?: boolean;
}

export function DropdownMenuSubTrigger({
  className,
  inset = false,
  children,
  ...props
}: DropdownMenuSubTriggerProps) {
  return (
    <BaseMenu.SubmenuTrigger
      className={mergeStateClassName(cx(menuItemBaseClass, 'text-app-text', inset && 'ps-8'), className)}
      {...props}
    >
      {children}
      <ChevronRight className="ms-auto h-3.5 w-3.5 text-app-text-tertiary rtl:rotate-180" aria-hidden="true" />
    </BaseMenu.SubmenuTrigger>
  );
}

export function DropdownMenuSubContent({
  side = 'inline-end',
  align = 'start',
  sideOffset = 4,
  ...props
}: DropdownMenuContentProps) {
  return <DropdownMenuContent side={side} align={align} sideOffset={sideOffset} {...props} />;
}
