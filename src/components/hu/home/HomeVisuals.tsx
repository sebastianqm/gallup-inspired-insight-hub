import { Activity, Compass, LayoutGrid, ListChecks, Smile, TrendingUp, Triangle, Users } from 'lucide-react';
import { cn } from '@/lib/utils';

export const KPI_ICONS = [Activity, Smile, Users, TrendingUp];
export const TONES = ['bg-mint text-mint-foreground', 'bg-sun text-sun-foreground', 'bg-lavender text-lavender-foreground', 'bg-peach text-peach-foreground'];
const sections = [
  { title: 'Where your team stands', icon: Compass, tone: TONES[0] },
  { title: 'Where to work first', icon: Triangle, tone: TONES[3] },
  { title: 'How it is moving', icon: TrendingUp, tone: TONES[2] },
  { title: 'Item by item, last 12 surveys', icon: LayoutGrid, tone: TONES[1] },
  { title: 'What you are doing about it', icon: ListChecks, tone: TONES[0] },
];
export function SectionLabel({ n }: { n: number }) {
  const s = sections[n - 1]; if (!s) return null;
  return <div className="mb-4 flex items-center gap-3"><span className={cn('flex size-9 shrink-0 items-center justify-center rounded-[12px]', s.tone)}><s.icon className="size-4" /></span><h2 className="font-sans text-xs font-extrabold uppercase text-muted-foreground">{n} · {s.title}</h2></div>;
}
export function HomeBackdrop() {
  return <div className="home-backdrop absolute inset-0 -z-10 overflow-hidden pointer-events-none" aria-hidden><div className="home-dots" /><i className="home-glow home-glow-mint-top" /><i className="home-glow home-glow-lavender" /><i className="home-glow home-glow-peach" /><i className="home-glow home-glow-sun" /><i className="home-glow home-glow-mint-bottom" /></div>;
}