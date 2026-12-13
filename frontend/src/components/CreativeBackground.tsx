import '@/styles/creative-background.css';

const Asterisk = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
    <path d="M12 4v16M5 8l14 8M19 8L5 16" />
  </svg>
);

/**
 * Euphoria background: soft colour fields and geometric accents in the
 * Material Expressive palette (lime, sky, mustard) instead of watermark icons.
 *
 * Motion is pure CSS (see styles/creative-background.css) so it composites
 * off the main thread - no per-frame JavaScript.
 */
const CreativeBackground = () => (
  <div className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none" aria-hidden>
    {/* Soft colour fields */}
    <div
      className="euphoria-field absolute -top-32 -right-24 w-[520px] h-[520px] rounded-full bg-[#C9F27A] opacity-60 blur-2xl"
      style={{ '--dur': '38s', '--delay': '0s', '--dy': '-46px', '--dx': '15px' } as React.CSSProperties}
    />
    <div
      className="euphoria-field absolute top-[30%] -left-44 w-[460px] h-[460px] rounded-full bg-[#8FD3F4] opacity-50 blur-2xl"
      style={{ '--dur': '44s', '--delay': '6s', '--dy': '-38px', '--dx': '13px' } as React.CSSProperties}
    />
    <div
      className="euphoria-field absolute -bottom-44 right-[12%] w-[480px] h-[480px] rounded-full bg-[#F6D365] opacity-50 blur-2xl"
      style={{ '--dur': '40s', '--delay': '3s', '--dy': '-42px', '--dx': '14px' } as React.CSSProperties}
    />

    {/* Crisp accents */}
    <div
      className="euphoria-accent absolute top-[14%] left-[16%] w-20 h-20 rounded-[1.75rem] bg-[#C9F27A]"
      style={{ '--dur': '18s', '--delay': '0.5s', '--dy': '-12px', '--dx': '6px', '--rot': '12deg' } as React.CSSProperties}
    />
    <div
      className="euphoria-accent absolute top-[8%] right-[28%] w-14 h-14 rounded-full bg-[#C9F27A] flex items-center justify-center text-[#5F7D00]"
      style={{ '--dur': '16s', '--delay': '1.5s', '--dy': '-10px', '--dx': '5px' } as React.CSSProperties}
    >
      <Asterisk className="w-7 h-7" />
    </div>
    <div
      className="euphoria-accent absolute bottom-[16%] right-[6%] w-16 h-16 rounded-full bg-[#F6D365]"
      style={{ '--dur': '20s', '--delay': '2.5s', '--dy': '-14px', '--dx': '7px' } as React.CSSProperties}
    />
    <div
      className="euphoria-accent absolute bottom-[38%] left-[42%] w-10 h-10 rounded-xl bg-[#8FD3F4]"
      style={{ '--dur': '19s', '--delay': '1s', '--dy': '-10px', '--dx': '5px', '--rot': '45deg' } as React.CSSProperties}
    />
  </div>
);

export default CreativeBackground;
