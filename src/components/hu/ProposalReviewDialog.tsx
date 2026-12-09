import { AlertTriangle, CheckCircle2, Clock, LoaderCircle, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import type { proposeBlock } from "@/lib/blocks.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProposalReview } from "./ProposalReview";
import { Pill } from "./kit";

type Review = Awaited<ReturnType<typeof proposeBlock>>;

export function ProposalReviewDialog({ open, onOpenChange, name, area, pending, review, error }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  area: string;
  pending: boolean;
  review: Review | undefined;
  error: Error | null;
}) {
  const approved = review?.decision === "auto_approved";
  const rejected = review?.decision === "auto_rejected";
  const Icon = pending ? LoaderCircle : error ? AlertTriangle : approved ? CheckCircle2 : rejected ? XCircle : Clock;
  const title = pending ? "AI is reviewing your action" : error ? "Review interrupted" : approved ? "Your action is approved" : rejected ? "Your action was not approved" : "Your action needs HR / Dev review";
  const summary = pending
    ? "Checking similar current and past actions, and previous HR / Dev decisions."
    : error ? "We could not confirm the final result. Check your saved proposal before submitting again."
    : approved ? "Your action is approved for a time-limited trial. It has not been added to your action plan. HR / Dev will review its results after the trial."
    : rejected ? "A similar action was rejected before. This proposal stays inactive."
    : review?.reviewError ? "The AI review could not finish. Your proposal is pending a decision by HR / Dev."
    : review?.capacityReached ? "Your proposal is waiting because the action library is full."
    : "Your proposal needs a human decision. It is not active yet.";

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-xl">
      <DialogHeader className="pr-6">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary"><Sparkles className="size-4" /> New action review</div>
        <DialogTitle className="text-2xl leading-tight">{title}</DialogTitle>
        <DialogDescription className="break-words">{name} · {area}</DialogDescription>
      </DialogHeader>
      <div role="status" aria-live="polite" aria-atomic="true" className="flex items-start gap-3 rounded-xl bg-muted p-4">
        <Icon className={`mt-0.5 size-6 shrink-0 ${pending ? "motion-safe:animate-spin text-primary" : rejected || error ? "text-destructive" : approved ? "text-success" : "text-warning"}`} />
        <div className="min-w-0 space-y-2">
          <Pill tone={pending ? "navy" : error || rejected ? "bad" : approved ? "ok" : "warn"}>{pending ? "Reviewing" : error ? "Result unconfirmed" : approved ? "Approved · trial" : rejected ? "Rejected · inactive" : "Pending · inactive"}</Pill>
          <p className="text-sm leading-relaxed">{summary}</p>
        </div>
      </div>
      <ol className="space-y-3 text-sm" aria-label="Action review stages">
        <li className="flex gap-3"><Sparkles className="mt-0.5 size-4 shrink-0 text-primary" /><div><p className="font-semibold">AI comparison · {pending ? "In progress" : error ? "Not confirmed" : review?.reviewError ? "Could not finish" : "Complete"}</p><p className="text-muted-foreground">Checking how this proposal compares with similar actions and earlier feedback.</p></div></li>
        <li className="flex gap-3"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" /><div><p className="font-semibold">Approval safeguards · {pending ? "Awaiting review" : error ? "Not confirmed" : "Checked"}</p><p className="text-muted-foreground">Checking the area, earlier decisions and available space. AI does not make the approval decision.</p></div></li>
        <li className="flex gap-3"><Clock className="mt-0.5 size-4 shrink-0 text-primary" /><div><p className="font-semibold">Final decision · {pending ? "Waiting" : error ? "Not confirmed" : approved ? "Automatically approved" : rejected ? "Automatically rejected" : "Pending HR / Dev"}</p><p className="text-muted-foreground">{pending ? "The result will appear here when the review finishes." : error ? "Your proposal may have been saved. Avoid submitting a duplicate." : "The review and decision are kept in the action history."}</p></div></li>
      </ol>
      {error && <p role="alert" className="break-words text-sm text-destructive">We could not finish the review. Your proposal may be saved, so check it before trying again.</p>}
      {!pending && review && <ProposalReview review={review} />}
      <DialogFooter>
        <Button variant={pending ? "outline" : "default"} help={pending ? "Close this window without cancelling the review. The result will reopen automatically." : "Return to the builder. You can reopen this review."} onClick={() => onOpenChange(false)}>{pending ? "Continue in builder" : "Back to builder"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}