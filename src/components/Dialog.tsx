import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";

type DialogProps = Omit<ComponentPropsWithoutRef<"dialog">, "open" | "onClose" | "onCancel"> & {
  dismiss: () => void;
};

// React owns the lifetime of each opening. A native close event arrives
// after focus returns and can otherwise dismiss the next opening.
export function Dialog({ dismiss, ...props }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // Restore native focus while the dialog is still attached.
    return () => dialog.close();
  }, []);

  return <dialog {...props} ref={ref} onCancel={event => {
    event.preventDefault();
    dismiss();
  }} />;
}
