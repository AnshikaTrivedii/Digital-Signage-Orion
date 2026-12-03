import Image from "next/image";

const FULL_LOGO = { src: "/spectra-logo.png", width: 916, height: 503 };
const FULL_LOGO_TRANSPARENT = { src: "/spectra-logo-transparent.png", width: 916, height: 503 };
const FULL_LOGO_DARK = { src: "/spectra-logo-dark.png", width: 1077, height: 572 };
const MARK_LOGO = { src: "/spectra-mark.png", width: 273, height: 471 };

type OrionLogoProps = {
    height?: number;
    className?: string;
    priority?: boolean;
    /** Ribbon mark only, for the collapsed sidebar. */
    mark?: boolean;
    /** Full logo with the white background removed, for placing directly on tinted surfaces. */
    transparent?: boolean;
    /** Light-on-dark wordmark for the dark theme. */
    dark?: boolean;
};

export function OrionLogo({
    height = 56,
    className,
    priority = false,
    mark = false,
    transparent = false,
    dark = false,
}: OrionLogoProps) {
    const logo = mark
        ? MARK_LOGO
        : dark
          ? FULL_LOGO_DARK
          : transparent
            ? FULL_LOGO_TRANSPARENT
            : FULL_LOGO;
    const width = Math.round(height * (logo.width / logo.height));

    return (
        <Image
            src={logo.src}
            alt="Spectra"
            width={width}
            height={height}
            priority={priority}
            className={className}
            style={{
                width,
                height,
                maxWidth: "100%",
                objectFit: "contain",
                display: "block",
            }}
        />
    );
}
