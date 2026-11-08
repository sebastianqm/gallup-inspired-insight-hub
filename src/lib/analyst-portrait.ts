import storeOperations from "@/assets/analyst/store-operations.jpg";
import customerService from "@/assets/analyst/customer-service.jpg";
import merchandising from "@/assets/analyst/merchandising.jpg";
import supplyChain from "@/assets/analyst/supply-chain.jpg";
import finance from "@/assets/analyst/finance.jpg";
import digital from "@/assets/analyst/digital.jpg";
import technology from "@/assets/analyst/technology.jpg";
import defaultPortrait from "@/assets/analyst/default.jpg";

const portraits: Record<string, string> = {
  "Store Operations": storeOperations, "Customer Service": customerService,
  Merchandising: merchandising, "Supply Chain": supplyChain,
  Finance: finance, Digital: digital, Technology: technology,
};
export const analystNames: Record<string, string> = {
  "Store Operations": "Diego", "Customer Service": "Hannah", Merchandising: "Kenji",
  "Supply Chain": "Amara", Finance: "Noah", Digital: "Sofía", Technology: "Omar", Default: "Priya",
};

/** Visual identity of the Ask HuddleUp analyst; never influences routing, SQL or evidence. */
export function analystPortrait(department?: string | null, role?: string) {
  const area = department?.trim();
  if (role === "HR" || role === "Developer" || role === "Dev" || !area || !portraits[area]) {
    return { src: defaultPortrait, alt: "Priya, AI analyst", name: "Priya", department: "Default" };
  }
  const name = analystNames[area] ?? "Priya";
  return { src: portraits[area], alt: `${name}, AI analyst for ${area}`, name, department: area };
}

/** Which face a reply shows: the area coach when the Coach answered, otherwise the analyst. */
export function replyFace(agent: string | null | undefined): "coach" | "analyst" {
  return agent === "coach" || agent === "coach_greeting" ? "coach" : "analyst";
}
