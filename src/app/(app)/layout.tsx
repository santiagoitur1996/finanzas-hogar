import { BottomNav, Sidebar } from "@/components/shell/app-nav";
import { requireHousehold } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireHousehold();
  return (
    <div className="flex min-h-dvh">
      <Sidebar householdName={ctx.household.name} />
      <main className="mx-auto w-full min-w-0 max-w-5xl flex-1 px-4 pb-28 pt-6 md:px-8 md:pb-10 md:pt-8">{children}</main>
      <BottomNav />
    </div>
  );
}
