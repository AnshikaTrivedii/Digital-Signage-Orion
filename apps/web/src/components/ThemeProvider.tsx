"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

type Theme = "dark" | "light";

type ThemeContextValue = {
    theme: Theme;
    setTheme: (theme: Theme) => void;
    toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = "orion-theme";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const [theme, setThemeState] = useState<Theme>("dark");

    useEffect(() => {
        const storedTheme = window.localStorage.getItem(STORAGE_KEY);
        if (storedTheme === "light") {
            setThemeState("light");
            return;
        }
        document.documentElement.dataset.theme = theme;
    }, []);

    useEffect(() => {
        document.documentElement.dataset.theme = theme;
    }, [theme]);

    const value = useMemo(
        () => ({
            theme,
            setTheme: (nextTheme: Theme) => {
                setThemeState(nextTheme);
                document.documentElement.dataset.theme = nextTheme;
                window.localStorage.setItem(STORAGE_KEY, nextTheme);
            },
            toggleTheme: () => {
                const nextTheme: Theme = theme === "dark" ? "light" : "dark";
                setThemeState(nextTheme);
                document.documentElement.dataset.theme = nextTheme;
                window.localStorage.setItem(STORAGE_KEY, nextTheme);
            },
        }),
        [theme],
    );

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error("useTheme must be used within ThemeProvider");
    }
    return context;
}
