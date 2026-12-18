"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { easeOutExpo } from "./motion";
import styles from "./landing.module.css";

export type ShowcaseSlide = {
    id: string;
    kicker: string;
    title: string;
    body: string;
    points: string[];
    imageSrc: string;
    imageAlt: string;
};

type ShowcaseCarouselProps = {
    slides: ShowcaseSlide[];
    autoPlayMs?: number;
};

export function ShowcaseCarousel({ slides, autoPlayMs = 5200 }: ShowcaseCarouselProps) {
    const [active, setActive] = useState(0);
    const [paused, setPaused] = useState(false);
    const [direction, setDirection] = useState(1);
    const count = slides.length;
    const slide = slides[active];

    const go = useCallback(
        (nextIndex: number, dir: number) => {
            setDirection(dir);
            setActive(((nextIndex % count) + count) % count);
        },
        [count],
    );

    useEffect(() => {
        if (paused || count < 2) return;
        const timer = window.setInterval(() => go(active + 1, 1), autoPlayMs);
        return () => window.clearInterval(timer);
    }, [active, autoPlayMs, count, go, paused]);

    return (
        <div
            className={styles.showcase}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
        >
            <div className={styles.showcaseRail}>
                {slides.map((item, index) => {
                    const selected = index === active;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            className={`${styles.showcaseThumb} ${selected ? styles.showcaseThumbActive : ""}`}
                            onClick={() => go(index, index > active ? 1 : -1)}
                            aria-pressed={selected}
                        >
                            <span className={styles.showcaseThumbIndex}>{String(index + 1).padStart(2, "0")}</span>
                            <span>{item.kicker}</span>
                            {selected ? (
                                <motion.span
                                    className={styles.showcaseThumbProgress}
                                    layoutId="showcase-progress"
                                    initial={{ scaleX: 0 }}
                                    animate={{ scaleX: paused ? 0 : 1 }}
                                    transition={{ duration: autoPlayMs / 1000, ease: "linear" }}
                                />
                            ) : null}
                        </button>
                    );
                })}
            </div>

            <div className={styles.showcaseStage}>
                <AnimatePresence mode="wait" custom={direction}>
                    <motion.article
                        key={slide.id}
                        className={styles.showcasePanel}
                        custom={direction}
                        initial={{ opacity: 0, x: direction * 48, filter: "blur(8px)" }}
                        animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                        exit={{ opacity: 0, x: direction * -36, filter: "blur(6px)" }}
                        transition={{ duration: 0.55, ease: easeOutExpo }}
                    >
                        <div className={styles.showcaseCopy}>
                            <p className={styles.showcaseKicker}>{slide.kicker}</p>
                            <h3>{slide.title}</h3>
                            <p>{slide.body}</p>
                            <ul>
                                {slide.points.map((point) => (
                                    <li key={point}>
                                        <ArrowRight size={14} />
                                        <span>{point}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className={styles.showcaseVisual}>
                            <div className={styles.showcaseOrb} aria-hidden="true" />
                            <motion.div
                                className={styles.showcaseShot}
                                initial={{ rotate: direction > 0 ? 3 : -3, scale: 0.96, y: 12 }}
                                animate={{ rotate: 0, scale: 1, y: 0 }}
                                transition={{ duration: 0.65, ease: easeOutExpo }}
                            >
                                <div className={styles.showcaseShotChrome} aria-hidden="true">
                                    <span />
                                    <span />
                                    <span />
                                </div>
                                <div className={styles.showcaseShotMedia}>
                                    <Image
                                        src={slide.imageSrc}
                                        alt={slide.imageAlt}
                                        width={1200}
                                        height={780}
                                        className={styles.showcaseShotImage}
                                        sizes="(max-width: 900px) 100vw, 520px"
                                        priority={active === 0}
                                    />
                                </div>
                            </motion.div>
                        </div>
                    </motion.article>
                </AnimatePresence>

                <div className={styles.showcaseNav}>
                    <button type="button" onClick={() => go(active - 1, -1)} aria-label="Previous showcase">
                        <ChevronLeft size={18} />
                    </button>
                    <button type="button" onClick={() => go(active + 1, 1)} aria-label="Next showcase">
                        <ChevronRight size={18} />
                    </button>
                </div>
            </div>
        </div>
    );
}
