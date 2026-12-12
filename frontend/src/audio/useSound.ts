import { useEffect, useSyncExternalStore } from "react";
import { sound, type LoopName } from "./sound";

/** Whether sound is muted, kept in sync with the toggle. */
export function useMuted(): boolean {
  return useSyncExternalStore(
    (fn) => sound.subscribe(fn),
    () => sound.muted,
  );
}

/** Run a sound loop while `active` is true and the component is mounted. */
export function useLoop(name: LoopName, active: boolean) {
  useEffect(() => {
    if (!active) return;
    sound.want(name, true);
    return () => sound.want(name, false);
  }, [name, active]);
}
