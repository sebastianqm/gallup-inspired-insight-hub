// Pure rules for App Customization: registry, validators and contrast. No I/O.
import { z } from "zod";
import { navigationSchema, navigationIssues, navigationPublishIssues, ROLE_LABELS, type NavigationConfig } from "./navigation.rules";

export type CopyEntry = { key: string; page: string; label: string; fallback: string; max: number };
export const CONTENT_REGISTRY: CopyEntry[] = [
  { key: "app.name", page: "Global", label: "Application title", fallback: "HuddleUp", max: 40 },
  { key: "app.subtitle", page: "Global", label: "Application subtitle", fallback: "AI Action Block Engine", max: 60 },
  { key: "app.sidebar_note", page: "Global", label: "Sidebar note", fallback: "The AI never invents an action. Every block comes from the approved library.", max: 160 },
  { key: "app.footer", page: "Global", label: "Footer text", fallback: "Synthetic demo data. Not Gallup data.", max: 120 },
  { key: "nav.home", page: "Navigation", label: "Home", fallback: "Home", max: 30 },
  { key: "nav.insights", page: "Navigation", label: "Insight Explorer", fallback: "Insight Explorer", max: 30 },
  { key: "nav.builder", page: "Navigation", label: "Action Plan Builder", fallback: "Action Plan Builder", max: 30 },
  { key: "nav.coach", page: "Navigation", label: "Conversation Coach", fallback: "Conversation Coach", max: 30 },
  { key: "nav.followup", page: "Navigation", label: "Follow-up", fallback: "Follow-up", max: 30 },
  { key: "nav.myplan", page: "Navigation", label: "My team plan", fallback: "My team plan", max: 30 },
  { key: "auth.title", page: "Sign in", label: "Sign-in headline", fallback: "Manager Workspace", max: 60 },
  { key: "auth.welcome", page: "Sign in", label: "Sign-in welcome text", fallback: "Turn engagement data into better conversations, actions, and follow-up — built from approved action blocks.", max: 200 },
  { key: "insights.title", page: "Insight Explorer", label: "Page title", fallback: "Insight Explorer", max: 60 },
  { key: "insights.sub", page: "Insight Explorer", label: "Page description", fallback: "Your whole team's engagement in one view. Team members only; groups under 5 people stay hidden.", max: 200 },
  { key: "builder.title", page: "Action Plan Builder", label: "Page title", fallback: "Action Plan Builder", max: 60 },
  { key: "coach.title", page: "Conversation Coach", label: "Page title", fallback: "Conversation Coach", max: 60 },
  { key: "coach.sub", page: "Conversation Coach", label: "Page description", fallback: "Choose one of your active plans, then the step you want help with.", max: 200 },
  { key: "followup.title", page: "Follow-up", label: "Page title", fallback: "Follow-up and Learning", max: 60 },
  { key: "myplan.title", page: "My team plan", label: "Page title", fallback: "My team plan", max: 60 },
];
export const CONTENT_KEYS = new Set(CONTENT_REGISTRY.map(e => e.key));

export type ThemeToken = { key: string; label: string; css: string[]; fallback: string };
// Score-band colors (peach/sun/mint meaning) are intentionally not editable.
export const THEME_TOKENS: ThemeToken[] = [
  { key: "primary", label: "Primary", css: ["--primary"], fallback: "#1f5a43" },
  { key: "primary_fg", label: "Text on primary", css: ["--primary-foreground"], fallback: "#f7faf3" },
  { key: "secondary", label: "Secondary", css: ["--secondary"], fallback: "#e6f4ea" },
  { key: "accent", label: "Accent", css: ["--accent"], fallback: "#eeebf8" },
  { key: "background", label: "Background", css: ["--background"], fallback: "#fbfaf4" },
  { key: "card", label: "Surface / cards", css: ["--card", "--popover"], fallback: "#ffffff" },
  { key: "foreground", label: "Text", css: ["--foreground", "--card-foreground", "--popover-foreground"], fallback: "#1d3a2d" },
  { key: "sidebar", label: "Sidebar", css: ["--sidebar"], fallback: "#183f30" },
  { key: "sidebar_fg", label: "Sidebar text", css: ["--sidebar-foreground"], fallback: "#f2f6ef" },
  { key: "chart1", label: "Chart 1", css: ["--chart-1"], fallback: "#2f7a5a" },
  { key: "chart2", label: "Chart 2", css: ["--chart-2"], fallback: "#8b7fd1" },
  { key: "chart3", label: "Chart 3", css: ["--chart-3"], fallback: "#e5a36b" },
  { key: "chart4", label: "Chart 4", css: ["--chart-4"], fallback: "#d8c25a" },
  { key: "chart5", label: "Chart 5", css: ["--chart-5"], fallback: "#5f8fb8" },
];
export const THEME_KEYS = new Set(THEME_TOKENS.map(t => t.key));
export const CONTRAST_PAIRS: [string, string, string][] = [
  ["foreground", "background", "Text on background"],
  ["foreground", "card", "Text on cards"],
  ["primary_fg", "primary", "Text on primary buttons"],
  ["sidebar_fg", "sidebar", "Sidebar text"],
];
export const MIN_CONTRAST = 4.5;

export const HEX = /^#[0-9a-fA-F]{6}$/;
export function luminance(hex: string) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
export function contrastRatio(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
export function themeValue(theme: Record<string, string>, key: string) {
  return theme[key] ?? THEME_TOKENS.find(t => t.key === key)!.fallback;
}
export function contrastIssues(theme: Record<string, string>) {
  return CONTRAST_PAIRS.map(([fg, bg, label]) => ({ label, ratio: contrastRatio(themeValue(theme, fg), themeValue(theme, bg)) })).filter(p => p.ratio < MIN_CONTRAST);
}

/** Plain text only: strips nothing silently — rejects markup so stored copy is always safe to render. */
export const plainText = (max: number) => z.string().max(max).refine(s => !/[<>]/.test(s) && !/javascript:/i.test(s), "Use plain text only (no < > or scripts).");

export const MEDIA_SLOTS = ["logo", "login"] as const;
export type MediaSlot = typeof MEDIA_SLOTS[number];
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
/** Detects the real type from magic bytes; never trusts the declared type. */
export function sniffImage(bytes: Uint8Array): (typeof IMAGE_TYPES)[number] | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}
export function validateImage(bytes: Uint8Array, declared: string) {
  if (bytes.length === 0) return "The file is empty.";
  if (bytes.length > MAX_IMAGE_BYTES) return "Images must be 2 MB or smaller.";
  const real = sniffImage(bytes);
  if (!real) return "Only PNG, JPG or WEBP images are accepted.";
  if (declared && declared !== real) return "The file type does not match its contents.";
  return null;
}

export const mediaRefSchema = z.object({ assetId: z.string().uuid(), alt: plainText(150) });
export const configPayloadSchema = z.object({
  content: z.record(z.string()).default({}),
  theme: z.record(z.string()).default({}),
  media: z.record(mediaRefSchema).default({}),
  navigation: navigationSchema.default({}),
}).superRefine((p, ctx) => {
  for (const [k, v] of Object.entries(p.content)) {
    const e = CONTENT_REGISTRY.find(x => x.key === k);
    if (!e) { ctx.addIssue({ code: "custom", message: `Unknown content key ${k}` }); continue; }
    const r = plainText(e.max).safeParse(v);
    if (!r.success) ctx.addIssue({ code: "custom", message: `${e.label}: ${r.error.issues[0]?.message}` });
  }
  for (const [k, v] of Object.entries(p.theme)) {
    if (!THEME_KEYS.has(k)) ctx.addIssue({ code: "custom", message: `Unknown color ${k}` });
    else if (!HEX.test(v)) ctx.addIssue({ code: "custom", message: `${k} must be a HEX color like #1f5a43` });
  }
  for (const k of Object.keys(p.media)) if (!(MEDIA_SLOTS as readonly string[]).includes(k)) ctx.addIssue({ code: "custom", message: `Unknown image slot ${k}` });
  for (const i of navigationIssues(p.navigation)) ctx.addIssue({ code: "custom", message: i });
});
export type ConfigPayload = z.infer<typeof configPayloadSchema>;
export const EMPTY_CONFIG: ConfigPayload = { content: {}, theme: {}, media: {}, navigation: {} };

/** Returns the issues that block publishing (schema + contrast + navigation). */
export function publishIssues(p: unknown): string[] {
  const r = configPayloadSchema.safeParse(p);
  if (!r.success) return r.error.issues.map(i => i.message);
  return [
    ...contrastIssues(r.data.theme).map(i => `${i.label} contrast is ${i.ratio.toFixed(2)}:1; at least ${MIN_CONTRAST}:1 is required.`),
    ...navigationPublishIssues(r.data.navigation),
  ];
}

/** Human summary of what changes between two configs. */
export function diffConfig(before: ConfigPayload, after: ConfigPayload) {
  const out: string[] = [];
  for (const section of ["content", "theme", "media"] as const) {
    const keys = new Set([...Object.keys(before[section]), ...Object.keys(after[section])]);
    for (const k of keys) if (JSON.stringify(before[section][k]) !== JSON.stringify(after[section][k])) out.push(`${section === "content" ? "Text" : section === "theme" ? "Color" : "Image"}: ${k}`);
  }
  const navKeys = new Set([...Object.keys(before.navigation), ...Object.keys(after.navigation)]) as Set<keyof NavigationConfig>;
  for (const k of navKeys) if (JSON.stringify(before.navigation[k]) !== JSON.stringify(after.navigation[k])) out.push(`Navigation: ${ROLE_LABELS[k]}`);
  return out;
}
