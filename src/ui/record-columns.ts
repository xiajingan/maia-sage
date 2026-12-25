import type { ComputedRef, InjectionKey } from "vue";

// Each record follows its own table even when a detail contains another table.
export const recordColumns: InjectionKey<ComputedRef<Record<string, string>>> =
  Symbol("record-columns");
