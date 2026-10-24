import { useState, type ReactElement, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** Explicit help for labels and metrics; the icon also opens on touch. */
export function Hint({ text, children }: { text: string; children?: ReactElement }) {
  const [open, setOpen] = useState(false);
  return <TooltipProvider delayDuration={350}><Tooltip open={open} onOpenChange={setOpen}>
    <TooltipTrigger asChild>{children ?? <Button help="" type="button" variant="ghost" size="icon" className="size-6 shrink-0 text-muted-foreground" aria-label="More information" onClick={() => setOpen(v => !v)}><CircleHelp className="size-3.5" /></Button>}</TooltipTrigger>
    <TooltipContent>{text}</TooltipContent>
  </Tooltip></TooltipProvider>;
}

export function HelpLabel({ children, help }: { children: ReactNode; help: string }) {
  return <span className="inline-flex items-center gap-1">{children}<Hint text={help} /></span>;
}