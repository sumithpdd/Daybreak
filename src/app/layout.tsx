import type { Metadata, Viewport } from 'next'
import { Providers } from "@/redux/provider";
import { AuthProvider } from "./components/AuthProvider";
import { Montserrat, Plus_Jakarta_Sans } from "next/font/google";
import ServiceWorkerRegister from "./components/morning/ServiceWorkerRegister";
import ChatPanel from "./components/hub/ChatPanel";
import './globals.css'

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-montserrat",
});

// Plus Jakarta Sans is the original kanban/OKR font; kept so those pages match
// the source app, while the morning page uses Montserrat.
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  title: 'Daybreak Hub',
  description: 'Personal hub: morning page, tasks, OKRs, habits, focus timer and time tracking.',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#070b14',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${montserrat.variable} ${jakarta.variable}`}>
      <body className="font-sans antialiased min-h-screen">
        <AuthProvider>
          <Providers>
            {children}
            <ChatPanel />
          </Providers>
        </AuthProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  )
}
