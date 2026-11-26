import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { assets } from '../assets.js';
import { useUiStore } from '../store.js';
import { springSoft } from './variants.js';
import { useMotionPreference } from './useReducedMotion.js';

export type MascotState = 'idle' | 'blink' | 'hop' | 'sleep' | 'surprised';
const FRAME: Record<MascotState, number> = {
  idle: 0,
  blink: 1,
  hop: 2,
  sleep: 3,
  surprised: 4,
};

interface Props {
  state?: MascotState;
  size?: number;
  className?: string;
  /** Disable the automatic happy-hop on `inbox.received` (e.g. decorative logos). */
  noCelebrate?: boolean;
}

/** M-02 / M-03: sprite idle, blink, bob and a happy hop when an agent saves. */
export function Mascot({ state = 'idle', size = 64, className = '', noCelebrate = false }: Props) {
  const reduced = useMotionPreference();
  const celebrateCount = useUiStore((store) => store.celebrateCount);
  const [hopping, setHopping] = useState(false);

  useEffect(() => {
    if (noCelebrate || celebrateCount === 0 || reduced) return;
    setHopping(true);
    const timer = window.setTimeout(() => setHopping(false), 900);
    return () => window.clearTimeout(timer);
  }, [celebrateCount, noCelebrate, reduced]);

  const visual: MascotState = hopping ? 'hop' : state;
  const frame = FRAME[visual];

  return (
    <motion.div
      aria-hidden="true"
      className={`relative shrink-0 ${reduced || visual !== 'idle' ? '' : 'iam-bob'} ${className}`}
      style={{ width: size, height: size }}
      animate={
        hopping && !reduced
          ? { y: [0, -12, 0, -7, 0], rotate: [0, -4, 0, 4, 0] }
          : { y: 0, rotate: 0 }
      }
      transition={hopping ? { duration: 0.48, ease: 'easeOut' } : springSoft}
    >
      <div
        className={`h-full w-full ${!reduced && visual === 'idle' ? 'iam-blink' : ''}`}
        style={{
          backgroundImage: `url(${assets.mascotSprite})`,
          backgroundSize: '500% 100%',
          backgroundPosition: `${frame * 25}% center`,
          backgroundRepeat: 'no-repeat',
          imageRendering: 'pixelated',
        }}
      />
    </motion.div>
  );
}
