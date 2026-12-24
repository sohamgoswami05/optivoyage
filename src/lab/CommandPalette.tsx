import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

export interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  items: CommandItem[];
  onClose: () => void;
}

export function CommandPalette({ isOpen, items, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIdx(0);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [isOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.label.toLowerCase().includes(q) ||
        it.group.toLowerCase().includes(q) ||
        (it.hint ?? '').toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    if (activeIdx >= filtered.length) setActiveIdx(0);
  }, [filtered.length, activeIdx]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#0F172A]/40 pt-[12vh] p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick command palette"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-md border border-[#E2E8F0] bg-white shadow-sm"
      >
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-3 py-2">
          <Search className="h-4 w-4 text-[#64748B]" strokeWidth={1.75} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) =>
                  filtered.length ? (i - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                filtered[activeIdx].onSelect();
                onClose();
              }
            }}
            placeholder="Jump to corridor, tab, budget, risk profile, shock…"
            className="w-full bg-transparent text-[12.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>

        <ul className="max-h-72 overflow-y-auto divide-y divide-[#F1F5F9] py-1">
          {filtered.length === 0 ? (
            <li className="px-3 py-4 text-center text-[11.5px] text-[#64748B]">
              No matching commands
            </li>
          ) : (
            filtered.map((item, idx) => (
              <li key={item.id}>
                <button
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className={
                    idx === activeIdx
                      ? 'flex w-full items-center justify-between bg-[#EFF6FF] px-3 py-2 text-left text-[12px] text-[#0F172A]'
                      : 'flex w-full items-center justify-between px-3 py-2 text-left text-[12px] text-[#334155] hover:bg-[#F8FAFC]'
                  }
                >
                  <span className="flex items-center gap-2">
                    <span className="w-16 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                      {item.group}
                    </span>
                    <span className="font-medium">{item.label}</span>
                  </span>
                  {item.hint && (
                    <span className="tabular-nums text-[10.5px] text-[#64748B]">
                      {item.hint}
                    </span>
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
