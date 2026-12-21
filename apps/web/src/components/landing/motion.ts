import type { Transition, Variants } from "framer-motion";

export const easeOutExpo: Transition["ease"] = [0.16, 1, 0.3, 1];

export const softSpring: Transition = {
    type: "spring",
    stiffness: 120,
    damping: 22,
    mass: 0.9,
};

export const fadeUp: Variants = {
    hidden: { opacity: 0, y: 28 },
    show: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.7, ease: easeOutExpo },
    },
};

export const fadeIn: Variants = {
    hidden: { opacity: 0 },
    show: {
        opacity: 1,
        transition: { duration: 0.6, ease: easeOutExpo },
    },
};

export const scaleIn: Variants = {
    hidden: { opacity: 0, scale: 0.96, y: 18 },
    show: {
        opacity: 1,
        scale: 1,
        y: 0,
        transition: { duration: 0.75, ease: easeOutExpo },
    },
};

export const stagger: Variants = {
    hidden: {},
    show: {
        transition: {
            staggerChildren: 0.08,
            delayChildren: 0.08,
        },
    },
};

export const staggerFast: Variants = {
    hidden: {},
    show: {
        transition: {
            staggerChildren: 0.05,
            delayChildren: 0.04,
        },
    },
};

export const viewportOnce = { once: true, amount: 0.22, margin: "0px 0px -8% 0px" } as const;
