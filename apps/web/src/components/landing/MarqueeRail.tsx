"use client";

import { useMemo } from "react";
import styles from "./landing.module.css";

type MarqueeItem = {
    label: string;
    hint?: string;
};

type MarqueeRailProps = {
    items: MarqueeItem[];
    direction?: "left" | "right";
    speedSeconds?: number;
    className?: string;
};

export function MarqueeRail({
    items,
    direction = "left",
    speedSeconds = 28,
    className,
}: MarqueeRailProps) {
    const loop = useMemo(() => [...items, ...items, ...items], [items]);

    return (
        <div
            className={`${styles.marquee} ${direction === "right" ? styles.marqueeRight : ""} ${className ?? ""}`}
            style={{ ["--marquee-duration" as string]: `${speedSeconds}s` }}
        >
            <div className={styles.marqueeTrack} aria-hidden="true">
                {loop.map((item, index) => (
                    <div key={`${item.label}-${index}`} className={styles.marqueeChip}>
                        <span className={styles.marqueeDot} />
                        <strong>{item.label}</strong>
                        {item.hint ? <em>{item.hint}</em> : null}
                    </div>
                ))}
            </div>
        </div>
    );
}
