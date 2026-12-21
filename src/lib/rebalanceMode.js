import { useSyncExternalStore } from "react";
import { loadPref, savePref } from "./portfolio.js";

/** Which trades may be used to reach the targets. One choice, shared by Holdings → Allocation and Simulate → Rebalance. */
export const REBALANCE_MODES = [["buy", "Buy only"], ["sell", "Sell only"], ["both", "Buy and sell"]];

const listeners = new Set();
const read = () => { const m = loadPref("rebalanceMode", "buy"); return REBALANCE_MODES.some(x => x[0] === m) ? m : "buy"; };
const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const setMode = m => { savePref("rebalanceMode", m); listeners.forEach(fn => fn()); };

export const useRebalanceMode = () => [useSyncExternalStore(subscribe, read), setMode];
