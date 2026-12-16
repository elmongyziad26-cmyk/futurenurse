import React from 'react';
import { HashRouter, Link as RLink, NavLink as RNavLink, Route, Routes } from 'react-router-dom';

export { Route, Routes };
export const Link = RLink;
export const NavLink = RNavLink;
export function FileRouter({ children }: { children: React.ReactNode }) { return <HashRouter>{children}</HashRouter>; }
export function FileCard({ children, dir, lang }: { children: React.ReactNode; dir?: string; lang?: string }) {
    return <div className="file-card" dir={dir} lang={lang}>{children}</div>;
}

/* Saved in this browser (localStorage). Returns the same [value, set, status] shape the app expects. */
export function useLocalState<T>(key: string, initial: T): [T, (v: T) => void, { ready: boolean; message?: string }] {
    const [v, setV] = React.useState<T>(() => {
        try { const raw = window.localStorage.getItem(key); if (raw) return JSON.parse(raw) as T; } catch (_e) { /* memory only */ }
        return initial;
    });
    const set = React.useCallback((n: T) => {
        setV(n);
        try { window.localStorage.setItem(key, JSON.stringify(n)); } catch (_e) { /* memory only */ }
    }, [key]);
    return [v, set, { ready: true }];
}
export { useNavigate, useParams, useLocation } from 'react-router-dom';
export { Navigate } from 'react-router-dom';
