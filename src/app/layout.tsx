import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter/opsz.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Seabird NestCam Annotation",
  description: "A desktop and web app for reviewing seabird nest camera images and managing annotations.",
  applicationName: "Seabird NestCam",
  appleWebApp: {
    capable: true,
    title: "NestCam",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1f6f78" },
    { media: "(prefers-color-scheme: dark)", color: "#0f171a" },
  ],
};

const COLOR_SCHEME_INIT_SCRIPT = `try{var s=localStorage.getItem("seabird-color-scheme");if(s==="light"||s==="dark"){var m=document.querySelector('meta[name="color-scheme"]');if(m)m.setAttribute("content",s);}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta name="color-scheme" content="light dark" suppressHydrationWarning />
        <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_INIT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}