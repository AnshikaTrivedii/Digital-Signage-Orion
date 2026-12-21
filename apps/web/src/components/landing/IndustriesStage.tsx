"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
    Building2,
    ChevronLeft,
    ChevronRight,
    GraduationCap,
    Hospital,
    Layers,
    Plane,
    ShoppingBag,
    Store,
    UtensilsCrossed,
} from "lucide-react";
import { easeOutExpo, fadeUp, softSpring, viewportOnce } from "./motion";
import styles from "./landing.module.css";

type Industry = {
    id: string;
    title: string;
    body: string;
    cue: string;
    icon: ReactNode;
    video: string;
    poster: string;
};

const industries: Industry[] = [
    {
        id: "retail",
        title: "Retail",
        body: "Promotions, offers, product launches and brand communication across store screens.",
        cue: "Flagship floors & windows",
        icon: <Store size={16} />,
        video: "/landing/industries/retail.mp4",
        poster: "/landing/industries/retail.jpg",
    },
    {
        id: "corporate",
        title: "Corporate",
        body: "Internal communication, announcements, company information and lobby dashboards.",
        cue: "Lobbies & headquarters",
        icon: <Building2 size={16} />,
        video: "/landing/industries/corporate.mp4",
        poster: "/landing/industries/corporate.jpg",
    },
    {
        id: "malls",
        title: "Malls & Commercial",
        body: "Advertising, wayfinding, events and promotions across a multi-screen estate.",
        cue: "Atriums & destinations",
        icon: <ShoppingBag size={16} />,
        video: "/landing/industries/malls.mp4",
        poster: "/landing/industries/malls.jpg",
    },
    {
        id: "hospitality",
        title: "Hospitality",
        body: "Menus, offers, events and guest communication from one workspace.",
        cue: "Hotels & dining",
        icon: <UtensilsCrossed size={16} />,
        video: "/landing/industries/hospitality.mp4",
        poster: "/landing/industries/hospitality.jpg",
    },
    {
        id: "transport",
        title: "Transportation",
        body: "Announcements, wayfinding, advertising and information across transit environments.",
        cue: "Hubs & corridors",
        icon: <Plane size={16} />,
        video: "/landing/industries/transport.mp4",
        poster: "/landing/industries/transport.jpg",
    },
    {
        id: "education",
        title: "Education",
        body: "Announcements, schedules, events and campus communication.",
        cue: "Campuses & halls",
        icon: <GraduationCap size={16} />,
        video: "/landing/industries/education.mp4",
        poster: "/landing/industries/education.jpg",
    },
    {
        id: "healthcare",
        title: "Healthcare",
        body: "Patient information, announcements, wayfinding and health communication.",
        cue: "Clinics & hospitals",
        icon: <Hospital size={16} />,
        video: "/landing/industries/healthcare.mp4",
        poster: "/landing/industries/healthcare.jpg",
    },
    {
        id: "events",
        title: "Events & OOH",
        body: "Live communication, sponsors, schedules, branding and digital OOH campaigns.",
        cue: "Cities & live venues",
        icon: <Layers size={16} />,
        video: "/landing/industries/events-ooh.mp4",
        poster: "/landing/industries/events-ooh.jpg",
    },
];

const AUTO_MS = 7000;
const pad = (value: number) => String(value).padStart(2, "0");

export function IndustriesStage() {
    const reduceMotion = useReducedMotion();
    const [active, setActive] = useState(0);
    const [paused, setPaused] = useState(false);
    const [inView, setInView] = useState(false);
    const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);
    const sectionRef = useRef<HTMLElement>(null);
    const current = industries[active];
    const count = industries.length;

    const select = useCallback((index: number) => {
        setActive(((index % count) + count) % count);
    }, [count]);

    const prev = useCallback(() => select(active - 1), [active, select]);
    const next = useCallback(() => select(active + 1), [active, select]);

    useEffect(() => {
        const node = sectionRef.current;
        if (!node) return;
        const observer = new IntersectionObserver(
            ([entry]) => setInView(entry.isIntersecting),
            { threshold: 0.25 },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        videoRefs.current.forEach((video, index) => {
            if (!video) return;
            if (index === active && inView && !reduceMotion) {
                void video.play().catch(() => undefined);
            } else {
                video.pause();
                if (index !== active) video.currentTime = 0;
            }
        });
    }, [active, inView, reduceMotion]);

    useEffect(() => {
        if (!inView || paused || reduceMotion || count < 2) return;
        const timer = window.setInterval(() => {
            setActive((value) => (value + 1) % count);
        }, AUTO_MS);
        return () => window.clearInterval(timer);
    }, [active, count, inView, paused, reduceMotion]);

    return (
        <section className={styles.industriesStage} id="solutions" ref={sectionRef}>
            <motion.div
                className={styles.industriesIntro}
                variants={fadeUp}
                initial="hidden"
                whileInView="show"
                viewport={viewportOnce}
            >
                <p className={styles.eyebrow}>Industries</p>
                <h2>One CMS. Endless environments.</h2>
                <p>
                    Step through real LED environments — stores, lobbies, atriums, terminals and city screens —
                    each with its own content language, under one control plane.
                </p>
            </motion.div>

            <div
                className={styles.industriesTheater}
                aria-roledescription="carousel"
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
                onFocusCapture={() => setPaused(true)}
                onBlurCapture={() => setPaused(false)}
            >
                {industries.map((item, index) => (
                    <video
                        key={item.id}
                        ref={(node) => {
                            videoRefs.current[index] = node;
                        }}
                        className={`${styles.industriesVideo} ${index === active ? styles.industriesVideoActive : ""}`}
                        src={item.video}
                        poster={item.poster}
                        muted
                        playsInline
                        loop
                        preload={index === active || index === (active + 1) % count ? "auto" : "metadata"}
                        aria-hidden={index !== active}
                    />
                ))}

                <div className={styles.industriesScrim} aria-hidden="true" />
                <span className={styles.industriesGhost} aria-hidden="true">
                    {pad(active + 1)}
                </span>

                <div className={styles.industriesTop}>
                    <span className={styles.industriesLive}>
                        <i aria-hidden="true" />
                        {paused || reduceMotion ? "Paused" : "Live"}
                    </span>
                    <div className={styles.industriesRailControls}>
                        <button type="button" className={styles.industriesNavBtn} onClick={prev} aria-label="Previous industry">
                            <ChevronLeft size={18} />
                        </button>
                        <button type="button" className={styles.industriesNavBtn} onClick={next} aria-label="Next industry">
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </div>

                <div className={styles.industriesIndex} role="tablist" aria-label="Industry environments">
                    {industries.map((item, index) => {
                        const selected = index === active;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                className={`${styles.industriesIndexItem} ${selected ? styles.industriesIndexItemActive : ""}`}
                                onClick={() => select(index)}
                                onMouseEnter={() => select(index)}
                            >
                                {selected ? (
                                    <motion.span
                                        className={styles.industriesIndexGlow}
                                        layoutId="industry-index-glow"
                                        transition={softSpring}
                                        aria-hidden="true"
                                    />
                                ) : null}
                                <span className={styles.industriesIndexNum}>{pad(index + 1)}</span>
                                <span className={styles.industriesIndexCopy}>
                                    <strong>{item.title}</strong>
                                    {selected ? <em>{item.cue}</em> : null}
                                </span>
                                {selected ? (
                                    <span className={styles.industriesIndexMeter} aria-hidden="true">
                                        <motion.i
                                            key={`${item.id}-${paused}-${inView}`}
                                            initial={{ scaleX: 0 }}
                                            animate={{ scaleX: paused || reduceMotion || !inView ? 1 : [0, 1] }}
                                            transition={{
                                                duration: paused || reduceMotion || !inView ? 0.25 : AUTO_MS / 1000,
                                                ease: "linear",
                                            }}
                                        />
                                    </span>
                                ) : null}
                            </button>
                        );
                    })}
                </div>

                <AnimatePresence mode="wait">
                    <motion.div
                        key={current.id}
                        className={styles.industriesCopy}
                        initial={{ opacity: 0, y: 28, filter: "blur(8px)" }}
                        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                        exit={{ opacity: 0, y: -16, filter: "blur(8px)" }}
                        transition={{ duration: 0.5, ease: easeOutExpo }}
                    >
                        <p className={styles.industriesKicker}>
                            <span>{current.icon}</span>
                            {current.cue}
                            <em>
                                {pad(active + 1)} / {pad(count)}
                            </em>
                        </p>
                        <h3>{current.title}</h3>
                        <p>{current.body}</p>
                    </motion.div>
                </AnimatePresence>

                <div className={styles.industriesPeek}>
                    {industries.map((item, index) => {
                        const selected = index === active;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                className={`${styles.industriesPeekItem} ${selected ? styles.industriesPeekItemActive : ""}`}
                                onClick={() => select(index)}
                                aria-label={item.title}
                            >
                                <Image src={item.poster} alt="" width={96} height={56} />
                            </button>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
