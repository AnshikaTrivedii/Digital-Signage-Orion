"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { CalendarClock, Radio, ShieldCheck } from "lucide-react";
import styles from "./login.module.css";

const chips = [
    { icon: Radio, title: "Live sync", detail: "Push to every screen", className: styles.chipA },
    { icon: CalendarClock, title: "Scheduling", detail: "Dayparts & windows", className: styles.chipB },
    { icon: ShieldCheck, title: "Proof of play", detail: "Verified playback", className: styles.chipC },
];

const tickerItems = [
    "Fleet health · live",
    "Playlist push · 12ms",
    "Proof of play · verified",
    "Daypart windows · synced",
    "Canvas publish · ready",
];

export function SignageHero() {
    const sceneRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const scene = sceneRef.current;
        if (!scene || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

        let frame = 0;
        const onMove = (event: PointerEvent) => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const rect = scene.getBoundingClientRect();
                const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
                const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
                scene.style.setProperty("--px", String(Math.max(-1, Math.min(1, x)).toFixed(3)));
                scene.style.setProperty("--py", String(Math.max(-1, Math.min(1, y)).toFixed(3)));
            });
        };

        window.addEventListener("pointermove", onMove, { passive: true });
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("pointermove", onMove);
        };
    }, []);

    return (
        <div className={styles.scene} ref={sceneRef} aria-hidden="true">
            <div className={styles.washA} />
            <div className={styles.washB} />
            <div className={styles.signalMesh} />
            <p className={styles.ghostBrand}>SPECTRA</p>

            <div className={styles.pulseRing} />
            <div className={styles.pulseRingDelayed} />

            <div className={styles.rig}>
                <div className={styles.ghostScreen} />

                <div className={styles.monitorEnter}>
                    <div className={styles.monitorFloat}>
                        <div className={styles.monitor}>
                            <div className={styles.monitorGlow} />
                            <div className={styles.bezel}>
                                <div className={styles.chrome}>
                                    <span className={styles.dot} />
                                    <span className={styles.dot} />
                                    <span className={styles.dot} />
                                    <span className={styles.address}>spectra · overview</span>
                                    <span className={styles.signalBars} aria-hidden="true">
                                        <i /><i /><i /><i />
                                    </span>
                                    <span className={styles.liveBadge}>
                                        <span className={styles.liveDot} />
                                        Live
                                    </span>
                                </div>
                                <div className={styles.screen}>
                                    <div className={styles.scroller}>
                                        <Image
                                            src="/dashboard-snapshot.png?v=6"
                                            alt=""
                                            width={1440}
                                            height={1826}
                                            className={styles.dashImage}
                                            priority
                                            unoptimized
                                        />
                                    </div>
                                    <span className={styles.scanline} />
                                    <span className={styles.glare} />
                                    <span className={styles.scrollTrack}>
                                        <span className={styles.scrollThumb} />
                                    </span>
                                </div>
                            </div>
                            <div className={styles.neck} />
                            <div className={styles.base} />

                            {chips.map(({ icon: Icon, title, detail, className }) => (
                                <div key={title} className={`${styles.chip} ${className}`}>
                                    <span className={styles.chipIcon}>
                                        <Icon size={14} strokeWidth={2.2} />
                                    </span>
                                    <span className={styles.chipText}>
                                        <span className={styles.chipTitle}>{title}</span>
                                        <span className={styles.chipDetail}>{detail}</span>
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <div className={styles.floor} />
            </div>

            <div className={styles.ticker}>
                <div className={styles.tickerTrack}>
                    {[...tickerItems, ...tickerItems].map((item, index) => (
                        <span key={`${item}-${index}`} className={styles.tickerItem}>
                            <span className={styles.tickerDot} />
                            {item}
                        </span>
                    ))}
                </div>
            </div>
        </div>
    );
}
