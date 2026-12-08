import { X } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * Cierra una pantalla de captura y lleva a su sección. Necesario porque la PWA instalada no tiene
 * botón "atrás" y en escritorio no hay barra inferior. Destino fijo (no history.back): tras
 * "guardar y registrar otro", regresar en el historial volvería al mismo formulario.
 */
export function CloseButton({ href, label = "Cerrar" }: { href: string; label?: string }) {
  return (
    <Button asChild variant="ghost" size="icon">
      <Link href={href} aria-label={label} title={label}>
        <X className="size-5" aria-hidden />
      </Link>
    </Button>
  );
}
