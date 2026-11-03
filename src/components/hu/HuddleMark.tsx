/** HuddleUp mark: four people (the Q12 levels) huddled around a rising centre. */
export function HuddleMark({ className = "size-9" }: { className?: string }) {
  return <svg viewBox="0 0 40 40" className={className} aria-label="HuddleUp" role="img">
    <rect width="40" height="40" rx="12" fill="var(--sidebar-primary)" />
    {[[20, 9], [31, 20], [20, 31], [9, 20]].map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r={4.2} fill="var(--sidebar-primary-foreground)" opacity={0.55 + i * 0.15} />)}
    <path d="M14.5 23.5 L20 16 L25.5 23.5" fill="none" stroke="var(--sidebar-primary-foreground)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}
