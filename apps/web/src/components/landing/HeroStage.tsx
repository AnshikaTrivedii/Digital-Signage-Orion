"use client";

import Image from "next/image";
import { useRef, type MouseEvent, type ReactNode } from "react";
import {
    motion,
    useMotionTemplate,
    useMotionValue,
    useSpring,
    useTransform,
    type MotionValue,
} from "framer-motion";
import { ArrowRight, Radio, ShieldCheck, Wifi } from "lucide-react";
import { easeOutExpo, fadeUp, scaleIn, stagger } from "./motion";
import styles from "./landing.module.css";

const pipeline = ["Create", "Manage", "Schedule", "Publish", "Monitor"];

const satellites = [
    { src: "/landing/showcase-create.png", alt: "Asset library", className: styles.satA, depth: 18 },
    { src: "/landing/showcase-schedule.png", alt: "Scheduling", className: styles.satB, depth: -16 },
    { src: "/landing/showcase-monitor.png", alt: "Device monitoring", className: styles.satC, depth: 12 },
];

type HeroStageProps = {
    onBookDemo: () => void;
};

export function HeroStage({ onBookDemo }: HeroStageProps) {
    const visualRef = useRef<HTMLDivElement>(null);
    const pointerX = useMotionValue(0);
    const pointerY = useMotionValue(0);
    const rotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [9, -9]), { stiffness: 110, damping: 18 });
    const rotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-11, 11]), { stiffness: 110, damping: 18 });
    const glareX = useSpring(useTransform(pointerX, [-0.5, 0.5], [16, 84]), { stiffness: 90, damping: 20 });
    const glareY = useSpring(useTransform(pointerY, [-0.5, 0.5], [18, 80]), { stiffness: 90, damping: 20 });
    const glareBackground = useMotionTemplate`radial-gradient(460px circle at ${glareX}% ${glareY}%, rgba(255,255,255,0.28), transparent 55%)`;
    const beamX = useSpring(useTransform(pointerX, [-0.5, 0.5], [28, 72]), { stiffness: 70, damping: 22 });
    const beamBackground = useMotionTemplate`radial-gradient(680px circle at ${beamX}% 18%, rgba(37,99,235,0.22), transparent 58%)`;
    const satShiftX = useSpring(useTransform(pointerX, [-0.5, 0.5], [14, -14]), { stiffness: 80, damping: 20 });
    const satShiftY = useSpring(useTransform(pointerY, [-0.5, 0.5], [10, -10]), { stiffness: 80, damping: 20 });

    const onVisualMove = (event: MouseEvent<HTMLDivElement>) => {
        const bounds = visualRef.current?.getBoundingClientRect();
        if (!bounds) return;
        pointerX.set((event.clientX - bounds.left) / bounds.width - 0.5);
        pointerY.set((event.clientY - bounds.top) / bounds.height - 0.5);
    };

    const onVisualLeave = () => {
        pointerX.set(0);
        pointerY.set(0);
    };

    return (
        <section className={styles.hero} id="home-hero">
            <div className={styles.heroAtmosphere} aria-hidden="true">
                <motion.div className={styles.heroBeam} style={{ background: beamBackground }} />
                <div className={styles.heroGrid} />
                <div className={styles.heroRing} />
                <div className={styles.heroRingSlow} />
            </div>

            <motion.div className={styles.heroCopy} variants={stagger} initial="hidden" animate="show">
                <motion.h1 className={styles.heroTitle} variants={fadeUp}>
                    <span className={styles.heroTitleLine}>Your LED Displays.</span>
                    <span className={styles.heroTitleAccent}>
                        <span className={styles.heroTitleAccentText}>One Powerful Control Center.</span>
                        <span className={styles.heroTitleUnderline} aria-hidden="true" />
                    </span>
                </motion.h1>

                <motion.div className={styles.pipeline} variants={fadeUp} aria-label="Product flow">
                    {pipeline.map((item, index) => (
                        <span key={item} className={styles.pipelineItem} style={{ ["--i" as string]: index }}>
                            {item}
                            {index < pipeline.length - 1 ? <span className={styles.pipelineSep} aria-hidden="true" /> : null}
                        </span>
                    ))}
                </motion.div>

                <motion.p className={styles.heroLead} variants={fadeUp}>
                    A centralized LED CMS for businesses that need smarter, faster and more effective digital
                    communication across one screen or an entire network.
                </motion.p>

                <motion.div className={styles.heroCtas} variants={fadeUp}>
                    <motion.button
                        type="button"
                        className={`${styles.btnPrimary} ${styles.heroPrimary}`}
                        onClick={onBookDemo}
                        whileHover={{ y: -3, scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                    >
                        <span>Book a Demo</span>
                        <ArrowRight size={16} />
                        <span className={styles.btnShine} aria-hidden="true" />
                    </motion.button>
                    <motion.a
                        href="#why"
                        className={styles.btnSecondary}
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.98 }}
                    >
                        Explore Features
                    </motion.a>
                </motion.div>

                <motion.div className={styles.heroSignals} variants={fadeUp}>
                    <SignalPill icon={<Wifi size={14} />} label="Remote publish" value="Live sync" />
                    <SignalPill icon={<ShieldCheck size={14} />} label="Fleet health" value="Device status" />
                    <SignalPill icon={<Radio size={14} />} label="Proof of play" value="Audit ready" />
                </motion.div>
            </motion.div>

            <motion.div
                ref={visualRef}
                className={styles.heroVisual}
                variants={scaleIn}
                initial="hidden"
                animate="show"
                onMouseMove={onVisualMove}
                onMouseLeave={onVisualLeave}
                style={{ perspective: 1400 }}
            >
                <div className={styles.heroOrbit} aria-hidden="true" />

                <div className={styles.constellation} aria-hidden="true">
                    <span className={`${styles.signalTrail} ${styles.trailA}`} />
                    <span className={`${styles.signalTrail} ${styles.trailB}`} />
                    <span className={`${styles.signalTrail} ${styles.trailC}`} />
                    <span className={`${styles.constellationNode} ${styles.nodeA}`} />
                    <span className={`${styles.constellationNode} ${styles.nodeB}`} />
                    <span className={`${styles.constellationNode} ${styles.nodeC}`} />
                </div>

                {satellites.map((sat, index) => (
                    <SatelliteFrame
                        key={sat.src}
                        src={sat.src}
                        alt={sat.alt}
                        className={sat.className}
                        depth={sat.depth}
                        index={index}
                        shiftX={satShiftX}
                        shiftY={satShiftY}
                    />
                ))}

                <motion.div
                    className={styles.monitorStage}
                    style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
                >
                    <div className={styles.monitorGlow} aria-hidden="true" />
                    <div className={styles.monitor}>
                        <div className={styles.monitorChrome}>
                            <span />
                            <span />
                            <span />
                            <em>Spectra Command Center</em>
                        </div>
                        <Image
                            src="/dashboard-snapshot.png"
                            alt="Orion Spectra dashboard overview"
                            width={1440}
                            height={1826}
                            className={styles.monitorImage}
                            priority
                        />
                        <motion.div className={styles.monitorGlare} style={{ background: glareBackground }} aria-hidden="true" />
                        <div className={styles.monitorScan} aria-hidden="true" />
                    </div>
                </motion.div>

                <motion.div
                    className={`${styles.floatCard} ${styles.floatCardA}`}
                    initial={{ opacity: 0, x: -24, y: 12 }}
                    animate={{ opacity: 1, x: 0, y: 0 }}
                    transition={{ delay: 0.7, duration: 0.75, ease: easeOutExpo }}
                >
                    <span className={styles.floatPulse} aria-hidden="true" />
                    <Wifi size={16} />
                    <div>
                        <strong>Remote publish</strong>
                        <span>Push to selected screens</span>
                    </div>
                </motion.div>

                <motion.div
                    className={`${styles.floatCard} ${styles.floatCardB}`}
                    initial={{ opacity: 0, x: 24, y: 16 }}
                    animate={{ opacity: 1, x: 0, y: 0 }}
                    transition={{ delay: 0.85, duration: 0.75, ease: easeOutExpo }}
                >
                    <ShieldCheck size={16} />
                    <div>
                        <strong>Live monitoring</strong>
                        <span>Online / offline status</span>
                    </div>
                </motion.div>

                <motion.div
                    className={`${styles.floatCard} ${styles.floatCardC}`}
                    initial={{ opacity: 0, y: 22 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 1, duration: 0.75, ease: easeOutExpo }}
                >
                    <Radio size={16} />
                    <div>
                        <strong>Network command</strong>
                        <span>One desk · every screen</span>
                    </div>
                </motion.div>
            </motion.div>
        </section>
    );
}

function SatelliteFrame({
    src,
    alt,
    className,
    depth,
    index,
    shiftX,
    shiftY,
}: {
    src: string;
    alt: string;
    className: string;
    depth: number;
    index: number;
    shiftX: MotionValue<number>;
    shiftY: MotionValue<number>;
}) {
    const x = useTransform(shiftX, (value) => (value * depth) / 14);
    const y = useTransform(shiftY, (value) => (value * Math.abs(depth)) / 14);

    return (
        <motion.div
            className={`${styles.satelliteShell} ${className}`}
            initial={{ opacity: 0, y: 28, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.35 + index * 0.12, duration: 0.75, ease: easeOutExpo }}
            style={{ x, y }}
        >
            <div className={styles.satellite}>
                <Image src={src} alt={alt} width={1200} height={780} className={styles.satelliteImage} />
            </div>
        </motion.div>
    );
}

function SignalPill({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
    return (
        <div className={styles.signalPill}>
            <span className={styles.signalIcon}>{icon}</span>
            <span>
                <strong>{label}</strong>
                <em>{value}</em>
            </span>
        </div>
    );
}
