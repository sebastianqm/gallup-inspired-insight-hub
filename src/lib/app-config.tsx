import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CONTENT_REGISTRY, EMPTY_CONFIG, THEME_TOKENS, configPayloadSchema, type ConfigPayload } from "./customization.rules";

export const PREVIEW_KEY = "huddleup:config-preview";
export const PREVIEW_EVENT = "hu:config-preview";
type Ctx = { config: ConfigPayload; version: number | null; previewing: boolean };
const C = createContext<Ctx>({ config: EMPTY_CONFIG, version: null, previewing: false });

export const publishedConfigQ = {
  queryKey: ["app-config"],
  queryFn: async () => {
    const { data } = await (supabase as any).from("app_config_published").select("version,payload").maybeSingle();
    const p = data ? configPayloadSchema.safeParse(data.payload) : null;
    return { version: (data?.version as number) ?? null, payload: p?.success ? p.data : EMPTY_CONFIG };
  },
  staleTime: 60_000,
  refetchInterval: 60_000,
} as const;

export function AppConfigProvider({ children }: { children: ReactNode }) {
  const { data } = useQuery(publishedConfigQ);
  const [preview, setPreview] = useState<ConfigPayload | null>(null);
  useEffect(() => {
    const read = () => {
      try { const raw = localStorage.getItem(PREVIEW_KEY); const p = raw ? configPayloadSchema.safeParse(JSON.parse(raw)) : null; setPreview(p?.success ? p.data : null); } catch { setPreview(null); }
    };
    read();
    window.addEventListener(PREVIEW_EVENT, read);
    window.addEventListener("storage", read);
    return () => { window.removeEventListener(PREVIEW_EVENT, read); window.removeEventListener("storage", read); };
  }, []);
  const config = preview ?? data?.payload ?? EMPTY_CONFIG;
  useEffect(() => {
    const root = document.documentElement;
    for (const t of THEME_TOKENS) for (const v of t.css) {
      const val = config.theme[t.key];
      if (val) root.style.setProperty(v, val); else root.style.removeProperty(v);
    }
  }, [config.theme]);
  return <C.Provider value={{ config, version: data?.version ?? null, previewing: !!preview }}>{children}</C.Provider>;
}

export const useAppConfig = () => useContext(C);
export function useCopy() {
  const { config } = useContext(C);
  return (key: string) => {
    const v = config.content[key];
    return v !== undefined && v !== "" ? v : CONTENT_REGISTRY.find(e => e.key === key)?.fallback ?? "";
  };
}
export function useBrandImage(slot: "logo" | "login") {
  const { config } = useContext(C);
  const m = config.media[slot];
  return m ? { src: `/api/public/branding/${m.assetId}`, alt: m.alt } : null;
}
export function setPreviewConfig(p: ConfigPayload | null) {
  if (p) localStorage.setItem(PREVIEW_KEY, JSON.stringify(p)); else localStorage.removeItem(PREVIEW_KEY);
  window.dispatchEvent(new Event(PREVIEW_EVENT));
}
