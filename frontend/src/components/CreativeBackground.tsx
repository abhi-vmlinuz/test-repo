import { motion, useReducedMotion } from 'framer-motion';

const drift = (delay = 0, duration = 20, distance = 24) => ({
  animate: { y: [0, -distance, 0], x: [0, distance / 2, 0] },
  transition: { duration, repeat: Infinity, ease: 'easeInOut' as const, delay },
});

/** Slow breathing for the big colour fields: they were static before. */
const breathe = (delay = 0, duration = 36, distance = 40) => ({
  animate: { y: [0, -distance, 0], x: [0, distance / 3, 0], scale: [1, 1.08, 1] },
  transition: { duration, repeat: Infinity, ease: 'easeInOut' as const, delay },
});

const Asterisk = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
    <path d="M12 4v16M5 8l14 8M19 8L5 16" />
  </svg>
);

/**
 * Euphoria background: soft colour fields and geometric accents in the
 * Material Expressive palette (lime, sky, mustard) instead of watermark icons.
 */
const CreativeBackground = () => {
  const reduce = useReducedMotion();
  const field = (delay = 0, duration = 36, distance = 40) => (reduce ? {} : breathe(delay, duration, distance));
  const accent = (delay = 0, duration = 20, distance = 24) => (reduce ? {} : drift(delay, duration, distance));

  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none" aria-hidden>
      {/* Soft colour fields */}
      <motion.div
        className="absolute -top-32 -right-24 w-[520px] h-[520px] rounded-full bg-[#C9F27A] opacity-60 blur-2xl"
        {...field(0, 38, 46)}
      />
      <motion.div
        className="absolute top-[30%] -left-44 w-[460px] h-[460px] rounded-full bg-[#8FD3F4] opacity-50 blur-2xl"
        {...field(6, 44, 38)}
      />
      <motion.div
        className="absolute -bottom-44 right-[12%] w-[480px] h-[480px] rounded-full bg-[#F6D365] opacity-50 blur-2xl"
        {...field(3, 40, 42)}
      />

      {/* Crisp accents */}
      <motion.div
        className="absolute top-[14%] left-[16%] w-20 h-20 rounded-[1.75rem] bg-[#C9F27A] rotate-12"
        {...accent(0.5, 18, 12)}
      />
      <motion.div
        className="absolute top-[8%] right-[28%] w-14 h-14 rounded-full bg-[#C9F27A] flex items-center justify-center text-[#5F7D00]"
        {...accent(1.5, 16, 10)}
      >
        <Asterisk className="w-7 h-7" />
      </motion.div>
      <motion.div
        className="absolute bottom-[16%] right-[6%] w-16 h-16 rounded-full bg-[#F6D365]"
        {...accent(2.5, 20, 14)}
      />
      <motion.div
        className="absolute bottom-[38%] left-[42%] w-10 h-10 rounded-xl bg-[#8FD3F4] rotate-45"
        {...accent(1, 19, 10)}
      />
    </div>
  );
};

export default CreativeBackground;
