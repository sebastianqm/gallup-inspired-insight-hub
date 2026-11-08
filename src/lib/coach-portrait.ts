import storeOperations from "@/assets/coach/store-operations.jpg";
import customerService from "@/assets/coach/customer-service.jpg";
import merchandising from "@/assets/coach/merchandising.jpg";
import supplyChain from "@/assets/coach/supply-chain.jpg";
import finance from "@/assets/coach/finance.jpg";
import digital from "@/assets/coach/digital.jpg";
import technology from "@/assets/coach/technology.jpg";
import defaultPortrait from "@/assets/coach/default.jpg";

const portraits: Record<string, string> = {
  "Store Operations": storeOperations, "Customer Service": customerService,
  Merchandising: merchandising, "Supply Chain": supplyChain,
  Finance: finance, Digital: digital, Technology: technology,
};

/** Visual identity only; never influences Coach behavior. */
export function coachPortrait(department?: string | null, role?: string) {
  const area = department?.trim();
  if (role === "HR" || role === "Developer" || role === "Dev" || !area || !portraits[area]) {
    return { src: defaultPortrait, alt: "AI coach", department: "Default" };
  }
  return { src: portraits[area], alt: `Coach for ${area}`, department: area };
}