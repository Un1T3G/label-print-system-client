import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Inter } from 'next/font/google';
import '@/app/styles/globals.css';
import { Providers } from '@/app/providers';
import { cn } from "@/shared/lib/utils";

const inter = Inter({
  subsets: ['latin', 'cyrillic'],
  variable: '--font-inter',
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f5fb' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1120' },
  ],
};

export const metadata: Metadata = {
  title: 'Помощник консультанта магазина | Печать ценников',
  description: 'Система поиска товаров, актуальных продажных цен и оперативной печати ценников',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Ценники',
  },
  formatDetection: {
    telephone: false,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="ru"
      suppressHydrationWarning
      className={cn("dark", "h-full", "antialiased", geistMono.variable, "font-sans", inter.variable)}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('label_system_theme')||'dark';var parsed=t;if(t.startsWith('{')){parsed=(JSON.parse(t).state&&JSON.parse(t).state.theme)||'dark';}if(parsed==='dark'){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}else{document.documentElement.classList.remove('dark');document.documentElement.style.colorScheme='light';}}catch(e){document.documentElement.classList.add('dark');}})()`,
          }}
        />
      </head>
      <body className="min-h-dvh flex flex-col bg-background text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
