import {
  useImperativeHandle,
  useRef,
  useState,
  type ComponentProps,
  type RefAttributes,
} from 'react';
import { AlertDialog as BaseAlertDialog } from '@base-ui/react/alert-dialog';
import type { TextDirection } from '@base-ui/react/direction-provider';
import { Button, type ButtonProps } from './Button';
import { cx } from './cx';
import {
  DialogEscapeBridge,
  DialogEscapeProvider,
  mergeLayerClassName,
  mergeStateClassName,
  OverlayDirectionScope,
  OverlayPortalScope,
  useMergedPopupRef,
  useOverlayDirection,
  useOverlayPortalContainer,
} from './OverlayDirection';

const DEFAULT_ALERT_DIALOG_Z_INDEX = 'z-[240]';

export type AlertDialogProps<Payload = unknown> = BaseAlertDialog.Root.Props<Payload> & {
  dir?: TextDirection;
};

export function AlertDialog<Payload = unknown>({
  dir,
  actionsRef: actionsRefProp,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  ...props
}: AlertDialogProps<Payload>) {
  const internalActionsRef = useRef<BaseAlertDialog.Root.Actions | null>(null);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(Boolean(defaultOpen));
  const isControlled = openProp !== undefined;
  const isOpen = isControlled ? Boolean(openProp) : uncontrolledOpen;

  useImperativeHandle(
    actionsRefProp,
    () => ({
      unmount: () => internalActionsRef.current?.unmount(),
      close: () => internalActionsRef.current?.close(),
    }),
    [],
  );

  const handleOpenChange: AlertDialogProps<Payload>['onOpenChange'] = (nextOpen, eventDetails) => {
    onOpenChange?.(nextOpen, eventDetails);
    if (!isControlled && !eventDetails.isCanceled) {
      setUncontrolledOpen(nextOpen);
    }
  };

  return (
    <OverlayDirectionScope dir={dir}>
      <DialogEscapeProvider isOpen={isOpen} actionsRef={internalActionsRef}>
        <BaseAlertDialog.Root
          open={openProp}
          defaultOpen={defaultOpen}
          onOpenChange={handleOpenChange}
          actionsRef={internalActionsRef}
          {...props}
        />
      </DialogEscapeProvider>
    </OverlayDirectionScope>
  );
}

export type AlertDialogTriggerProps<Payload = unknown> =
  BaseAlertDialog.Trigger.Props<Payload> & RefAttributes<HTMLElement>;

export function AlertDialogTrigger<Payload = unknown>(props: AlertDialogTriggerProps<Payload>) {
  return <BaseAlertDialog.Trigger {...props} />;
}

export interface AlertDialogPortalProps
  extends Omit<ComponentProps<typeof BaseAlertDialog.Portal>, 'dir'> {
  dir?: TextDirection;
}

export function AlertDialogPortal({ dir, container, children, ...props }: AlertDialogPortalProps) {
  const resolvedDir = useOverlayDirection(dir);
  const resolvedContainer = useOverlayPortalContainer(container);
  return (
    <BaseAlertDialog.Portal dir={resolvedDir} container={resolvedContainer} {...props}>
      <OverlayPortalScope dir={resolvedDir}>{children}</OverlayPortalScope>
    </BaseAlertDialog.Portal>
  );
}

export type AlertDialogBackdropProps = ComponentProps<typeof BaseAlertDialog.Backdrop> & {
  zIndexClassName?: string;
};

export function AlertDialogBackdrop({
  className,
  zIndexClassName,
  ...props
}: AlertDialogBackdropProps) {
  return (
    <BaseAlertDialog.Backdrop
      className={mergeLayerClassName(
        'fixed inset-0 bg-app-overlay backdrop-blur-sm transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0',
        DEFAULT_ALERT_DIALOG_Z_INDEX,
        zIndexClassName,
        className,
      )}
      {...props}
    />
  );
}

export type AlertDialogViewportProps = ComponentProps<typeof BaseAlertDialog.Viewport> & {
  zIndexClassName?: string;
};

export function AlertDialogViewport({
  className,
  zIndexClassName,
  ...props
}: AlertDialogViewportProps) {
  return (
    <BaseAlertDialog.Viewport
      className={mergeLayerClassName(
        'fixed inset-0 flex items-center justify-center overflow-y-auto p-4 text-ui',
        DEFAULT_ALERT_DIALOG_Z_INDEX,
        zIndexClassName,
        className,
      )}
      {...props}
    />
  );
}

export interface AlertDialogContentProps
  extends Omit<ComponentProps<typeof BaseAlertDialog.Popup>, 'dir'> {
  dir?: TextDirection;
  keepMounted?: AlertDialogPortalProps['keepMounted'];
  container?: AlertDialogPortalProps['container'];
  zIndexClassName?: string;
  backdropClassName?: AlertDialogBackdropProps['className'];
  viewportClassName?: AlertDialogViewportProps['className'];
}

export function AlertDialogContent({
  className,
  backdropClassName,
  viewportClassName,
  zIndexClassName,
  children,
  dir,
  keepMounted,
  container,
  ref,
  ...props
}: AlertDialogContentProps) {
  const resolvedDir = useOverlayDirection(dir);
  const popupRef = useRef<HTMLDivElement>(null);
  const mergedRef = useMergedPopupRef(popupRef, ref);
  return (
    <AlertDialogPortal dir={resolvedDir} keepMounted={keepMounted} container={container}>
      <AlertDialogBackdrop zIndexClassName={zIndexClassName} className={backdropClassName} />
      <AlertDialogViewport zIndexClassName={zIndexClassName} className={viewportClassName}>
        <BaseAlertDialog.Popup
          ref={mergedRef}
          dir={resolvedDir}
          aria-modal={true}
          className={mergeStateClassName(
            'ui-enter-pop my-auto w-full max-w-md rounded-overlay border border-app-border bg-app-surface-raised p-6 text-ui text-app-text shadow-[var(--shadow-floating)] outline-none',
            className,
          )}
          {...props}
        >
          {children}
        </BaseAlertDialog.Popup>
        <DialogEscapeBridge popupRef={popupRef} />
      </AlertDialogViewport>
    </AlertDialogPortal>
  );
}

export type AlertDialogHeaderProps = ComponentProps<'div'>;

export function AlertDialogHeader({ className, ...props }: AlertDialogHeaderProps) {
  return <div className={cx('flex flex-col space-y-1.5 text-start', className)} {...props} />;
}

export type AlertDialogFooterProps = ComponentProps<'div'>;

export function AlertDialogFooter({ className, ...props }: AlertDialogFooterProps) {
  return (
    <div
      className={cx('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  );
}

export type AlertDialogTitleProps = ComponentProps<typeof BaseAlertDialog.Title>;

export function AlertDialogTitle({ className, ...props }: AlertDialogTitleProps) {
  return (
    <BaseAlertDialog.Title
      className={mergeStateClassName('text-app-title font-semibold text-app-text', className)}
      {...props}
    />
  );
}

export type AlertDialogDescriptionProps = ComponentProps<typeof BaseAlertDialog.Description>;

export function AlertDialogDescription({ className, ...props }: AlertDialogDescriptionProps) {
  return (
    <BaseAlertDialog.Description
      className={mergeStateClassName('text-ui leading-relaxed text-app-text-secondary', className)}
      {...props}
    />
  );
}

export type AlertDialogCloseProps = ComponentProps<typeof BaseAlertDialog.Close>;

export function AlertDialogClose(props: AlertDialogCloseProps) {
  return <BaseAlertDialog.Close {...props} />;
}

export type AlertDialogActionProps = ButtonProps;

export function AlertDialogAction({ variant = 'primary', ...props }: AlertDialogActionProps) {
  return <Button variant={variant} {...props} />;
}

export type AlertDialogCancelProps = Omit<ComponentProps<typeof BaseAlertDialog.Close>, 'render'> &
  Pick<ButtonProps, 'variant' | 'size' | 'leadingIcon' | 'trailingIcon'> & {
    render?: ComponentProps<typeof BaseAlertDialog.Close>['render'];
  };

export function AlertDialogCancel({
  variant = 'secondary',
  size = 'md',
  leadingIcon,
  trailingIcon,
  render,
  ...props
}: AlertDialogCancelProps) {
  return (
    <BaseAlertDialog.Close
      render={
        render ?? (
          <Button
            variant={variant}
            size={size}
            leadingIcon={leadingIcon}
            trailingIcon={trailingIcon}
          />
        )
      }
      {...props}
    />
  );
}
