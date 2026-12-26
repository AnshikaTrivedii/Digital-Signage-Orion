export type StorageQuota = {
    limitBytes: string | null;
    usedBytes: string;
    reservedBytes: string;
    remainingBytes: string | null;
};

export function formatStorageBytes(bytes: string | number): string {
    const value = BigInt(bytes);
    const units = ["B", "KB", "MB", "GB", "TB", "PB", "EB"];
    let unit = 0;
    let divisor = BigInt(1);
    while (unit < units.length - 1 && value >= divisor * BigInt(1000)) {
        divisor *= BigInt(1000);
        unit++;
    }
    if (unit === 0) return `${value} B`;
    const whole = value / divisor;
    const tenth = (value % divisor) * BigInt(10) / divisor;
    return `${whole}${whole < BigInt(100) ? `.${tenth}` : ""} ${units[unit]}`;
}
