"use client";
import { useState, useMemo, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "react-hot-toast";
import {
    Play, Plus, Search, Trash2, Clock, X, Pencil,
    List, Monitor, LayoutGrid, Image as ImageIcon, Send, Settings2, Layers,
} from "lucide-react";
import { ReadOnlyNotice } from "@/components/shared/ReadOnlyNotice";
import { useClientFeature } from "@/lib/permissions/use-client-feature";
import { apiDelete, apiRequest, ApiError } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";
import styles from "./playlists.module.css";

interface Playlist {
    id: string;
    name: string;
    status: "Active" | "Paused" | "Draft";
    screens: number;
    totalDuration: string;
    lastPlayed: string;
    color: string;
    assetCount: number;
    deviceIds: string[];
    deviceNames: string[];
}

interface DeviceOption {
    id: string;
    name: string;
    location: string;
    status: "online" | "offline" | "warning";
    currentPlaylistId?: string | null;
}

const statusClassName = (status: Playlist["status"]) => {
    if (status === "Active") return styles.statusActive;
    if (status === "Paused") return styles.statusPaused;
    return styles.statusDraft;
};

const deviceStatusColor = (status: DeviceOption["status"]) => {
    if (status === "online") return "var(--status-success)";
    if (status === "warning") return "var(--status-warning)";
    return "var(--status-danger)";
};

const SEQ_BLOCKS = 8;

export default function PlaylistsPage() {
    const router = useRouter();
    const { canEdit } = useClientFeature("PLAYLISTS");
    const { activeOrganizationId } = useAuth();
    const [playlists, setPlaylists] = useState<Playlist[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [view, setView] = useState<"grid" | "list">("grid");
    const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
    const [showCreator, setShowCreator] = useState(false);
    const [newName, setNewName] = useState("");
    const [deviceOptions, setDeviceOptions] = useState<DeviceOption[]>([]);
    const [selectedDeviceIds, setSelectedDeviceIds] = useState<string[]>([]);
    const [isSavingAssignments, setIsSavingAssignments] = useState(false);
    const [renamingPlaylistId, setRenamingPlaylistId] = useState<string | null>(null);
    const [renameValue, setRenameValue] = useState("");
    const [isRenaming, setIsRenaming] = useState(false);

    const filtered = useMemo(() => {
        if (!search) return playlists;
        return playlists.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));
    }, [playlists, search]);

    const stats = useMemo(() => ({
        active: playlists.filter((p) => p.status === "Active").length,
        assets: playlists.reduce((s, p) => s + p.assetCount, 0),
        screens: playlists.reduce((s, p) => s + p.screens, 0),
    }), [playlists]);

    useEffect(() => {
        if (!activeOrganizationId) return;
        void (async () => {
            setIsLoading(true);
            try {
                const response = await apiRequest<Playlist[]>("/api/client-data/playlists", {
                    headers: { "x-organization-id": activeOrganizationId },
                });
                setPlaylists(
                    response.map((playlist) => ({
                        ...playlist,
                        lastPlayed: playlist.lastPlayed ? new Date(playlist.lastPlayed).toLocaleString() : "Never",
                    })),
                );
            } catch (error) {
                const message = error instanceof ApiError ? error.message : "Failed to load playlists";
                toast.error(message);
            } finally {
                setIsLoading(false);
            }
        })();
    }, [activeOrganizationId]);

    const loadAssignmentOptions = useCallback(async () => {
        if (!activeOrganizationId) return;
        try {
            const options = await apiRequest<{ devices: DeviceOption[] }>(
                "/api/client-data/playlists/assignment-options",
                { headers: { "x-organization-id": activeOrganizationId } },
            );
            setDeviceOptions(options.devices);
        } catch (error) {
            const message = error instanceof ApiError ? error.message : "Failed to load assignment options";
            toast.error(message);
        }
    }, [activeOrganizationId]);

    useEffect(() => {
        void loadAssignmentOptions();
    }, [loadAssignmentOptions]);

    useEffect(() => {
        if (selectedPlaylist) void loadAssignmentOptions();
    }, [selectedPlaylist, loadAssignmentOptions]);

    const handleCreate = () => {
        if (!canEdit) return toast.error("You only have view access to playlists.");
        if (!newName.trim()) return toast.error("Provide a playlist name");
        if (!activeOrganizationId) return toast.error("Select an organization first");
        void (async () => {
            const created = await apiRequest<Playlist>("/api/client-data/playlists", {
                method: "POST",
                headers: { "x-organization-id": activeOrganizationId },
                body: JSON.stringify({ name: newName }),
            });
            setPlaylists((previous) => [{ ...created, lastPlayed: "Never" }, ...previous]);
            setShowCreator(false);
            setNewName("");
            toast.success("Playlist created!");
        })();
    };

    const applyPlaylistUpdate = (updated: Playlist) => {
        const next = {
            ...updated,
            lastPlayed: updated.lastPlayed ? new Date(updated.lastPlayed).toLocaleString() : "Never",
        };
        setPlaylists((previous) =>
            previous.map((playlist) => (playlist.id === next.id ? next : playlist)),
        );
        setSelectedPlaylist((current) => (current?.id === next.id ? next : current));
        return next;
    };

    const handleRename = async (playlist: Playlist) => {
        if (!canEdit) return toast.error("You only have view access to playlists.");
        if (!activeOrganizationId) return toast.error("Select an organization first");
        const name = renameValue.trim();
        if (!name) return toast.error("Playlist name is required");
        if (name === playlist.name) {
            setRenamingPlaylistId(null);
            return;
        }
        setIsRenaming(true);
        try {
            const updated = await apiRequest<Playlist>(`/api/client-data/playlists/${playlist.id}`, {
                method: "PATCH",
                headers: { "x-organization-id": activeOrganizationId },
                body: JSON.stringify({ name }),
            });
            applyPlaylistUpdate(updated);
            setRenamingPlaylistId(null);
            toast.success("Playlist renamed");
        } catch (error) {
            toast.error(error instanceof ApiError ? error.message : "Failed to rename playlist");
        } finally {
            setIsRenaming(false);
        }
    };

    const handleDelete = (id: string) => {
        if (!canEdit) return toast.error("You only have view access to playlists.");
        if (!activeOrganizationId) return toast.error("Select an organization first");
        void (async () => {
            const ok = await apiDelete(`/api/client-data/playlists/${id}`, {
                headers: { "x-organization-id": activeOrganizationId },
            });
            if (!ok) return toast.error("Failed to delete playlist");
            setPlaylists((prev) => prev.filter((playlist) => playlist.id !== id));
            if (selectedPlaylist?.id === id) setSelectedPlaylist(null);
            toast.success("Playlist deleted");
        })();
    };

    const toggleDeviceAssignment = (deviceId: string) => {
        setSelectedDeviceIds((previous) =>
            previous.includes(deviceId)
                ? previous.filter((id) => id !== deviceId)
                : [...previous, deviceId],
        );
    };

    const handleSaveAssignments = async () => {
        if (!canEdit || !selectedPlaylist || !activeOrganizationId) return;
        setIsSavingAssignments(true);
        try {
            const updated = await apiRequest<Playlist>(`/api/client-data/playlists/${selectedPlaylist.id}/assign`, {
                method: "PATCH",
                headers: { "x-organization-id": activeOrganizationId },
                body: JSON.stringify({ deviceIds: selectedDeviceIds }),
            });

            setPlaylists((previous) =>
                previous.map((playlist) =>
                    playlist.id === updated.id
                        ? {
                            ...updated,
                            lastPlayed: updated.lastPlayed ? new Date(updated.lastPlayed).toLocaleString() : "Never",
                        }
                        : playlist,
                ),
            );
            setSelectedPlaylist({
                ...updated,
                lastPlayed: updated.lastPlayed ? new Date(updated.lastPlayed).toLocaleString() : "Never",
            });
            setDeviceOptions((previous) =>
                previous.map((device) => ({
                    ...device,
                    currentPlaylistId: selectedDeviceIds.includes(device.id) ? updated.id : device.currentPlaylistId === updated.id ? null : device.currentPlaylistId,
                })),
            );
            toast.success("Device assignments updated");
        } catch (error) {
            const message = error instanceof ApiError
                ? error.message || "Failed to save assignments"
                : error instanceof Error
                    ? error.message
                    : "Failed to save assignments";
            toast.error(message);
        } finally {
            setIsSavingAssignments(false);
        }
    };

    const openPlaylist = (playlist: Playlist) => {
        setSelectedPlaylist(playlist);
        setSelectedDeviceIds(playlist.deviceIds);
    };

    const closePlaylist = () => {
        setSelectedPlaylist(null);
        setSelectedDeviceIds([]);
    };

    const renderRenameInput = (playlist: Playlist, className: string) => (
        <input
            value={renameValue}
            autoFocus
            disabled={isRenaming}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={(e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    void handleRename(playlist);
                }
                if (e.key === "Escape") setRenamingPlaylistId(null);
            }}
            onBlur={() => void handleRename(playlist)}
            className={className}
        />
    );

    const renderSequence = (assetCount: number) => (
        <div className={styles.sequencePreview} aria-hidden="true">
            {Array.from({ length: SEQ_BLOCKS }, (_, index) => (
                <span
                    key={index}
                    className={`${styles.seqBlock} ${index < Math.min(assetCount, SEQ_BLOCKS) ? styles.seqBlockFilled : ""}`}
                />
            ))}
        </div>
    );

    const renderCardActions = (playlist: Playlist) => (
        <div className={styles.iconRow}>
            <button
                className="btn-icon-soft"
                disabled={!canEdit}
                title="Rename"
                onClick={(e) => {
                    e.stopPropagation();
                    setRenamingPlaylistId(playlist.id);
                    setRenameValue(playlist.name);
                }}
                style={{ opacity: canEdit ? 1 : 0.45, cursor: canEdit ? "pointer" : "not-allowed" }}
            >
                <Pencil size={15} />
            </button>
            <button
                className="btn-icon-soft"
                disabled={!canEdit}
                onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(playlist.id);
                }}
                style={{ opacity: canEdit ? 1 : 0.45, cursor: canEdit ? "pointer" : "not-allowed" }}
            >
                <Trash2 size={15} />
            </button>
        </div>
    );

    return (
        <motion.div
            className={styles.shell}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
        >
            {!canEdit && (
                <ReadOnlyNotice message="Playlists are read-only for this account. You can inspect playlists, but editing and assignment controls are disabled." />
            )}

            <header className={styles.header}>
                <div className={styles.headerMain}>
                    <p className={styles.kicker}>
                        <span className={styles.kickerDot} />
                        Content sequencing
                    </p>
                    <h1 className={styles.title}>Playlists</h1>
                    <p className={styles.subtitle}>
                        Build asset loops, preview structure at a glance, and deploy to screens across your network.
                    </p>
                </div>
                <button
                    type="button"
                    className={`btn-primary ${styles.createBtn}`}
                    disabled={!canEdit}
                    onClick={() => canEdit && setShowCreator(true)}
                    style={{ opacity: canEdit ? 1 : 0.55, cursor: canEdit ? "pointer" : "not-allowed" }}
                >
                    <Plus size={18} /> New Playlist
                </button>
            </header>

            <div className={styles.statRow}>
                <div className={styles.statCard}>
                    <motion.div whileHover={{ scale: 1.02 }} className={`${styles.statIcon} ${styles.statIconSuccess}`}>
                        <Play size={18} />
                    </motion.div>
                    <div>
                        <p className={styles.statValue}>{stats.active}</p>
                        <p className={styles.statLabel}>Active playlists</p>
                    </div>
                </div>
                <div className={styles.statCard}>
                    <motion.div whileHover={{ scale: 1.02 }} className={`${styles.statIcon} ${styles.statIconPrimary}`}>
                        <ImageIcon size={18} />
                    </motion.div>
                    <div>
                        <p className={styles.statValue}>{stats.assets}</p>
                        <p className={styles.statLabel}>Total assets</p>
                    </div>
                </div>
                <div className={styles.statCard}>
                    <motion.div whileHover={{ scale: 1.02 }} className={`${styles.statIcon} ${styles.statIconSecondary}`}>
                        <Monitor size={18} />
                    </motion.div>
                    <div>
                        <p className={styles.statValue}>{stats.screens}</p>
                        <p className={styles.statLabel}>Screens assigned</p>
                    </div>
                </div>
            </div>

            <div className={styles.toolbar}>
                <div className={styles.viewToggle} role="group" aria-label="View mode">
                    <button
                        type="button"
                        className={view === "grid" ? styles.viewBtnActive : styles.viewBtn}
                        aria-pressed={view === "grid"}
                        onClick={() => setView("grid")}
                    >
                        <LayoutGrid size={18} />
                    </button>
                    <button
                        type="button"
                        className={view === "list" ? styles.viewBtnActive : styles.viewBtn}
                        aria-pressed={view === "list"}
                        onClick={() => setView("list")}
                    >
                        <List size={18} />
                    </button>
                </div>
                <div className={styles.searchWrap}>
                    <Search size={16} className={styles.searchIcon} />
                    <input
                        type="search"
                        className={styles.searchInput}
                        placeholder="Search playlists..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
            </div>

            <div className={view === "grid" ? styles.grid : styles.list}>
                <AnimatePresence mode="popLayout">
                    {isLoading ? (
                        <div className={styles.loading}>Loading playlists…</div>
                    ) : null}
                    {!isLoading && filtered.length === 0 ? (
                        <div className={styles.empty}>No playlists match your search.</div>
                    ) : null}
                    {filtered.map((p, idx) =>
                        view === "grid" ? (
                            <motion.article
                                key={p.id}
                                layout
                                initial={{ opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.98 }}
                                transition={{ delay: idx * 0.035 }}
                                className={`glass-card ${styles.card}`}
                                onClick={() => openPlaylist(p)}
                            >
                                <div className={styles.cardInner}>
                                    {renderSequence(p.assetCount)}
                                    <div className={styles.cardTop}>
                                        <div className={styles.cardIdentity}>
                                            <div className={styles.iconSlot}>
                                                <Layers size={17} />
                                            </div>
                                            <div className={styles.cardTitleWrap}>
                                                {renamingPlaylistId === p.id ? (
                                                    renderRenameInput(p, styles.renameInput)
                                                ) : (
                                                    <h3 className={styles.cardTitle}>{p.name}</h3>
                                                )}
                                                <span className={`${styles.statusPill} ${statusClassName(p.status)}`}>
                                                    <span className={styles.statusDot} />
                                                    {p.status}
                                                </span>
                                            </div>
                                        </div>
                                        {renderCardActions(p)}
                                    </div>
                                    <div className={styles.metrics}>
                                        <div className={styles.metricCell}>
                                            <p className={styles.metricValue}>{p.assetCount}</p>
                                            <p className={styles.metricLabel}>Assets</p>
                                        </div>
                                        <div className={styles.metricCell}>
                                            <p className={styles.metricValue}>{p.totalDuration}</p>
                                            <p className={styles.metricLabel}>Duration</p>
                                        </div>
                                        <div className={styles.metricCell}>
                                            <p className={styles.metricValue}>{p.screens}</p>
                                            <p className={styles.metricLabel}>Screens</p>
                                        </div>
                                    </div>
                                    <p className={styles.lastPlayed}>
                                        <Clock size={12} /> Last played: {p.lastPlayed}
                                    </p>
                                    <button
                                        type="button"
                                        className={`btn-outline ${styles.cardActions}`}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            router.push(`/app/playlists/${p.id}`);
                                        }}
                                    >
                                        <Settings2 size={14} /> Manage Assets
                                    </button>
                                </div>
                            </motion.article>
                        ) : (
                            <motion.div
                                key={p.id}
                                layout
                                initial={{ opacity: 0, x: -8 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0 }}
                                transition={{ delay: idx * 0.02 }}
                                className={styles.listRow}
                                onClick={() => openPlaylist(p)}
                            >
                                <div className={styles.listIdentity}>
                                    <div className={styles.iconSlot}>
                                        <Layers size={16} />
                                    </div>
                                    <div className={styles.cardTitleWrap}>
                                        {renamingPlaylistId === p.id ? (
                                            renderRenameInput(p, styles.renameInput)
                                        ) : (
                                            <h3 className={styles.cardTitle}>{p.name}</h3>
                                        )}
                                        <span className={`${styles.statusPill} ${statusClassName(p.status)}`}>
                                            <span className={styles.statusDot} />
                                            {p.status}
                                        </span>
                                    </div>
                                </div>
                                <span className={styles.listMeta}>{p.assetCount} assets</span>
                                <span className={styles.listMeta}>{p.totalDuration}</span>
                                <span className={styles.listMeta}>{p.screens} screens</span>
                                <div className={styles.listActions} onClick={(e) => e.stopPropagation()}>
                                    {renderCardActions(p)}
                                </div>
                            </motion.div>
                        ),
                    )}
                </AnimatePresence>
            </div>

            <AnimatePresence>
                {selectedPlaylist && (
                    <motion.div
                        key="assign"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className={styles.overlay}
                        onClick={closePlaylist}
                    >
                        <motion.div
                            initial={{ scale: 0.96, y: 16 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.96, y: 16 }}
                            className={`glass-panel ${styles.modal}`}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className={styles.modalHeader}>
                                <div className={styles.modalTitleRow}>
                                    <div className={styles.iconSlot}>
                                        <Layers size={16} />
                                    </div>
                                    {renamingPlaylistId === selectedPlaylist.id ? (
                                        renderRenameInput(selectedPlaylist, styles.modalRenameInput)
                                    ) : (
                                        <>
                                            <h2 className={styles.modalTitle}>{selectedPlaylist.name}</h2>
                                            {canEdit ? (
                                                <button
                                                    type="button"
                                                    className="btn-icon-soft"
                                                    title="Rename playlist"
                                                    onClick={() => {
                                                        setRenamingPlaylistId(selectedPlaylist.id);
                                                        setRenameValue(selectedPlaylist.name);
                                                    }}
                                                >
                                                    <Pencil size={16} />
                                                </button>
                                            ) : null}
                                        </>
                                    )}
                                </div>
                                <button type="button" className="btn-icon-soft" onClick={closePlaylist}>
                                    <X size={22} />
                                </button>
                            </div>
                            <div className={styles.modalBody}>
                                {renderSequence(selectedPlaylist.assetCount)}
                                <div className={styles.panelSection}>
                                    <p className={styles.panelHint}>
                                        {selectedPlaylist.assetCount} asset{selectedPlaylist.assetCount === 1 ? "" : "s"} ·{" "}
                                        {selectedPlaylist.totalDuration} total duration
                                    </p>
                                    <button
                                        type="button"
                                        className="btn-outline"
                                        style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
                                        onClick={() => router.push(`/app/playlists/${selectedPlaylist.id}`)}
                                    >
                                        <Settings2 size={14} /> Manage Assets
                                    </button>
                                </div>

                                <div className={styles.panelSection}>
                                    <h3 className={styles.sectionLabel}>Assign devices</h3>
                                    <div className={styles.deviceList}>
                                        {deviceOptions.length === 0 ? (
                                            <p className={styles.panelHint}>
                                                No paired devices yet. Pair one from the Devices page.
                                            </p>
                                        ) : (
                                            deviceOptions.map((device) => {
                                                const statusVar = deviceStatusColor(device.status);
                                                return (
                                                    <label
                                                        key={device.id}
                                                        className={`${styles.deviceOption} ${canEdit ? styles.deviceOptionEnabled : styles.deviceOptionDisabled}`}
                                                        title={
                                                            device.status === "offline"
                                                                ? "Device is offline — it will pick up this playlist on next sync"
                                                                : undefined
                                                        }
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedDeviceIds.includes(device.id)}
                                                            onChange={() => toggleDeviceAssignment(device.id)}
                                                            disabled={!canEdit}
                                                        />
                                                        <span
                                                            className={styles.deviceStatusDot}
                                                            style={{
                                                                background: `hsl(${statusVar})`,
                                                                boxShadow: `0 0 6px hsla(${statusVar}, 0.55)`,
                                                            }}
                                                        />
                                                        <span className={styles.deviceLabel}>
                                                            {device.name} · {device.location}
                                                        </span>
                                                    </label>
                                                );
                                            })
                                        )}
                                    </div>
                                </div>

                                <div className={styles.modalFooter}>
                                    <button type="button" className="btn-outline" onClick={closePlaylist}>
                                        Close
                                    </button>
                                    <button
                                        type="button"
                                        className="btn-primary"
                                        disabled={!canEdit || isSavingAssignments}
                                        onClick={() => { void handleSaveAssignments(); }}
                                        style={{
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 8,
                                            opacity: !canEdit || isSavingAssignments ? 0.6 : 1,
                                        }}
                                    >
                                        {isSavingAssignments ? "Saving…" : (
                                            <>
                                                <Send size={14} /> Save assignments
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {showCreator && (
                    <motion.div
                        key="creator"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className={styles.overlay}
                        onClick={() => setShowCreator(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.96, y: 16 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.96 }}
                            className={`glass-panel ${styles.modalNarrow}`}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className={styles.creatorHeader}>
                                <div>
                                    <p className={styles.kicker} style={{ marginBottom: 6 }}>
                                        New sequence
                                    </p>
                                    <h2 className={styles.modalTitle}>Create playlist</h2>
                                </div>
                                <button type="button" className="btn-icon-soft" onClick={() => setShowCreator(false)}>
                                    <X size={22} />
                                </button>
                            </div>
                            <div style={{ marginBottom: 22 }}>
                                <label className={styles.formLabel} htmlFor="playlist-name">
                                    Name
                                </label>
                                <input
                                    id="playlist-name"
                                    className={styles.formInput}
                                    placeholder="e.g. Evening lobby loop"
                                    value={newName}
                                    onChange={(e) => setNewName(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") handleCreate();
                                    }}
                                />
                            </div>
                            <div className={styles.creatorActions}>
                                <button type="button" className="btn-outline" onClick={() => setShowCreator(false)}>
                                    Cancel
                                </button>
                                <button type="button" className="btn-primary" onClick={handleCreate}>
                                    Create
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
}