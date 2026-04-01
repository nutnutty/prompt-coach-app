import type { Metadata, Viewport } from 'next'
import { ClerkProvider } from '@clerk/nextjs'
import './globals.css'

export const metadata: Metadata = {
  title: 'Prompt Coach',
  description: 'วิเคราะห์ Prompt, คำนวณค่าใช้จ่าย, และโค้ชการใช้งาน AI หลาย provider อย่างมีประสิทธิภาพ',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Prompt Coach',
  },
  icons: {
    icon: '/icon-192.png',
    apple: '/icon-192.png',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5f6f7' },
    { media: '(prefers-color-scheme: dark)', color: '#0c0f10' },
  ],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <ClerkProvider>
      <html lang="th" suppressHydrationWarning>
        <head>
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        </head>
        <body className="min-h-screen relative overflow-x-hidden">
          <div className="liquid-bg" aria-hidden="true">
            <div className="liquid-blob blob-1" />
            <div className="liquid-blob blob-2" />
            <div className="liquid-blob blob-3" />
          </div>
          <div className="relative z-10">{children}</div>
        </body>
      </html>
    </ClerkProvider>
  )
}
