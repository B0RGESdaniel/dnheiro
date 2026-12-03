import { Suspense } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { PageTitle } from "@/components/nav-links";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

// Static shell; the session is read inside Suspense boundaries (Cache Components).
// Each page guards its own data with requireSession().
// `header`: the screen's actions in the top bar, right-aligned (the @header slot, one page per screen).
export default function AppLayout({ children, header }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="[--detail-panel:26rem] lg:has-data-detail-panel:pr-(--detail-panel) xl:[--detail-panel:32rem] 2xl:[--detail-panel:38rem]">
        <header className="flex h-14 items-center gap-4 border-b border-border px-4">
          <SidebarTrigger aria-label="Mostrar ou esconder o menu" />
          <Suspense>
            <PageTitle />
          </Suspense>
          <div className="ml-auto flex min-w-0 items-center">{header}</div>
        </header>
        {/* Início marks itself `data-full-width`: its cards take the whole width, its panel opens over them. */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8 has-data-full-width:max-w-none">
          <ConfirmProvider>{children}</ConfirmProvider>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
