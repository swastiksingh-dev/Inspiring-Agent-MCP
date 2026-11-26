import { motion } from 'framer-motion';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { useMotionPreference } from '../../motion/useReducedMotion.js';
import { starPop } from '../../motion/variants.js';

export function Stars({
  value,
  onChange,
  size = 16,
  readOnly = false,
}: {
  value: number | null;
  onChange?: (rating: number | null) => void;
  size?: number;
  readOnly?: boolean;
}) {
  const reduced = useMotionPreference();
  const [hover, setHover] = useState(0);
  const [pop, setPop] = useState(0);
  const shown = hover || value || 0;

  const select = (rating: number) => {
    if (readOnly || !onChange) return;
    setPop(rating);
    window.setTimeout(() => setPop(0), 180);
    onChange(value === rating ? null : rating);
  };

  return (
    <div
      className="inline-flex items-center gap-0.5"
      role={readOnly ? 'img' : 'group'}
      aria-label={readOnly ? `Rated ${value ?? 0} of 5` : 'Rating'}
      onMouseLeave={() => setHover(0)}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <motion.button
          key={star}
          type="button"
          disabled={readOnly}
          aria-label={readOnly ? `Rated ${star} of 5` : `Set rating to ${star}`}
          aria-pressed={readOnly ? undefined : value === star}
          onMouseEnter={() => !readOnly && setHover(star)}
          onFocus={() => !readOnly && setHover(star)}
          onBlur={() => !readOnly && setHover(0)}
          onClick={() => select(star)}
          variants={starPop}
          animate={pop === star && !reduced ? 'pop' : 'rest'}
          className={`rounded-sm p-0.5 ${readOnly ? 'cursor-default' : 'cursor-pointer'}`}
        >
          <Star
            size={size}
            className={star <= shown ? 'fill-accent text-accent' : 'text-muted'}
            strokeWidth={1.8}
          />
        </motion.button>
      ))}
    </div>
  );
}
