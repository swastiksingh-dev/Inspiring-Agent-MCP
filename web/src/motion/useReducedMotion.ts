import { useReducedMotion as useFramerReducedMotion } from 'framer-motion';
import { useEffect } from 'react';
import { useUiStore } from '../store.js';
import { motionDisabled } from '../store.js';

/** MOTION_DESIGN.md §4: OS preference OR in-app toggle, reflected on <html>. */
export function useMotionPreference(): boolean {
  const framerReduced = useFramerReducedMotion() ?? false;
  const reducedMotion = useUiStore((state) => state.reducedMotion);
  const reduced = framerReduced || reducedMotion;

  useEffect(() => {
    document.documentElement.dataset.motion = reduced ? 'reduced' : 'full';
  }, [reduced]);

  return reduced;
}

export { motionDisabled };
