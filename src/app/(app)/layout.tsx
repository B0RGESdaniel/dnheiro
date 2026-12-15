import { Suspense } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { AppTabBar } from "@/components/app-tab-bar";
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
// On the phone the top bar stays at the top while the page scrolls, and the tab bar replaces the sidebar (below md).
// On the phone `main` is at least a screen tall, so the page always scrolls: when it doesn't (a short loading state),
// iOS (the PWA) moves the fixed tab bar up by the bottom safe area until it does again.
// HeaderLead: a spot before the title the page's client content fills (Transações' "select the page").
export default function AppLayout({ children, header }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <ConfirmProvider>
        <HeaderLeadProvider>
          <SidebarInset className="[--detail-panel:26rem] xl:[--detail-panel:32rem] 2xl:[--detail-panel:38rem]">
            <header className="relative flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center pt-[env(safe-area-inset-top)] gap-4 border-b border-border bg-background px-4 max-lg:sticky max-lg:top-0 max-lg:z-10">
              <SidebarTrigger aria-label="Mostrar ou esconder o menu" className="max-md:hidden" />
              <HeaderLead />
              <Suspense>
                <PageTitle />
              </Suspense>
              <div className="ml-auto flex min-w-0 items-center">{header}</div>
            </header>
            <main className="mx-auto w-full max-w-7xl flex-1 max-md:min-h-lvh px-4 pt-6 pb-[calc(var(--bottom-chrome)+1.5rem)] sm:px-6 sm:pt-8 md:pb-8">{children}</main>
            <AppTabBar />
          </SidebarInset>
        </HeaderLeadProvider>
      </ConfirmProvider>
    </SidebarProvider>
  );
}
