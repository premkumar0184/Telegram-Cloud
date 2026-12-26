import {
  createContext,
  useContext,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentProps,
  type RefAttributes,
} from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import type { TextDirection } from '@base-ui/react/direction-provider';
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

const DEFAULT_DIALOG_Z_INDEX = 'z-[220]';

const DialogModalContext = /*#__PURE__*/ createContext(true);

export type DialogProps<Payload = unknown> = BaseDialog.Root.Props<Payload> & {
  dir?: TextDirection;
};

export function Dialog<Payload = unknown>({
  dir,
  actionsRef: actionsRefProp,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  ...props
}: DialogProps<Payload>) {
  const isModal = props.modal !== false;
  const internalActionsRef = useRef<BaseDialog.Root.Actions | null>(null);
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

  const handleOpenChange: DialogProps<Payload>['onOpenChange'] = (nextOpen, eventDetails) => {
    onOpenChange?.(nextOpen, eventDetails);
    if (!isControlled && !eventDetails.isCanceled) {
      setUncontrolledOpen(nextOpen);
    }
  };

  return (
    <OverlayDirectionScope dir={dir}>
      <DialogEscapeProvider isOpen={isOpen} actionsRef={internalActionsRef}>
        <DialogModalContext.Provider value={isModal}>
          <BaseDialog.Root
            open={openProp}
            defaultOpen={defaultOpen}
            onOpenChange={handleOpenChange}
            actionsRef={internalActionsRef}
            {...props}
          />
        </DialogModalContext.Provider>
      </DialogEscapeProvider>
    </OverlayDirectionScope>
  );
}

export type DialogTriggerProps<Payload = unknown> =
  BaseDialog.Trigger.Props<Payload> & RefAttributes<HTMLElement>;

export function DialogTrigger<Payload = unknown>(props: DialogTriggerProps<Payload>) {
  return <BaseDialog.Trigger {...props} />;
}

export interface DialogPortalProps extends Omit<ComponentProps<typeof BaseDialog.Portal>, 'dir'> {
  dir?: TextDirection;
}

export function DialogPortal({ dir, container, children, ...props }: DialogPortalProps) {
  const resolvedDir = useOverlayDirection(dir);
  const resolvedContainer = useOverlayPortalContainer(container);
  return (
    <BaseDialog.Portal dir={resolvedDir} container={resolvedContainer} {...props}>
      <OverlayPortalScope dir={resolvedDir}>{children}</OverlayPortalScope>
    </BaseDialog.Portal>
  );
}

export type DialogBackdropProps = ComponentProps<typeof BaseDialog.Backdrop> & {
  zIndexClassName?: string;
};

export function DialogBackdrop({ className, zIndexClassName, ...props }: DialogBackdropProps) {
  return (
    <BaseDialog.Backdrop
      className={mergeLayerClassName(
        'fixed inset-0 bg-app-overlay backdrop-blur-sm transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0',
        DEFAULT_DIALOG_Z_INDEX,
        zIndexClassName,
        className,
      )}
      {...props}
    />
  );
}

export type DialogViewportProps = ComponentProps<typeof BaseDialog.Viewport> & {
  zIndexClassName?: string;
};

export function DialogViewport({ className, zIndexClassName, ...props }: DialogViewportProps) {
  return (
    <BaseDialog.Viewport
      className={mergeLayerClassName(
        'fixed inset-0 flex items-center justify-center overflow-y-auto p-4 text-ui',
        DEFAULT_DIALOG_Z_INDEX,
        zIndexClassName,
        className,
      )}
      {...props}
    />
  );
}

export interface DialogContentProps extends Omit<ComponentProps<typeof BaseDialog.Popup>, 'dir'> {
  dir?: TextDirection;
  keepMounted?: DialogPortalProps['keepMounted'];
  container?: DialogPortalProps['container'];
  zIndexClassName?: string;
  backdropClassName?: DialogBackdropProps['className'];
  viewportClassName?: DialogViewportProps['className'];
}

export function DialogContent({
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
}: DialogContentProps) {
  const resolvedDir = useOverlayDirection(dir);
  const isModal = useContext(DialogModalContext);
  const popupRef = useRef<HTMLDivElement>(null);
  const mergedRef = useMergedPopupRef(popupRef, ref);
  return (
    <DialogPortal dir={resolvedDir} keepMounted={keepMounted} container={container}>
      <DialogBackdrop zIndexClassName={zIndexClassName} className={backdropClassName} />
      <DialogViewport zIndexClassName={zIndexClassName} className={viewportClassName}>
        <BaseDialog.Popup
          ref={mergedRef}
          dir={resolvedDir}
          aria-modal={isModal ? true : undefined}
          className={mergeStateClassName(
            'ui-enter-pop my-auto w-full max-w-lg rounded-overlay border border-app-border bg-app-surface-raised p-6 text-ui text-app-text shadow-[var(--shadow-floating)] outline-none',
            className,
          )}
          {...props}
        >
          {children}
        </BaseDialog.Popup>
        <DialogEscapeBridge popupRef={popupRef} />
      </DialogViewport>
    </DialogPortal>
  );
}

export type DialogHeaderProps = ComponentProps<'div'>;

export function DialogHeader({ className, ...props }: DialogHeaderProps) {
  return <div className={cx('flex flex-col space-y-1.5 text-start', className)} {...props} />;
}

export type DialogFooterProps = ComponentProps<'div'>;

export function DialogFooter({ className, ...props }: DialogFooterProps) {
  return (
    <div
      className={cx('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  );
}

export type DialogTitleProps = ComponentProps<typeof BaseDialog.Title>;

export function DialogTitle({ className, ...props }: DialogTitleProps) {
  return (
    <BaseDialog.Title
      className={mergeStateClassName('text-app-title font-semibold text-app-text', className)}
      {...props}
    />
  );
}

export type DialogDescriptionProps = ComponentProps<typeof BaseDialog.Description>;

export function DialogDescription({ className, ...props }: DialogDescriptionProps) {
  return (
    <BaseDialog.Description
      className={mergeStateClassName('text-ui leading-relaxed text-app-text-secondary', className)}
      {...props}
    />
  );
}

export type DialogCloseProps = ComponentProps<typeof BaseDialog.Close>;

export function DialogClose(props: DialogCloseProps) {
  return <BaseDialog.Close {...props} />;
}
