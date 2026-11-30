import styles from "./dashboard.module.css";

type DashWallProps = {
    online: number;
    total: number;
    needsAttention: boolean;
};

export function DashWall({ online, total, needsAttention }: DashWallProps) {
    const live = online > 0;

    return (
        <div className={`${styles.wall} ${needsAttention ? styles.wallWarn : ""}`} aria-hidden="true">
            <div className={styles.wallGlow} />
            <div className={styles.wallStage}>
                <div className={`${styles.wallScreen} ${styles.wallLarge} ${live ? styles.wallOn : ""}`}>
                    <div className={styles.wallBezel}>
                        <div className={styles.wallFace}>
                            <span className={`${styles.wallBadge} ${live ? styles.wallBadgeLive : styles.wallBadgeIdle}`}>
                                {live ? "Live" : "Idle"}
                            </span>
                            <span className={styles.wallBar} />
                            <span className={styles.wallBarDim} />
                            <div className={styles.wallMedia} />
                        </div>
                    </div>
                </div>
                <div className={`${styles.wallScreen} ${styles.wallWide}`}>
                    <div className={styles.wallBezel}>
                        <div className={`${styles.wallFace} ${styles.wallBanner}`}>
                            <span className={styles.wallChip} />
                            <span className={styles.wallChip} />
                            <span className={styles.wallChip} />
                        </div>
                    </div>
                </div>
                <div className={`${styles.wallScreen} ${styles.wallMid}`}>
                    <div className={styles.wallBezel}>
                        <div className={`${styles.wallFace} ${styles.wallTicks}`}>
                            <span /><span /><span /><span /><span />
                        </div>
                    </div>
                </div>
                <div className={`${styles.wallScreen} ${styles.wallTall}`}>
                    <div className={styles.wallBezel}>
                        <div className={`${styles.wallFace} ${styles.wallMap}`} />
                    </div>
                </div>
                <div className={`${styles.wallScreen} ${styles.wallBottom}`}>
                    <div className={styles.wallBezel}>
                        <div className={`${styles.wallFace} ${styles.wallPlaylist}`}>
                            <span /><span />
                            <div />
                        </div>
                    </div>
                </div>
                <div className={`${styles.wallScreen} ${styles.wallSmall}`}>
                    <div className={styles.wallBezel}>
                        <div className={styles.wallFace}>
                            <strong>{total}</strong>
                            <em>{total === 1 ? "screen" : "screens"}</em>
                        </div>
                    </div>
                </div>
            </div>
            <div className={styles.wallFloor} />
        </div>
    );
}
