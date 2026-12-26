"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { easeOutExpo, fadeIn, fadeUp, scaleIn, stagger, viewportOnce } from "./motion";
import {
    ArrowRight,
    CalendarClock,
    Menu,
    MonitorSmartphone,
    ShieldCheck,
    Wifi,
    X,
} from "lucide-react";
import { OrionLogo } from "@/components/shared/OrionLogo";
import { CapabilityStage } from "./CapabilityStage";
import { DemoModal } from "./DemoModal";
import { HeroStage } from "./HeroStage";
import { IndustriesStage } from "./IndustriesStage";
import { MarqueeRail } from "./MarqueeRail";
import { WhyStage } from "./WhyStage";
import styles from "./landing.module.css";

const navLinks = [
    { href: "#home", label: "Home" },
    { href: "#about", label: "Product" },
    { href: "#why", label: "Why Spectra" },
    { href: "#solutions", label: "Industries" },
    { href: "#contact", label: "Contact" },
];

const marqueePrimary = [
    { label: "Centralized Management", hint: "One desk" },
    { label: "Smart Scheduling", hint: "Right time" },
    { label: "Multi-Display Control", hint: "Every screen" },
    { label: "Remote Publishing", hint: "Push live" },
    { label: "Proof of Play", hint: "Verified" },
    { label: "Device Monitoring", hint: "Online / Offline" },
    { label: "Playlist Control", hint: "Sequenced" },
    { label: "Excel Reports", hint: "Export ready" },
];

const marqueeSecondary = [
    { label: "Retail Networks" },
    { label: "Corporate Lobbies" },
    { label: "Malls & Commercial" },
    { label: "Hospitality" },
    { label: "Healthcare" },
    { label: "Education Campuses" },
    { label: "Transit Hubs" },
    { label: "Digital OOH" },
];

export function LandingPage() {
    const [demoOpen, setDemoOpen] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 8);
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    const openDemo = () => {
        setMenuOpen(false);
        setDemoOpen(true);
    };

    return (
        <div className={styles.shell} id="home" data-testid="spectra-landing">
            <div className={styles.ambient} aria-hidden="true">
                <span className={styles.orbA} />
                <span className={styles.orbB} />
                <span className={styles.orbC} />
            </div>

            <motion.header
                className={`${styles.header} ${scrolled ? styles.headerScrolled : ""}`}
                initial={{ y: -24, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.7, ease: easeOutExpo }}
            >
                <div className={styles.headerInner}>
                    <motion.a
                        href="#home"
                        className={styles.brand}
                        aria-label="Orion Spectra home"
                        whileHover={{ scale: 1.02 }}
                        transition={{ type: "spring", stiffness: 320, damping: 22 }}
                    >
                        <OrionLogo height={84} transparent priority />
                    </motion.a>

                    <nav className={styles.nav} aria-label="Primary">
                        {navLinks.map((link, index) => (
                            <motion.a
                                key={link.href}
                                href={link.href}
                                initial={{ opacity: 0, y: -8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.12 + index * 0.04, duration: 0.45, ease: easeOutExpo }}
                            >
                                {link.label}
                            </motion.a>
                        ))}
                    </nav>

                    <div className={styles.headerActions}>
                        <motion.button
                            type="button"
                            className={styles.btnGhost}
                            onClick={openDemo}
                            whileHover={{ y: -1 }}
                            whileTap={{ scale: 0.98 }}
                        >
                            Book a Demo
                        </motion.button>
                        <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }}>
                            <Link href="/login" className={styles.btnPrimary}>
                                Login
                            </Link>
                        </motion.div>
                        <button
                            type="button"
                            className={styles.menuBtn}
                            aria-label={menuOpen ? "Close menu" : "Open menu"}
                            aria-expanded={menuOpen}
                            onClick={() => setMenuOpen((open) => !open)}
                        >
                            {menuOpen ? <X size={20} /> : <Menu size={20} />}
                        </button>
                    </div>
                </div>

                <AnimatePresence>
                    {menuOpen ? (
                        <motion.div
                            className={styles.mobileMenu}
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.28, ease: easeOutExpo }}
                        >
                            {navLinks.map((link) => (
                                <a key={link.href} href={link.href} onClick={() => setMenuOpen(false)}>
                                    {link.label}
                                </a>
                            ))}
                            <button type="button" className={styles.btnGhost} onClick={openDemo}>
                                Book a Demo
                            </button>
                            <Link href="/login" className={styles.btnPrimary} onClick={() => setMenuOpen(false)}>
                                Login
                            </Link>
                        </motion.div>
                    ) : null}
                </AnimatePresence>
            </motion.header>

            <main>
                <HeroStage onBookDemo={openDemo} />

                <motion.section
                    className={styles.marqueeSection}
                    variants={fadeIn}
                    initial="hidden"
                    whileInView="show"
                    viewport={viewportOnce}
                    aria-label="Capabilities and industries"
                >
                    <MarqueeRail items={marqueePrimary} direction="left" speedSeconds={32} />
                    <MarqueeRail items={marqueeSecondary} direction="right" speedSeconds={38} />
                </motion.section>

                <CapabilityStage />

                <WhyStage />

                <IndustriesStage />

                <motion.section
                    className={styles.pillars}
                    variants={stagger}
                    initial="hidden"
                    whileInView="show"
                    viewport={viewportOnce}
                >
                    {[
                        { icon: MonitorSmartphone, title: "Create", body: "Build playlists, layouts and tickers from one library." },
                        { icon: CalendarClock, title: "Schedule", body: "Automate what plays, where and when." },
                        { icon: Wifi, title: "Publish", body: "Push updates remotely to selected LED displays." },
                        { icon: ShieldCheck, title: "Monitor", body: "Track device health, status and Proof of Play." },
                    ].map((item) => {
                        const Icon = item.icon;
                        return (
                            <motion.div key={item.title} className={styles.pillar} variants={fadeUp} whileHover={{ y: -4 }}>
                                <Icon size={22} />
                                <h3>{item.title}</h3>
                                <p>{item.body}</p>
                            </motion.div>
                        );
                    })}
                </motion.section>

                <section className={styles.ctaSection} id="contact">
                    <motion.div
                        className={styles.ctaInner}
                        variants={scaleIn}
                        initial="hidden"
                        whileInView="show"
                        viewport={viewportOnce}
                    >
                        <div className={styles.ctaShine} aria-hidden="true" />
                        <p className={styles.eyebrowLight}>Experience Orion Spectra</p>
                        <h2>Your content. Your displays. Your control.</h2>
                        <p>Centralize your LED network. Simplify content management. Automate communication.</p>
                        <p className={styles.ctaBrandLine}>Orion Spectra · Create | Schedule | Publish | Monitor</p>
                        <div className={styles.heroCtas}>
                            <motion.button
                                type="button"
                                className={styles.btnOnDark}
                                onClick={openDemo}
                                whileHover={{ y: -2, scale: 1.02 }}
                                whileTap={{ scale: 0.98 }}
                            >
                                Request a Demo
                                <ArrowRight size={16} />
                            </motion.button>
                            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
                                <Link href="/login" className={styles.btnGhostOnDark}>
                                    CMS Login
                                </Link>
                            </motion.div>
                        </div>
                    </motion.div>
                </section>
            </main>

            <footer className={styles.footer}>
                <div className={styles.footerGrid}>
                    <div className={styles.footerBrand}>
                        <OrionLogo height={46} transparent />
                        <p>
                            Orion Spectra is the centralized LED content management system for teams that need to
                            create, schedule, publish and monitor digital displays from one platform.
                        </p>
                    </div>
                    <div>
                        <h4>Navigate</h4>
                        <div className={styles.footerLinks}>
                            {navLinks.map((link) => (
                                <a key={link.href} href={link.href}>
                                    {link.label}
                                </a>
                            ))}
                        </div>
                    </div>
                    <div>
                        <h4>Product</h4>
                        <div className={styles.footerLinks}>
                            <a href="#why">Why Spectra</a>
                            <a href="#solutions">Industries</a>
                            <Link href="/login">Login</Link>
                        </div>
                    </div>
                    <div>
                        <h4>Get started</h4>
                        <div className={styles.footerLinks}>
                            <button type="button" onClick={openDemo}>
                                Book a Demo
                            </button>
                            <Link href="/login">CMS Login</Link>
                        </div>
                    </div>
                </div>
                <div className={styles.footerBottom}>
                    <p>© {new Date().getFullYear()} Orion LED. All rights reserved.</p>
                </div>
            </footer>

            <DemoModal open={demoOpen} onClose={() => setDemoOpen(false)} />
        </div>
    );
}
