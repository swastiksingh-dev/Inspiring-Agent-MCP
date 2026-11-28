import { motion } from 'framer-motion';
import { ArrowRight, Check, HelpCircle } from 'lucide-react';
import { useState } from 'react';
import type { AiQuestion } from '../../api/ai.js';
import { useMotionPreference } from '../../motion/useReducedMotion.js';
import { Button } from '../ui/Button.js';

export function McqCard({
  question,
  onAnswer,
  busy,
}: {
  question: AiQuestion;
  onAnswer: (values: string[]) => void;
  busy: boolean;
}) {
  const reduced = useMotionPreference();
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = (option: string) => {
    setSelected((current) => {
      if (!question.multiSelect) return [option];
      return current.includes(option) ? current.filter((value) => value !== option) : [...current, option];
    });
  };

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reduced ? { duration: 0.12 } : { type: 'spring', stiffness: 320, damping: 26 }}
      className="my-3 rounded-card border border-accent/40 bg-accent/[0.06] p-3"
    >
      <p className="mono-label mb-2 flex items-center gap-2 text-accent"><HelpCircle size={13} /> Quick question</p>
      <p className="text-sm leading-6 text-text">{question.question}</p>
      {question.why ? <p className="mt-1 text-[12px] text-muted">{question.why}</p> : null}
      <div className="mt-3 space-y-1.5">
        {question.options.map((option, index) => {
          const active = selected.includes(option);
          return (
            <motion.button
              key={option}
              type="button"
              initial={reduced ? false : { opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={reduced ? { duration: 0.1 } : { delay: index * 0.035, duration: 0.18 }}
              onClick={() => toggle(option)}
              aria-pressed={active}
              className={`flex w-full items-center gap-2 rounded-control border px-3 py-2 text-left text-[13px] transition-colors ${
                active ? 'border-accent bg-accent/15 text-text' : 'border-border bg-bg text-muted hover:border-accent/50'
              }`}
            >
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border font-mono text-[10px] ${active ? 'border-accent bg-accent text-bg' : 'border-border'}`}>
                {active ? <Check size={11} /> : String.fromCharCode(65 + index)}
              </span>
              <span className="min-w-0">{option}</span>
            </motion.button>
          );
        })}
      </div>
      <div className="mt-3 flex justify-end">
        <Button size="sm" variant="primary" disabled={selected.length === 0 || busy} loading={busy} onClick={() => onAnswer(selected)}>
          Send answer <ArrowRight size={13} />
        </Button>
      </div>
    </motion.div>
  );
}
