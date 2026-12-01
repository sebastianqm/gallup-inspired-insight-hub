import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { DEFAULT_RANGE, type BenchKey, type CompareKey, type RangeKey } from "@/lib/timeframe.rules";

type Filters = {
  range: RangeKey; compare: CompareKey; bench: BenchKey; selectedItem: string | null; focus: string | null;
  setRange: (r: RangeKey) => void; setCompare: (c: CompareKey) => void; setBench: (b: BenchKey) => void;
  setSelectedItem: (id: string | null) => void; setFocus: (id: string | null) => void;
};
const Ctx = createContext<Filters | null>(null);

/** One Home-level state so every section reads the same time frame, comparison, benchmark and focus. */
export function HomeFiltersProvider({ children }: { children: ReactNode }) {
  const [range, setRange] = useState<RangeKey>(DEFAULT_RANGE);
  const [compare, setCompare] = useState<CompareKey>("previous");
  const [bench, setBench] = useState<BenchKey>("company");
  const [selectedItem, setSelectedItem] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const value = useMemo(() => ({ range, compare, bench, selectedItem, focus, setRange, setCompare, setBench, setSelectedItem, setFocus }), [range, compare, bench, selectedItem, focus]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHomeFilters() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useHomeFilters must be used inside HomeFiltersProvider");
  return v;
}
