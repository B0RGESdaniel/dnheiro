import { Suspense } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { HeaderLead, HeaderLeadProvider } from "@/components/header-lead";
import { PageTitle } from "@/components/nav-links";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

// Static shell; the session is read inside Suspense boundaries (Cache Components).
// Each page guards its own data with requireSession().
// Room for the detail panel and Início's full width come from the pages (PageStyle), not from `:has()`:
// navigation keeps the previous page hidden in the DOM.
// `header`: the screen's actions in the top bar, right-aligned (the @header slot, one page per screen).
// ConfirmProvider wraps the header too: its dialogs can ask for confirmation.
// HeaderLead: a spot before the title the page's client content fills (Transações' "select the page").
export default function AppLayout({ children, header }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <ConfirmProvider>
        <HeaderLeadProvider>
          <SidebarInset className="[--detail-panel:26rem] xl:[--detail-panel:32rem] 2xl:[--detail-panel:38rem]">
            <header className="flex h-14 items-center gap-4 border-b border-border px-4">
              <SidebarTrigger aria-label="Mostrar ou esconder o menu" />
              <HeaderLead />
              <Suspense>
                <PageTitle />
              </Suspense>
              <div className="ml-auto flex min-w-0 items-center">{header}</div>
            </header>
            <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">{children}</main>
          </SidebarInset>
        </HeaderLeadProvider>
      </ConfirmProvider>
    </SidebarProvider>
  );
}
