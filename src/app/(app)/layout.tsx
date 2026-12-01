import { AppSidebar } from "@/components/app-sidebar";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

// Static shell; the session is read inside Suspense boundaries (Cache Components).
// Each page guards its own data with requireSession().
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="flex h-12 items-center border-b border-border px-3">
          <SidebarTrigger aria-label="Mostrar ou esconder o menu" />
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">
          <ConfirmProvider>{children}</ConfirmProvider>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
