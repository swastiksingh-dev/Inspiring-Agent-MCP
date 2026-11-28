import type { Transition, Variants } from 'framer-motion';

/** Shared tokens from MOTION_DESIGN.md §2 — no inline magic numbers in components. */
export const easeOut = [0.22, 1, 0.36, 1] as const;
export const easeInOut = [0.65, 0, 0.35, 1] as const;
export const springSoft: Transition = { type: 'spring', stiffness: 260, damping: 26 };
export const springSnappy: Transition = { type: 'spring', stiffness: 400, damping: 30 };
export const dur = { fast: 0.12, med: 0.22, slow: 0.36 } as const;

export const gridStagger: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.03, delayChildren: 0.04 } },
};

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: dur.med, ease: easeOut } },
};

export const fadeUpSmall: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.16, ease: easeOut } },
};

export const cardHover: Variants = {
  rest: { y: 0, boxShadow: '0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.4)' },
  hover: {
    y: -2,
    boxShadow: '0 0 0 1px rgba(232,128,95,0.35), 0 8px 32px rgba(232,128,95,0.12)',
    transition: { duration: dur.fast },
  },
};

/** M-04 entrance + M-05 hover on one element. */
export const card: Variants = {
  hidden: fadeUp.hidden,
  visible: fadeUp.visible,
  hover: cardHover.hover,
};

export const sheet: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: dur.med, ease: easeOut } },
  exit: { opacity: 0, y: 8, transition: { duration: dur.fast } },
};

export const palette: Variants = {
  hidden: { opacity: 0, scale: 0.98, y: -4 },
  visible: { opacity: 1, scale: 1, y: 0, transition: springSnappy },
  exit: { opacity: 0, scale: 0.98, transition: { duration: 0.1 } },
};

export const toastSlide: Variants = {
  hidden: { opacity: 0, x: 24, y: 8 },
  visible: { opacity: 1, x: 0, y: 0, transition: springSoft },
  exit: { opacity: 0, x: 24, transition: { duration: dur.fast } },
};

export const activitySlide: Variants = {
  hidden: { opacity: 0, y: -12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.16, ease: easeOut } },
};

export const pageFade: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18, ease: easeOut } },
  exit: { opacity: 0, transition: { duration: 0.12 } },
};

export const onboardStep: Variants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 24 }),
  center: { opacity: 1, x: 0, transition: { duration: dur.med, ease: easeOut } },
  exit: (direction: number) => ({ opacity: 0, x: direction * -24, transition: { duration: 0.14 } }),
};

/** Richer onboarding choreography — still transform + opacity only. */
export const onboardStage: Variants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 36, scale: 0.98 }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: { duration: 0.44, ease: easeOut, staggerChildren: 0.07, delayChildren: 0.08 },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction * -30,
    scale: 0.99,
    transition: { duration: 0.18, ease: easeInOut },
  }),
};

export const floatUp: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.38, ease: easeOut } },
};

export const chipPop: Variants = {
  rest: { scale: 1 },
  pop: { scale: 1.07, transition: springSnappy },
};

export const checkDraw: Variants = {
  hidden: { opacity: 0, scale: 0.6 },
  visible: { opacity: 1, scale: 1, transition: springSnappy },
};

export const starPop: Variants = {
  rest: { scale: 1 },
  pop: { scale: 1.3, transition: springSnappy },
};

export const framePop: Variants = {
  hidden: { opacity: 0, scale: 0.9 },
  visible: { opacity: 1, scale: 1, transition: { duration: 0.18, ease: easeOut } },
};

export const approveSweep: Variants = {
  rest: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: 48, transition: { duration: dur.med, ease: easeInOut } },
};

/** AI panel (v1.1): entrance, working state and message choreography. */
export const panelSlide: Variants = {
  hidden: { opacity: 0, x: '100%', scale: 0.98 },
  visible: { opacity: 1, x: 0, scale: 1, transition: { ...springSoft, opacity: { duration: dur.med } } },
  exit: { opacity: 0, x: '100%', scale: 0.98, transition: { duration: 0.16, ease: easeInOut } },
};

export const aiMessage: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.97, rotate: -0.4 },
  visible: { opacity: 1, y: 0, scale: 1, rotate: 0, transition: { ...springSoft, opacity: { duration: dur.fast } } },
  exit: { opacity: 0, scale: 0.98, transition: { duration: dur.fast } },
};

export const toolChip: Variants = {
  hidden: { opacity: 0, scale: 0.8, y: 4 },
  visible: { opacity: 1, scale: 1, y: 0, transition: springSnappy },
  exit: { opacity: 0, scale: 0.8, transition: { duration: 0.1 } },
};

export const contextChip: Variants = {
  hidden: { opacity: 0, y: -4 },
  visible: { opacity: 1, y: 0, transition: springSnappy },
  exit: { opacity: 0, y: 4, transition: { duration: 0.1 } },
};

export const quickStagger: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05, delayChildren: 0.12 } },
};

export const navIndicator: Variants = {
  rest: { opacity: 0, scaleY: 0.6 },
  active: { opacity: 1, scaleY: 1, transition: springSnappy },
};

export const badgePop: Variants = {
  hidden: { opacity: 0, scale: 0.6 },
  visible: { opacity: 1, scale: 1, transition: springSnappy },
};
