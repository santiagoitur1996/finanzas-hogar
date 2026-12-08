"use client";

import { useEffect, useRef, useState, useTransition, type ComponentProps } from "react";
import type { FormState } from "@/lib/form";

/**
 * Formulario para Server Actions con `useActionState` que NO restablece los campos tras enviar.
 *
 * Con `<form action={fn}>`, React 19 ejecuta `form.reset()` después de cada envío. Si el servidor devuelve un
 * error de validación, los selectores vuelven a su primera opción (aunque sean controlados: React no los
 * resincroniza) y un segundo envío guardaría, por ejemplo, otra cuenta sin que el usuario lo note.
 * Aquí enviamos dentro de una transición (conserva `isPending`) y, solo cuando la acción reporta éxito
 * (`state.ok`), remontamos el formulario para limpiarlo.
 */
export function ActionForm({
  action,
  state,
  children,
  ...props
}: Omit<ComponentProps<"form">, "action" | "onSubmit"> & { action: (formData: FormData) => void; state?: FormState }) {
  const ref = useRef<HTMLFormElement>(null);
  const [, startTransition] = useTransition();
  const [generation, setGeneration] = useState(0);
  const lastOk = useRef<FormState | undefined>(undefined);

  useEffect(() => {
    if (state?.ok && state !== lastOk.current) {
      lastOk.current = state;
      setGeneration((g) => g + 1);
    }
  }, [state]);

  return (
    <form
      key={generation}
      ref={ref}
      {...props}
      onSubmit={(event) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const formData = new FormData(event.currentTarget, submitter);
        startTransition(() => action(formData));
      }}
    >
      {children}
    </form>
  );
}
