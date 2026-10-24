import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { FinancialAdmin } from "@/components/hu/FinancialAdmin";
import { PageTitle } from "@/components/hu/kit";
import { getFinancialImpactAdmin } from "@/lib/financial.functions";
import { blocksQ } from "@/lib/queries";

const financialAdminQ = queryOptions({
  queryKey: ["financial-admin"],
  queryFn: () => getFinancialImpactAdmin(),
});

export const Route = createFileRoute("/_authenticated/financial")({
  head: () => ({
    meta: [
      { title: "Financial impact — HuddleUp" },
      { name: "description", content: "HR and developer financial impact estimates, time-based cost drivers, team inputs and Gallup coefficient history." },
      { property: "og:title", content: "Financial impact — HuddleUp" },
      { property: "og:description", content: "Review organization and team financial estimates with audited assumptions and privacy safeguards." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(financialAdminQ);
    await context.queryClient.ensureQueryData(blocksQ);
  },
  component: FinancialImpact,
});

function FinancialImpact() {
  useSuspenseQuery(financialAdminQ);
  const { data: blocks } = useSuspenseQuery(blocksQ);
  return (
    <div>
      <PageTitle title="Financial impact" sub="Estimated outcomes, implementation costs and audited Gallup coefficients." />
      <FinancialAdmin blocks={blocks.map(({ block_id, name }) => ({ block_id, name }))} />
    </div>
  );
}