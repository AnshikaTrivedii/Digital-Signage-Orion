import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";

export const metadata: Metadata = {
    title: "Orion Spectra | LED Content Management System",
    description:
        "Orion Spectra is a centralized LED CMS to create, manage, schedule, publish and monitor digital displays from one platform.",
};

export default function HomePage() {
    return <LandingPage />;
}
