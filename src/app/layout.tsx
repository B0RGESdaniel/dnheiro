import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { privacyScript } from "@/features/privacy/privacy";
import "./globals.css";

const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "dnheiro",
  description: "Finanças pessoais",
  // Installed on iOS: full screen under a translucent status bar (the safe areas already keep content clear).
  appleWebApp: { capable: true, title: "dnheiro", statusBarStyle: "black-translucent" },
};

// cover: the page reaches under the notch and the home indicator; fixed and sticky bars keep clear with env(safe-area-inset-*).
export const viewport: Viewport = {
  themeColor: "#0b0b0c",
  viewportFit: "cover",
};

// The app is dark only: `dark` is fixed on <html> so shadcn's `dark:` variants apply.
// suppressHydrationWarning: the privacy script (`privacy`) sets a class on <html> before hydration.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geist.variable} ${geistMono.variable} dark h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: privacyScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster />
      </body>
    </html>
  );
}
