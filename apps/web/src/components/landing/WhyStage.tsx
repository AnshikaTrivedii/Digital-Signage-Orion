"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
    ArrowRight,
    BadgeCheck,
    CalendarClock,
    Check,
    CloudUpload,
    Gauge,
    LayoutDashboard,
    MonitorSmartphone,
    Network,
    Rocket,
    X,
    type LucideIcon,
} from "lucide-react";
import { easeOutExpo, fadeUp, stagger, viewportOnce } from "./motion";
import styles from "./landing.module.css";

type WhyPoint = {
    id: string;
    title: string;
    short: string;
    body: string;
    icon: LucideIcon;
};

const points: WhyPoint[] = [
    {
        id: "control",
        title: "Centralized Control",
        short: "Central control",
        body: "Manage your LED displays from a single Orion Spectra workspace.",
        icon: LayoutDashboard,
    },
    {
        id: "remote",
        title: "Remote Content Updates",
        short: "Remote updates",
        body: "Publish new content without physically visiting the display location.",
        icon: CloudUpload,
    },
    {
        id: "scheduling",
        title: "Smarter Scheduling",
        short: "Smart scheduling",
        body: "Plan what plays, where it plays and when it plays with start and end windows.",
        icon: CalendarClock,
    },
    {
        id: "multi",
        title: "Multi-Display Management",
        short: "Multi-display",
        body: "Control multiple displays or locations from one interface.",
        icon: MonitorSmartphone,
    },
    {
        id: "campaigns",
        title: "Faster Campaign Deployment",
        short: "Fast campaigns",
        body: "Launch promotional or informational campaigns across selected screens quickly.",
        icon: Rocket,
    },
    {
        id: "effort",
        title: "Reduced Operational Effort",
        short: "Less site work",
        body: "Minimize repetitive manual content updates and on-site intervention.",
        icon: Gauge,
    },
    {
        id: "brand",
        title: "Consistent Brand Communication",
        short: "Brand consistency",
        body: "Maintain consistent messaging across your entire display network.",
        icon: BadgeCheck,
    },
    {
        id: "scale",
        title: "Scalable Architecture",
        short: "Scales with you",
        body: "Start with one display and expand to multiple screens and locations.",
        icon: Network,
    },
];

const manualWay = [
    "Visit each site to swap content",
    "Update screens one at a time",
    "No view of what is actually playing",
];

const spectraWay = [
    "Publish remotely from one workspace",
    "Push one campaign to every selected screen",
    "Live device status and Proof of Play",
];

const AUTO_MS = 3800;
const ORBIT_RADIUS = 38;
const CORE_EDGE = 13;
const NODE_EDGE = 6;

const nodes = points.map((point, index) => {
    const step = 360 / points.length;
    const radians = ((-90 + step / 2 + step * index) * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    return {
        ...point,
        x: 50 + ORBIT_RADIUS * cos,
        y: 50 + ORBIT_RADIUS * sin,
        x1: 50 + CORE_EDGE * cos,
        y1: 50 + CORE_EDGE * sin,
        x2: 50 + (ORBIT_RADIUS - NODE_EDGE) * cos,
        y2: 50 + (ORBIT_RADIUS - NODE_EDGE) * sin,
    };
});

const pad = (value: number) => String(value).padStart(2, "0");

export function WhyStage() {
    const reduceMotion = useReducedMotion();
    const sectionRef = useRef<HTMLElement>(null);
    const [linked, setLinked] = useState(false);
    const [revealedCount, setRevealedCount] = useState(0);
    const [active, setActive] = useState(0);
    const [paused, setPaused] = useState(false);
    const current = nodes[active];
    const CurrentIcon = current.icon;

    useEffect(() => {
        if (!linked || reduceMotion) return;
        const timers = points.map((_, index) =>
            window.setTimeout(() => setRevealedCount(index + 1), 450 + index * 140),
        );
        return () => timers.forEach((timer) => window.clearTimeout(timer));
    }, [linked, reduceMotion]);

    const linkedCount = linked && reduceMotion ? points.length : revealedCount;
    const allLinked = linkedCount === points.length;

    useEffect(() => {
        if (!allLinked || paused || reduceMotion) return;
        const timer = window.setInterval(() => {
            setActive((value) => (value + 1) % points.length);
        }, AUTO_MS);
        return () => window.clearInterval(timer);
    }, [allLinked, paused, reduceMotion, active]);

    const trackPointer = (event: MouseEvent<HTMLElement>) => {
        const section = sectionRef.current;
        if (!section) return;
        const rect = section.getBoundingClientRect();
        section.style.setProperty("--mx", `${event.clientX - rect.left}px`);
        section.style.setProperty("--my", `${event.clientY - rect.top}px`);
    };

    return (
        <section className={styles.whyStage} id="why" ref={sectionRef} onMouseMove={trackPointer}>
            <div className={styles.whyInner}>
                <motion.div
                    className={styles.whyHead}
                    variants={fadeUp}
                    initial="hidden"
                    whileInView="show"
                    viewport={viewportOnce}
                >
                    <p className={styles.eyebrowLight}>Why Orion Spectra?</p>
                    <h2>
                        From manual updates to <span className={styles.whyHeadAccent}>centralized control</span>
                    </h2>
                    <p>
                        When displays multiply and campaigns change often, manual updates become hard to scale.
                        Orion Spectra brings publishing, scheduling and monitoring into one environment.
                    </p>
                </motion.div>

                <div
                    className={styles.whyBoard}
                    onMouseEnter={() => setPaused(true)}
                    onMouseLeave={() => setPaused(false)}
                    onFocusCapture={() => setPaused(true)}
                    onBlurCapture={() => setPaused(false)}
                >
                    <motion.div
                        className={styles.whyHub}
                        initial={{ opacity: 0, scale: 0.94 }}
                        whileInView={{ opacity: 1, scale: 1 }}
                        viewport={viewportOnce}
                        transition={{ duration: 0.9, ease: easeOutExpo }}
                        onViewportEnter={() => setLinked(true)}
                    >
                        <span className={styles.whyRing} aria-hidden="true" />
                        <span className={styles.whyRingDashed} aria-hidden="true" />
                        <span className={styles.whyRingInner} aria-hidden="true" />

                        <svg className={styles.whyWires} viewBox="0 0 100 100" aria-hidden="true">
                            <defs>
                                <radialGradient id="why-packet">
                                    <stop offset="0%" stopColor="#ffffff" />
                                    <stop offset="45%" stopColor="#7dd3fc" />
                                    <stop offset="100%" stopColor="rgba(125,211,252,0)" />
                                </radialGradient>
                            </defs>
                            {nodes.map((node, index) => {
                                const isLinked = index < linkedCount;
                                const isActive = allLinked && index === active;
                                return (
                                    <g key={node.id}>
                                        <motion.line
                                            x1={node.x1}
                                            y1={node.y1}
                                            x2={node.x2}
                                            y2={node.y2}
                                            className={styles.whyWireTrack}
                                            initial={{ pathLength: 0 }}
                                            animate={{ pathLength: isLinked ? 1 : 0 }}
                                            transition={{ duration: 0.55, ease: easeOutExpo }}
                                        />
                                        <line
                                            x1={node.x1}
                                            y1={node.y1}
                                            x2={node.x2}
                                            y2={node.y2}
                                            className={`${styles.whyWireFlow} ${isLinked ? styles.whyWireFlowOn : ""} ${
                                                isActive ? styles.whyWireFlowActive : ""
                                            }`}
                                        />
                                    </g>
                                );
                            })}
                            {allLinked && !reduceMotion ? (
                                <motion.circle
                                    key={current.id}
                                    r={1.6}
                                    fill="url(#why-packet)"
                                    initial={{ cx: current.x1, cy: current.y1, opacity: 0 }}
                                    animate={{
                                        cx: [current.x1, current.x2],
                                        cy: [current.y1, current.y2],
                                        opacity: [0, 1, 1, 0],
                                    }}
                                    transition={{ duration: 1.3, ease: "easeInOut", repeat: Infinity, repeatDelay: 0.25 }}
                                />
                            ) : null}
                        </svg>

                        <div className={`${styles.whyCore} ${allLinked ? styles.whyCoreLive : ""}`}>
                            <span className={styles.whyCoreGlow} aria-hidden="true" />
                            <span className={styles.whyCoreLabel}>Control hub</span>
                            <strong>Orion Spectra</strong>
                            <span className={styles.whyCoreStatus}>
                                <i aria-hidden="true" />
                                {allLinked ? `${pad(linkedCount)} / ${pad(points.length)} in sync` : "Linking screens…"}
                            </span>
                        </div>

                        <div className={styles.whyNodes} role="tablist" aria-label="Why Orion Spectra">
                            {nodes.map((node, index) => {
                                const Icon = node.icon;
                                const isLinked = index < linkedCount;
                                const isActive = allLinked && index === active;
                                return (
                                    <button
                                        key={node.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        aria-controls="why-panel"
                                        aria-label={node.title}
                                        className={`${styles.whyNode} ${isLinked ? styles.whyNodeLinked : ""} ${
                                            isActive ? styles.whyNodeActive : ""
                                        }`}
                                        style={{ left: `${node.x}%`, top: `${node.y}%` }}
                                        onClick={() => setActive(index)}
                                        onMouseEnter={() => allLinked && setActive(index)}
                                    >
                                        <span className={styles.whyNodeDot}>
                                            <Icon size={20} />
                                            {isActive ? (
                                                <motion.span
                                                    className={styles.whyNodeHalo}
                                                    layoutId="why-node-halo"
                                                    transition={{ type: "spring", stiffness: 260, damping: 26 }}
                                                />
                                            ) : null}
                                        </span>
                                        <span className={styles.whyNodeLabel}>{node.short}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </motion.div>

                    <motion.div
                        className={styles.whyPanel}
                        id="why-panel"
                        role="tabpanel"
                        initial={{ opacity: 0, x: 24 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={viewportOnce}
                        transition={{ duration: 0.8, ease: easeOutExpo, delay: 0.15 }}
                    >
                        <div className={styles.whyPanelTop}>
                            <span className={styles.whyPanelSignal}>
                                <i aria-hidden="true" />
                                Signal {pad(active + 1)} / {pad(points.length)}
                            </span>
                            <span className={styles.whyPanelMode}>{allLinked ? "Broadcasting" : "Standby"}</span>
                        </div>

                        <AnimatePresence mode="wait">
                            <motion.div
                                key={current.id}
                                className={styles.whyPanelBody}
                                initial={{ opacity: 0, y: 16, filter: "blur(6px)" }}
                                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                                exit={{ opacity: 0, y: -10, filter: "blur(6px)" }}
                                transition={{ duration: 0.4, ease: easeOutExpo }}
                            >
                                <span className={styles.whyPanelIndex} aria-hidden="true">
                                    {pad(active + 1)}
                                </span>
                                <span className={styles.whyPanelIcon}>
                                    <CurrentIcon size={26} />
                                </span>
                                <h3>{current.title}</h3>
                                <p>{current.body}</p>
                            </motion.div>
                        </AnimatePresence>

                        <div className={styles.whyPanelMeter} aria-hidden="true">
                            {nodes.map((node, index) => (
                                <span key={node.id} className={index < active ? styles.whyMeterDone : ""}>
                                    {index === active ? (
                                        <motion.i
                                            key={`${node.id}-${paused}-${allLinked}`}
                                            initial={{ scaleX: 0 }}
                                            animate={{ scaleX: paused || !allLinked || reduceMotion ? 1 : [0, 1] }}
                                            transition={{
                                                duration: paused || !allLinked || reduceMotion ? 0.3 : AUTO_MS / 1000,
                                                ease: "linear",
                                            }}
                                        />
                                    ) : null}
                                </span>
                            ))}
                        </div>
                    </motion.div>
                </div>

                <motion.div
                    className={styles.whyShift}
                    variants={stagger}
                    initial="hidden"
                    whileInView="show"
                    viewport={viewportOnce}
                >
                    <motion.div className={`${styles.whyShiftCol} ${styles.whyShiftManual}`} variants={fadeUp}>
                        <p className={styles.whyShiftLabel}>The manual way</p>
                        <ul>
                            {manualWay.map((item) => (
                                <li key={item}>
                                    <X size={15} />
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>
                    </motion.div>

                    <motion.span className={styles.whyShiftArrow} variants={fadeUp} aria-hidden="true">
                        <ArrowRight size={18} />
                    </motion.span>

                    <motion.div className={`${styles.whyShiftCol} ${styles.whyShiftSpectra}`} variants={fadeUp}>
                        <p className={styles.whyShiftLabel}>With Orion Spectra</p>
                        <ul>
                            {spectraWay.map((item) => (
                                <li key={item}>
                                    <Check size={15} />
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>
                    </motion.div>
                </motion.div>
            </div>
        </section>
    );
}
