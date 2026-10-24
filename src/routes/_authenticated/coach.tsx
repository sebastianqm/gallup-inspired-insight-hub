import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/lib/app-state";
import { blocksQ } from "@/lib/queries";
import { availableBlock } from "@/lib/maturity.rules";
import { ChatPanel } from "@/components/hu/ChatPanel";
import { Label, PageTitle, Panel } from "@/components/hu/kit";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/coach")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Conversation Coach — HuddleUp" },
      { name: "description", content: "An AI coach that helps you prepare and run one approved action block." },
      { property: "og:title", content: "Conversation Coach — HuddleUp" },
      { property: "og:description", content: "Prepare and run one approved block with an AI coach." },
    ],
  }),
  component: Coach,
});

function Coach() {
  const { blockId, setBlockId } = useApp();
  const { data: blocks } = useQuery(blocksQ);
  const active = blocks?.filter((b) => availableBlock(b,Date.now())) ?? [];
  const b = blocks?.find((x) => x.block_id === blockId);

  return (
    <div>
      <PageTitle
        title="Conversation Coach"
        sub="The coach stays inside the selected block. For other questions, switch blocks or use the assistant."
        right={
          <Select value={blockId ?? ""} onValueChange={setBlockId}>
            <SelectTrigger className="w-72"><SelectValue placeholder="Choose a block" /></SelectTrigger>
            <SelectContent>{active.map((x) => <SelectItem key={x.block_id} value={x.block_id}>{x.block_id} · {x.name}</SelectItem>)}</SelectContent>
          </Select>
        }
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel tint className="lg:col-span-1">
          <Label>Coaching for</Label>
          {b ? (
            <>
              <div className="mt-2 text-xl font-bold text-primary">{b.name}</div>
              <div className="font-mono text-xs text-muted-foreground">{b.block_id} · {b.actor} · {b.duration_minutes} min</div>
              <p className="mt-3 text-sm">{b.objective}</p>
              <p className="mt-2 text-sm text-muted-foreground">{b.instructions}</p>
              <Link to="/blocks/$blockId" params={{ blockId: b.block_id }} className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">See block detail</Link>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Choose a block to start.</p>
          )}
        </Panel>
        <Panel className="flex h-[620px] flex-col lg:col-span-2">
          {b ? <ChatPanel key={b.block_id} coachMode className="flex-1" /> : <p className="text-sm text-muted-foreground">Choose a block to start coaching.</p>}
        </Panel>
      </div>
    </div>
  );
}
