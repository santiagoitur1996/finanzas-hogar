import { Compass } from "lucide-react";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-10">
      <div className="mb-8 flex items-center gap-2 text-lg font-semibold tracking-tight">
        <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
          <Compass className="size-5" aria-hidden />
        </span>
        Brújula
      </div>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
