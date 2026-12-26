import { PlatformCutover } from '@/components/platform/PlatformCutover';
import { PlatformShell } from "@/components/platform/PlatformShell";

export default function PlatformLayout({ children }: { children: React.ReactNode }) {
    if (process.env.NEXT_PUBLIC_PLATFORM_URL) return <PlatformCutover origin={process.env.NEXT_PUBLIC_PLATFORM_URL} />;
    return <PlatformShell>{children}</PlatformShell>;
}
