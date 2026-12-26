import { AuthProvider } from "@/components/AuthProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
    title: {
        default: "Spectra",
        template: "%s | Spectra",
    },
    description: "Enterprise Digital Signage System powered by Orion LED",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <body suppressHydrationWarning>
                <ThemeProvider>
                    <AuthProvider>
                        <div className="bg-mesh"></div>
                        <div className="app-layout">{children}</div>
                    </AuthProvider>
                </ThemeProvider>
            </body>
        </html>
    );
}
