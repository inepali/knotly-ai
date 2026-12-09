// src/components/ui/ConfirmDialog.tsx — the app's confirm box. Use it instead of the browser's
// window.confirm / alert / prompt (see README → "Dialogs and confirms").
//
//   const [confirm, confirmDialog] = useConfirm();
//   ...
//   if (!(await confirm({ title: "Switch off Columbia, SC?", message: "...", confirmLabel: "Switch off", tone: "danger" }))) return;
//   ...
//   return <>{...}{confirmDialog}</>;
//
// Built on the native <dialog> + showModal(), like the other popups: focus is trapped, Esc and a
// click on the backdrop cancel, and it stacks correctly on top of another open <dialog>.
"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { buttonClasses } from "@/components/ui/fields";

export type ConfirmOptions = {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" for anything destructive or hard to undo (red button). */
  tone?: "default" | "danger";
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

function ConfirmDialog({ pending, onAnswer }: { pending: Pending | null; onAnswer: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (pending && !el.open) {
      el.showModal();
      // Start on Cancel so Enter never confirms something destructive by accident.
      cancelRef.current?.focus();
    } else if (!pending && el.open) el.close();
  }, [pending]);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby="confirm-dialog-title"
      aria-describedby={pending?.message ? "confirm-dialog-message" : undefined}
      onCancel={(e) => {
        e.preventDefault(); // Esc: answer "no" ourselves so the promise always settles.
        onAnswer(false);
      }}
      onClick={(e) => e.target === ref.current && onAnswer(false)}
      className="m-auto w-full max-w-md rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40"
    >
      {pending && (
        <div className="p-6">
          <h2 id="confirm-dialog-title" className="text-lg font-semibold text-gray-900">
            {pending.title}
          </h2>
          {pending.message && (
            <div id="confirm-dialog-message" className="mt-2 text-sm text-gray-600">
              {pending.message}
            </div>
          )}
          <div className="mt-6 flex justify-end gap-3">
            <button ref={cancelRef} type="button" className={buttonClasses("outline", "md")} onClick={() => onAnswer(false)}>
              {pending.cancelLabel ?? "Cancel"}
            </button>
            <button
              type="button"
              className={buttonClasses(pending.tone === "danger" ? "danger" : "primary", "md")}
              onClick={() => onAnswer(true)}
            >
              {pending.confirmLabel ?? "Confirm"}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

/** Returns an async confirm() and the dialog element to render once in the component. */
export function useConfirm(): [(o: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [pending, setPending] = useState<Pending | null>(null);

  const confirm = useCallback(
    (o: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        setPending((prev) => {
          prev?.resolve(false); // a second confirm while one is open cancels the first
          return { ...o, resolve };
        });
      }),
    []
  );

  const onAnswer = useCallback((ok: boolean) => {
    setPending((prev) => {
      prev?.resolve(ok);
      return null;
    });
  }, []);

  return [confirm, <ConfirmDialog key="confirm-dialog" pending={pending} onAnswer={onAnswer} />];
}
