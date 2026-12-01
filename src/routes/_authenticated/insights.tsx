import { createFileRoute, redirect } from "@tanstack/react-router";

// Insight Explorer was merged into Home; keep the old path working.
export const Route = createFileRoute("/_authenticated/insights")({
  beforeLoad: () => { throw redirect({ to: "/", replace: true }); },
});
