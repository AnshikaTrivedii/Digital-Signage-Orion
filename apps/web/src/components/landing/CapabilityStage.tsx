"use client";

import Image from "next/image";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
    CalendarClock,
    Clapperboard,
    FolderKanban,
    Radio,
    Send,
} from "lucide-react";
import { easeOutExpo, fadeUp, softSpring, viewportOnce } from "./motion";
import styles from "./landing.module.css";

type Capability = {
    id: string;
    title: string;
    body: string;
    detail: string;
    icon: ReactNode;
    imageSrc: string;
    imageAlt: string;
};

const capabilities: Capability[] = [
    {
        id: "create",
        title: "Create",
        body: "Prepare engaging content for your LED displays.",
        detail: "Upload media, organize folders and assemble playlists from a shared library.",
        icon: <Clapperboard size={18} />,
        imageSrc: "/landing/showcase-create.png",
        imageAlt: "Spectra Asset Library for creating LED content",
    },
    {
        id: "manage",
        title: "Manage",
        body: "Organize media, playlists, screens and locations from one dashboard.",
        detail: "Keep every asset, playlist and screen estate structured in one workspace.",
        icon: <FolderKanban size={18} />,
        imageSrc: "/landing/showcase-create.png",
        imageAlt: "Spectra media library used to manage LED content assets",
    },
    {
        id: "schedule",
        title: "Schedule",
        body: "Plan content in advance based on date, time, campaign or location.",
        detail: "Set start and end windows so the right message plays at the right moment.",
        icon: <CalendarClock size={18} />,
        imageSrc: "/landing/showcase-schedule.png",
        imageAlt: "Spectra Scheduling calendar and timeline",
    },
    {
        id: "publish",
        title: "Publish",
        body: "Push content to one or multiple LED displays remotely.",
        detail: "Deploy selected playlists across the network without visiting each screen.",
        icon: <Send size={18} />,
        imageSrc: "/landing/showcase-publish.png",
        imageAlt: "Spectra playlist publishing controls",
    },
    {
        id: "monitor",
        title: "Monitor",
        body: "Keep track of your connected displays and content status.",
        detail: "Watch online status, device health and Proof of Play as the fleet runs.",
        icon: <Radio size={18} />,
        imageSrc: "/landing/showcase-monitor.png",
        imageAlt: "Spectra Device Management monitoring view",
    },
];

const AUTO_MS = 4200;

export function CapabilityStage() {
    const [active, setActive] = useState(0);
    const [paused, setPaused] = useState(false);
    const [ready, setReady] = useState(false);
    const current = capabilities[active];

    const select = useCallback((index: number) => {
        setActive(index);
    }, []);

    useEffect(() => {
        setReady(true);
    }, []);

    useEffect(() => {
        if (!ready || paused) return;
        const timer = window.setInterval(() => {
            setActive((value) => (value + 1) % capabilities.length);
        }, AUTO_MS);
        return () => window.clearInterval(timer);
    }, [paused, ready, active]);

    return (
        <section className={styles.capabilityStage} id="about">
            <div className={styles.capabilityAura} aria-hidden="true" />

            <motion.div
                className={styles.capabilityIntro}
                variants={fadeUp}
                initial="hidden"
                whileInView="show"
                viewport={viewportOnce}
            >
                <p className={styles.eyebrow}>What is Orion Spectra?</p>
                <h2>One platform. Complete control over your LED network.</h2>
                <p>
                    Orion Spectra simplifies how businesses manage content across LED displays. Create, organize,
                    schedule and publish remotely — whether you run one screen or many locations.
                </p>

                <div className={styles.capabilityLoopMeta} aria-hidden="true">
                    <span className={styles.capabilityLoopPulse} />
                    <em>Live control loop</em>
                    <strong>
                        {String(active + 1).padStart(2, "0")} / {String(capabilities.length).padStart(2, "0")}
                    </strong>
                </div>
            </motion.div>

            <div
                className={styles.capabilityBoard}
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
                onFocusCapture={() => setPaused(true)}
                onBlurCapture={() => setPaused(false)}
            >
                <div className={styles.capabilityRail} role="tablist" aria-label="Spectra capabilities">
                    <div className={styles.capabilityRailLine} aria-hidden="true">
                        <motion.span
                            className={styles.capabilityRailFill}
                            animate={{ height: `${((active + 1) / capabilities.length) * 100}%` }}
                            transition={softSpring}
                        />
                    </div>

                    {capabilities.map((item, index) => {
                        const isActive = index === active;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                aria-controls="capability-panel"
                                className={`${styles.capabilityStep} ${isActive ? styles.capabilityStepActive : ""}`}
                                onClick={() => select(index)}
                                onMouseEnter={() => select(index)}
                            >
                                <span className={styles.capabilityStepIndex}>
                                    {String(index + 1).padStart(2, "0")}
                                </span>
                                <span className={styles.capabilityStepIcon}>{item.icon}</span>
                                <span className={styles.capabilityStepCopy}>
                                    <strong>{item.title}</strong>
                                    <em>{item.body}</em>
                                </span>
                                {isActive ? (
                                    <motion.span
                                        className={styles.capabilityStepGlow}
                                        layoutId="capability-glow"
                                        transition={softSpring}
                                        aria-hidden="true"
                                    />
                                ) : null}
                            </button>
                        );
                    })}
                </div>

                <div className={styles.capabilityPanel} id="capability-panel" role="tabpanel">
                    <div className={styles.capabilityPreview}>
                        <div className={styles.capabilityPreviewChrome}>
                            <span />
                            <span />
                            <span />
                            <em>{current.title} · Spectra</em>
                        </div>

                        <AnimatePresence mode="wait">
                            <motion.div
                                key={current.id}
                                className={styles.capabilityPreviewFrame}
                                initial={{ opacity: 0, y: 18, scale: 0.985 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: -12, scale: 0.99 }}
                                transition={{ duration: 0.45, ease: easeOutExpo }}
                            >
                                <Image
                                    src={current.imageSrc}
                                    alt={current.imageAlt}
                                    width={1440}
                                    height={900}
                                    className={styles.capabilityPreviewImage}
                                />
                                <div className={styles.capabilityPreviewScan} aria-hidden="true" />
                            </motion.div>
                        </AnimatePresence>

                        <div className={styles.capabilityPreviewProgress} aria-hidden="true">
                            <motion.span
                                key={`${current.id}-progress`}
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: paused ? 0 : 1 }}
                                transition={{ duration: AUTO_MS / 1000, ease: "linear" }}
                            />
                        </div>
                    </div>

                    <AnimatePresence mode="wait">
                        <motion.div
                            key={`${current.id}-copy`}
                            className={styles.capabilityPanelCopy}
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={{ duration: 0.35, ease: easeOutExpo }}
                        >
                            <p className={styles.capabilityPanelKicker}>
                                <span>{current.icon}</span>
                                {current.title}
                            </p>
                            <h3>{current.detail}</h3>
                            <p>{current.body}</p>
                        </motion.div>
                    </AnimatePresence>
                </div>
            </div>
        </section>
    );
}
