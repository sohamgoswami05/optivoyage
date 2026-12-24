import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Check, ChevronDown, Download, Moon, Search, Sun, Trash2, X } from 'lucide-react';

/* ── 1. Toggle Squash (Light / Dark Mode) ────────────────────────────────── */
interface ThemeSquashToggleProps {
  isDark: boolean;
  onToggle: () => void;
}

export function ThemeSquashToggle({ isDark, onToggle }: ThemeSquashToggleProps) {
  const [hasInteracted, setHasInteracted] = useState(false);

  return (
    <button
      type="button"
      onClick={() => {
        setHasInteracted(true);
        onToggle();
      }}
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light mode' : 'Dark mode'}
      className="relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-[2px] transition-colors focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2"
    >
      <span
        className={`flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-sm ${
          hasInteracted
            ? isDark
              ? 'toggle-knob-dark'
              : 'toggle-knob-light'
            : isDark
              ? 'translate-x-[18px]'
              : 'translate-x-0'
        }`}
      >
        {isDark ? (
          <Moon className="h-2.5 w-2.5" strokeWidth={2.2} />
        ) : (
          <Sun className="h-2.5 w-2.5" strokeWidth={2.2} />
        )}
      </span>
    </button>
  );
}

/* ── 2. Hold-to-Confirm (safer deletes — drains back if released early) ─── */
interface HoldToConfirmButtonProps {
  label: string;
  holdMs?: number;
  onConfirm: () => void;
}

export function HoldToConfirmButton({
  label,
  holdMs = 900,
  onConfirm,
}: HoldToConfirmButtonProps) {
  const [progress, setProgress] = useState(0); // 0..1
  const [holding, setHolding] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const valRef = useRef<number>(0);

  const stopRaf = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  useEffect(() => stopRaf, []);

  const beginHold = () => {
    stopRaf();
    setHolding(true);
    const initial = valRef.current;
    startRef.current = performance.now() - initial * holdMs;

    const tick = (now: number) => {
      const next = Math.min(1, (now - startRef.current) / holdMs);
      valRef.current = next;
      setProgress(next);
      if (next >= 1) {
        stopRaf();
        setHolding(false);
        valRef.current = 0;
        setProgress(0);
        onConfirm();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const endHold = () => {
    if (!holding) return;
    stopRaf();
    setHolding(false);
    const drainStart = valRef.current;
    const drainT0 = performance.now();
    const drainDur = Math.max(180, drainStart * 420);

    const drain = (now: number) => {
      const t = Math.min(1, (now - drainT0) / drainDur);
      const eased = 1 - Math.pow(1 - t, 2);
      const next = drainStart * (1 - eased);
      valRef.current = next;
      setProgress(next);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(drain);
      } else {
        stopRaf();
      }
    };
    rafRef.current = requestAnimationFrame(drain);
  };

  return (
    <button
      type="button"
      onPointerDown={beginHold}
      onPointerUp={endHold}
      onPointerLeave={endHold}
      onPointerCancel={endHold}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          beginHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') endHold();
      }}
      aria-label={`${label} — hold to confirm`}
      className="relative inline-flex items-center gap-1.5 overflow-hidden whitespace-nowrap rounded border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-medium text-[#B91C1C] select-none focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 bg-[#B91C1C]/20"
        style={{ width: `${(progress * 100).toFixed(1)}%` }}
      />
      <Trash2 className="relative z-10 h-3 w-3" strokeWidth={1.75} />
      <span className="relative z-10">
        {holding ? 'Keep holding…' : `${label} (hold)`}
      </span>
    </button>
  );
}

/* ── 3. Magnetic Button (leans toward cursor; label leans further) ───────── */
interface MagneticButtonProps {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  className?: string;
}

export function MagneticButton({
  children,
  onClick,
  disabled,
  title,
  className = '',
}: MagneticButtonProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    setOffset({
      x: Math.max(-5, Math.min(5, dx * 0.18)),
      y: Math.max(-3.5, Math.min(3.5, dy * 0.22)),
    });
  };

  const reset = () => setOffset({ x: 0, y: 0 });

  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onClick={onClick}
      onPointerMove={handleMove}
      onPointerLeave={reset}
      style={{
        transform: `translate3d(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px, 0)`,
        transition: offset.x === 0 && offset.y === 0 ? 'transform 260ms cubic-bezier(0.22,1,0.36,1)' : 'transform 90ms ease-out',
      }}
      className={`whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#1D4ED8] focus-visible:outline-offset-2 ${className}`}
    >
      <span
        className="inline-flex items-center gap-1"
        style={{
          transform: `translate3d(${(offset.x * 0.55).toFixed(2)}px, ${(offset.y * 0.55).toFixed(2)}px, 0)`,
          transition: offset.x === 0 && offset.y === 0 ? 'transform 260ms cubic-bezier(0.22,1,0.36,1)' : 'transform 90ms ease-out',
        }}
      >
        {children}
      </span>
    </button>
  );
}

/* ── 4. Fluid Tab Pill Glide (front edge moves first, back catches up) ───── */
export interface TabItem<T extends string> {
  id: T;
  label: string;
  badge?: number;
}

interface FluidTabBarProps<T extends string> {
  tabs: ReadonlyArray<TabItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
}

export function FluidTabBar<T extends string>({
  tabs,
  activeId,
  onChange,
}: FluidTabBarProps<T>) {
  const navRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [edges, setEdges] = useState<{ left: number; right: number; dir: 'right' | 'left' } | null>(null);
  const prevLeftRef = useRef<number>(0);

  useLayoutEffect(() => {
    const measure = () => {
      const nav = navRef.current;
      const btn = btnRefs.current[activeId];
      if (!nav || !btn) return;
      const navW = nav.offsetWidth;
      const nextLeft = btn.offsetLeft;
      const nextRight = navW - (btn.offsetLeft + btn.offsetWidth);
      const dir: 'right' | 'left' = nextLeft >= prevLeftRef.current ? 'right' : 'left';
      prevLeftRef.current = nextLeft;
      setEdges({ left: nextLeft, right: nextRight, dir });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeId, tabs.length]);

  return (
    <nav
      ref={navRef}
      aria-label="Workspace views"
      className="relative flex shrink-0 items-center gap-0.5 rounded-md border border-[var(--border-hair)] bg-[var(--bg-surface)] p-0.5"
    >
      {edges && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0.5 bottom-0.5 rounded-[4px] bg-[var(--accent-soft)]"
          style={{
            left: `${edges.left}px`,
            right: `${edges.right}px`,
            boxShadow: 'inset 0 0 0 1px var(--accent-border)',
            // Moving right: right edge shoots ahead (130ms), left edge catches up (270ms).
            transition:
              edges.dir === 'right'
                ? 'right 130ms cubic-bezier(0.22,1,0.36,1), left 270ms cubic-bezier(0.22,1,0.36,1) 45ms'
                : 'left 130ms cubic-bezier(0.22,1,0.36,1), right 270ms cubic-bezier(0.22,1,0.36,1) 45ms',
          }}
        />
      )}
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              btnRefs.current[tab.id] = el;
            }}
            type="button"
            onClick={() => onChange(tab.id)}
            aria-current={active ? 'page' : undefined}
            className={
              active
                ? 'relative z-10 whitespace-nowrap rounded-[4px] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]'
                : 'relative z-10 whitespace-nowrap rounded-[4px] px-2.5 py-0.5 text-[11px] font-medium text-[#64748B] transition-colors hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]'
            }
          >
            {tab.label}
            {tab.badge !== undefined && tab.badge > 0 && (
              <span className="tabular-nums ml-1 rounded bg-[#1D4ED8] px-1 text-[9.5px] font-semibold text-white">
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

/* ── 5. Skeleton Hand-Off (shimmer reveals content with zero hard swap) ──── */
export function SkeletonReveal({
  revealKey,
  children,
}: {
  revealKey: string;
  children: ReactNode;
}) {
  const [shimmering, setShimmering] = useState(true);
  useEffect(() => {
    setShimmering(true);
    const id = window.setTimeout(() => setShimmering(false), 560);
    return () => window.clearTimeout(id);
  }, [revealKey]);

  return (
    <div key={revealKey} className="relative flex flex-1 flex-col overflow-hidden">
      <div className="skeleton-group-in flex flex-1 flex-col">{children}</div>
      {shimmering && (
        <div
          aria-hidden="true"
          className="skeleton-shimmer pointer-events-none absolute inset-0 rounded-md"
        />
      )}
    </div>
  );
}

/* ── 6. Button-to-Progress (morphs into progress bar, then turns back) ───── */
interface ProgressExportButtonProps {
  label?: string;
  onExport: () => void;
}

export function ProgressExportButton({
  label = 'Export CSV',
  onExport,
}: ProgressExportButtonProps) {
  const [phase, setPhase] = useState<'idle' | 'progress' | 'done'>('idle');
  const [pct, setPct] = useState(0);

  const handleClick = () => {
    if (phase !== 'idle') return;
    setPhase('progress');
    setPct(10);
    const t0 = performance.now();
    const dur = 520;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setPct(eased * 100);
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        onExport();
        setPhase('done');
        window.setTimeout(() => {
          setPhase('idle');
          setPct(0);
        }, 1250);
      }
    };
    requestAnimationFrame(step);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={phase !== 'idle'}
      aria-live="polite"
      className={
        phase === 'done'
          ? 'relative inline-flex min-w-[96px] shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-medium text-[#047857] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]'
          : 'relative inline-flex min-w-[96px] shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]'
      }
    >
      {phase === 'progress' && (
        <span
          aria-hidden="true"
          className="craft-eased-accent absolute inset-y-0 left-0 opacity-25"
          style={{ width: `${pct.toFixed(1)}%` }}
        />
      )}
      {phase === 'done' ? (
        <>
          <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} />
          <span>Exported</span>
        </>
      ) : phase === 'progress' ? (
        <span className="tabular-nums relative z-10 text-[#1D4ED8]">
          {Math.round(pct)}%
        </span>
      ) : (
        <>
          <Download className="h-3 w-3 shrink-0 text-[#475569]" strokeWidth={1.75} />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

/* ── 7. Origin-Aware Menu (grows directly from clicked button corner) ────── */
interface MenuOption {
  id: string;
  label: string;
  hint: string;
  onSelect: () => void;
}

export function OriginExportMenu({ options }: { options: MenuOption[] }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
      >
        <span>Export</span>
        <ChevronDown
          className={`h-3 w-3 text-[#64748B] transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          strokeWidth={1.75}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="origin-menu-panel absolute right-0 top-[calc(100%+6px)] z-40 w-52 overflow-hidden rounded-md border border-[var(--border-hair)] bg-[var(--bg-surface)] py-1"
        >
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="menuitem"
              onClick={() => {
                opt.onSelect();
                setOpen(false);
              }}
              className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[11px] font-medium text-[#0F172A] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
            >
              <span>{opt.label}</span>
              <span className="text-[9.5px] font-normal text-[#64748B]">{opt.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── 8. Search Expand (icon unrolls smoothly into field, slides aside) ───── */
interface ExpandingSearchProps {
  placeholder?: string;
  options: Array<{ id: string; label: string }>;
  onPick: (id: string) => void;
}

export function ExpandingSearch({
  placeholder = 'Jump corridor…',
  options,
  onPick,
}: ExpandingSearchProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const matches = query.trim()
    ? options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase()))
    : options.slice(0, 5);

  const openField = () => {
    setOpen(true);
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  return (
    <div className="relative flex items-center">
      <div
        className="flex items-center overflow-hidden rounded border border-[var(--border-hair)] bg-[var(--bg-surface)] transition-[width,border-color] duration-200 ease-out"
        style={{ width: open ? '168px' : '26px' }}
      >
        <button
          type="button"
          onClick={open ? () => inputRef.current?.focus() : openField}
          aria-label="Search corridors"
          className="flex h-[22px] w-[24px] shrink-0 items-center justify-center text-[#64748B] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
        >
          <Search className="h-3 w-3" strokeWidth={1.9} />
        </button>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onBlur={() => window.setTimeout(() => setOpen(false), 140)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setQuery('');
              setOpen(false);
            } else if (e.key === 'Enter' && matches[0]) {
              onPick(matches[0].id);
              setQuery('');
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          className={`w-full bg-transparent pr-1 text-[10.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        />
        {open && query && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setQuery('')}
            className="pr-1 text-[#94A3B8] hover:text-[#0F172A]"
            aria-label="Clear search"
          >
            <X className="h-2.5 w-2.5" />
          </button>
        )}
      </div>

      {open && matches.length > 0 && (
        <ul className="origin-menu-panel absolute left-0 top-[calc(100%+4px)] z-40 w-52 overflow-hidden rounded border border-[var(--border-hair)] bg-[var(--bg-surface)] py-1">
          {matches.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(m.id);
                  setQuery('');
                  setOpen(false);
                }}
                className="block w-full truncate px-2.5 py-1 text-left text-[10.5px] font-medium text-[#0F172A] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
              >
                {m.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ── 9. Velocity Tilt Budget Bubble (swings with actual drag speed) ──────── */
export function useVelocityTilt(value: number) {
  const prevRef = useRef<{ val: number; t: number }>({ val: value, t: performance.now() });
  const [angle, setAngle] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const now = performance.now();
    const dt = Math.max(16, now - prevRef.current.t);
    const dv = value - prevRef.current.val;
    prevRef.current = { val: value, t: now };
    if (dv === 0) return;

    // Velocity -> clamped tilt angle (-11deg .. +11deg)
    const raw = (dv / 100_000) * (90 / dt) * 2.4;
    const clamped = Math.max(-11, Math.min(11, raw));
    setAngle(clamped);

    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setAngle(0), 110);
  }, [value]);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  return angle;
}

/* ── 10. Liquid Heart (glass sloshes diagonally then settles) ────────────── */
export function LiquidHeartButton({
  active,
  label,
  onToggle,
}: {
  active: boolean;
  label: string;
  onToggle: (e: React.MouseEvent) => void;
}) {
  const clipId = `heart-clip-${label.replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      aria-label={active ? `Remove ${label} from watchlist` : `Watchlist ${label}`}
      title={active ? 'Watchlisted corridor' : 'Add to watchlist'}
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-[#1D4ED8] ${active ? 'liquid-heart-active' : ''}`}
    >
      <svg viewBox="0 0 24 24" className="heart-shell h-3.5 w-3.5 overflow-visible">
        <defs>
          <clipPath id={clipId}>
            <path d="M12 20.6l-1.45-1.32C5.4 14.66 2 11.58 2 7.82 2 4.74 4.42 2.4 7.5 2.4c1.74 0 3.41.81 4.5 2.09A5.99 5.99 0 0 1 16.5 2.4C19.58 2.4 22 4.74 22 7.82c0 3.76-3.4 6.84-8.55 11.46L12 20.6z" />
          </clipPath>
        </defs>
        {active && (
          <g clipPath={`url(#${clipId})`}>
            <path
              className="heart-liquid"
              d="M-4 6 Q 4 2, 12 6 T 28 6 L 28 28 L -4 28 Z"
              fill="hsl(221 82% 54%)"
            />
          </g>
        )}
        <path
          d="M12 20.6l-1.45-1.32C5.4 14.66 2 11.58 2 7.82 2 4.74 4.42 2.4 7.5 2.4c1.74 0 3.41.81 4.5 2.09A5.99 5.99 0 0 1 16.5 2.4C19.58 2.4 22 4.74 22 7.82c0 3.76-3.4 6.84-8.55 11.46L12 20.6z"
          fill="none"
          stroke={active ? 'hsl(221 82% 54%)' : '#94A3B8'}
          strokeWidth={1.9}
        />
      </svg>
    </button>
  );
}
