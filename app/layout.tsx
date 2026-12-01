import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { AuthProvider } from '@/contexts/auth-context'
import { SessionLockProvider } from '@/contexts/session-lock-context'
import { GlobalBarcodeProvider } from '@/contexts/global-barcode-context'
import { AppDataProviders } from '@/contexts/app-data-providers'
import { PinLockScreen } from '@/components/pin-lock-screen'
import { Toaster } from '@/components/ui/toaster'
import { AppLayout } from '@/components/app-layout'
import { brand } from '@/lib/brand'
import './globals.css'

const _geist = Geist({ subsets: ["latin"] });
const _geistMono = Geist_Mono({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: brand.name,
  description: brand.description,
  icons: {
    icon: [
      { url: brand.icons.favicon, sizes: 'any' },
      { url: brand.icons.favicon16, sizes: '16x16', type: 'image/png' },
      { url: brand.icons.favicon32, sizes: '32x32', type: 'image/png' },
    ],
    apple: [
      { url: brand.icons.appleTouch, sizes: '180x180', type: 'image/png' },
    ],
  },
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="tr">
      <body className={`font-sans antialiased`}>
        <AuthProvider>
          <SessionLockProvider>
            <GlobalBarcodeProvider>
              <AppDataProviders>
                <AppLayout>
                  {children}
                </AppLayout>
              </AppDataProviders>
              <PinLockScreen />
              <Toaster />
            </GlobalBarcodeProvider>
          </SessionLockProvider>
        </AuthProvider>
        <Analytics />
      </body>
    </html>
  )
}
