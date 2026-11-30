"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { User, Users, Palette, Moon, Sun } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { useTheme } from "@/components/ThemeProvider";
import { AccessManagementPanel } from "@/components/settings/AccessManagementPanel";

type SettingsTab = "profile" | "users" | "appearance";

export function WorkspaceSettingsPage() {
    const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
    const { user } = useAuth();
    const { theme, setTheme } = useTheme();

    const initials = (user?.fullName ?? "OU")
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");

    const activeOrgName =
        user?.memberships.find((membership) => membership.organization.id === user.activeOrganization?.id)
            ?.organization.name
        ?? user?.activeOrganization?.slug
        ?? null;

    const profileTitle = user?.activeOrganization
        ? `${user.activeOrganization.role.replaceAll("_", " ")}${activeOrgName ? ` • ${activeOrgName}` : ""}`
        : user?.platformRole?.replaceAll("_", " ") ?? "Workspace User";

    const roleBadge = user?.platformRole
        ? user.platformRole.replaceAll("_", " ")
        : user?.activeOrganization?.role.replaceAll("_", " ") ?? "USER";

    const renderContent = () => {
        switch (activeTab) {
            case "profile":
                return (
                    <div style={{ maxWidth: 640 }}>
                        <div style={{ marginBottom: 32 }}>
                            <h2 style={{ fontSize: "1.5rem", fontWeight: 700, marginBottom: 4 }}>Profile</h2>
                            <p style={{ color: "hsl(var(--text-muted))", fontSize: "0.85rem" }}>
                                Account details from your signed-in session.
                            </p>
                        </div>

                        <div style={{ display: "flex", gap: 32, marginBottom: 40, alignItems: "center" }}>
                            <div
                                style={{
                                    width: 100,
                                    height: 100,
                                    borderRadius: 24,
                                    background: "linear-gradient(135deg, hsl(var(--accent-primary)), hsl(var(--accent-secondary)))",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontSize: "2rem",
                                    fontWeight: 900,
                                    color: "hsl(var(--surface-contrast))",
                                    boxShadow: "0 8px 32px hsla(var(--accent-primary), 0.3)",
                                }}
                            >
                                {initials || "?"}
                            </div>
                            <div>
                                <h3 style={{ fontSize: "1.2rem", fontWeight: 600 }}>{user?.fullName ?? "Workspace User"}</h3>
                                <p style={{ color: "hsl(var(--text-muted))", fontSize: "0.9rem" }}>{profileTitle}</p>
                                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                                    <span
                                        style={{
                                            fontSize: "0.7rem",
                                            fontWeight: 700,
                                            background: "hsla(var(--accent-primary), 0.1)",
                                            color: "hsl(var(--accent-primary))",
                                            padding: "4px 10px",
                                            borderRadius: 20,
                                        }}
                                    >
                                        {roleBadge}
                                    </span>
                                    <span
                                        style={{
                                            fontSize: "0.7rem",
                                            fontWeight: 700,
                                            background: "hsla(var(--status-success), 0.1)",
                                            color: "hsl(var(--status-success))",
                                            padding: "4px 10px",
                                            borderRadius: 20,
                                        }}
                                    >
                                        {user?.memberships.length
                                            ? `${user.memberships.length} WORKSPACE${user.memberships.length > 1 ? "S" : ""}`
                                            : "PLATFORM ACCESS"}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
                            <div>
                                <label
                                    style={{
                                        display: "block",
                                        fontSize: "0.75rem",
                                        color: "hsl(var(--text-muted))",
                                        fontWeight: 700,
                                        textTransform: "uppercase",
                                        marginBottom: 8,
                                    }}
                                >
                                    Name
                                </label>
                                <div
                                    style={{
                                        width: "100%",
                                        padding: 12,
                                        borderRadius: 10,
                                        background: "hsla(var(--bg-base), 0.5)",
                                        border: "1px solid hsla(var(--border-subtle), 0.5)",
                                        color: "hsl(var(--text-primary))",
                                    }}
                                >
                                    {user?.fullName ?? "—"}
                                </div>
                            </div>
                            <div>
                                <label
                                    style={{
                                        display: "block",
                                        fontSize: "0.75rem",
                                        color: "hsl(var(--text-muted))",
                                        fontWeight: 700,
                                        textTransform: "uppercase",
                                        marginBottom: 8,
                                    }}
                                >
                                    Email
                                </label>
                                <div
                                    style={{
                                        width: "100%",
                                        padding: 12,
                                        borderRadius: 10,
                                        background: "hsla(var(--bg-base), 0.5)",
                                        border: "1px solid hsla(var(--border-subtle), 0.5)",
                                        color: "hsl(var(--text-primary))",
                                    }}
                                >
                                    {user?.email ?? "—"}
                                </div>
                            </div>
                            {activeOrgName ? (
                                <div style={{ gridColumn: "span 2" }}>
                                    <label
                                        style={{
                                            display: "block",
                                            fontSize: "0.75rem",
                                            color: "hsl(var(--text-muted))",
                                            fontWeight: 700,
                                            textTransform: "uppercase",
                                            marginBottom: 8,
                                        }}
                                    >
                                        Active organization
                                    </label>
                                    <div
                                        style={{
                                            width: "100%",
                                            padding: 12,
                                            borderRadius: 10,
                                            background: "hsla(var(--bg-base), 0.5)",
                                            border: "1px solid hsla(var(--border-subtle), 0.5)",
                                            color: "hsl(var(--text-primary))",
                                        }}
                                    >
                                        {activeOrgName}
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    </div>
                );

            case "users":
                return <AccessManagementPanel />;

            case "appearance":
                return (
                    <div style={{ maxWidth: 640 }}>
                        <h2 style={{ fontSize: "1.5rem", fontWeight: 700, marginBottom: 8 }}>Appearance</h2>
                        <p style={{ color: "hsl(var(--text-muted))", fontSize: "0.85rem", marginBottom: 32 }}>
                            Theme preference is saved in this browser.
                        </p>

                        <label
                            style={{
                                display: "block",
                                fontSize: "0.75rem",
                                color: "hsl(var(--text-muted))",
                                fontWeight: 700,
                                textTransform: "uppercase",
                                marginBottom: 16,
                            }}
                        >
                            Theme
                        </label>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16 }}>
                            {(
                                [
                                    { id: "dark" as const, label: "Dark", icon: Moon, desc: "Default dashboard theme" },
                                    { id: "light" as const, label: "Light", icon: Sun, desc: "High contrast theme" },
                                ] as const
                            ).map((option) => {
                                const isActive = theme === option.id;
                                return (
                                    <button
                                        key={option.id}
                                        type="button"
                                        onClick={() => setTheme(option.id)}
                                        className="glass-panel"
                                        style={{
                                            padding: 20,
                                            textAlign: "center",
                                            border: isActive
                                                ? "2px solid hsl(var(--accent-primary))"
                                                : "1px solid hsla(var(--border-subtle), 0.1)",
                                            background: isActive
                                                ? "hsla(var(--accent-primary), 0.1)"
                                                : "hsla(var(--bg-surface-elevated), 0.3)",
                                            cursor: "pointer",
                                            transition: "all 0.2s",
                                        }}
                                    >
                                        <option.icon
                                            size={24}
                                            style={{
                                                color: isActive ? "var(--accent-primary)" : "hsl(var(--text-muted))",
                                                marginBottom: 12,
                                            }}
                                        />
                                        <p
                                            style={{
                                                fontWeight: 700,
                                                fontSize: "0.9rem",
                                                color: isActive ? "hsl(var(--text-primary))" : "hsl(var(--text-secondary))",
                                            }}
                                        >
                                            {option.label}
                                        </p>
                                        <p style={{ fontSize: "0.7rem", color: "hsl(var(--text-muted))", marginTop: 4 }}>
                                            {option.desc}
                                        </p>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                );
        }
    };

    const tabs: Array<{ id: SettingsTab; label: string; icon: typeof User; color: string }> = [
        { id: "profile", label: "User Profile", icon: User, color: "var(--accent-primary)" },
        { id: "users", label: "Team Management", icon: Users, color: "var(--accent-secondary)" },
        { id: "appearance", label: "Appearance", icon: Palette, color: "var(--status-success)" },
    ];

    return (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <div className="flex-between" style={{ marginBottom: 32 }}>
                <div>
                    <h1 style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.02em" }}>Settings</h1>
                    <p style={{ color: "hsl(var(--text-secondary))" }}>
                        Manage your account, team access, and workspace appearance.
                    </p>
                </div>
            </div>

            <div className="grid-main" style={{ gridTemplateColumns: "300px 1fr", alignItems: "start", gap: 32 }}>
                <div className="glass-panel" style={{ padding: 12, position: "sticky", top: 120 }}>
                    <nav style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        {tabs.map((tab) => {
                            const isActive = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setActiveTab(tab.id)}
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 12,
                                        padding: "12px 16px",
                                        borderRadius: 12,
                                        border: "none",
                                        cursor: "pointer",
                                        background: isActive ? `hsla(${tab.color}, 0.1)` : "transparent",
                                        color: isActive ? `hsl(${tab.color})` : "hsl(var(--text-secondary))",
                                        transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
                                        textAlign: "left",
                                    }}
                                >
                                    <tab.icon size={18} />
                                    <span style={{ fontWeight: isActive ? 700 : 500, fontSize: "0.9rem" }}>{tab.label}</span>
                                    {isActive ? (
                                        <motion.div
                                            layoutId="setting-pill"
                                            style={{
                                                marginLeft: "auto",
                                                width: 6,
                                                height: 6,
                                                borderRadius: "50%",
                                                background: `hsl(${tab.color})`,
                                            }}
                                        />
                                    ) : null}
                                </button>
                            );
                        })}
                    </nav>
                </div>

                <div style={{ minHeight: "60vh" }}>
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={activeTab}
                            initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
                            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                            exit={{ opacity: 0, y: -10, filter: "blur(4px)" }}
                            transition={{ duration: 0.2 }}
                            className="glass-panel"
                            style={{ padding: 40 }}
                        >
                            {renderContent()}
                        </motion.div>
                    </AnimatePresence>
                </div>
            </div>
        </motion.div>
    );
}
