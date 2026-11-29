"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";

export interface DropdownOption {
  label: string;
  value: string | null;
  /** Small secondary text shown on the right, e.g. a count. */
  hint?: string;
}

interface FilterDropdownProps {
  icon: ReactNode;
  label: string;
  options: DropdownOption[];
  onSelectFilter: (value: string | null) => void;
  /** Currently active value, to show a check mark. */
  selected?: string | null;
  /** Adds a search box at the top of the list; use for long lists. */
  searchable?: boolean;
  searchPlaceholder?: string;
}

const MAX_HEIGHT = 320;
const MIN_WIDTH = 208;

/**
 * A pill button that opens a list of filter choices. The list is drawn on top
 * of the page (not inside the card), so a short table never cuts it off.
 */
export default function FilterDropdown({
  icon,
  label,
  options,
  onSelectFilter,
  selected,
  searchable = false,
  searchPlaceholder = "Search…",
}: FilterDropdownProps) {
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const [position, setPosition] = useState<React.CSSProperties | null>(null);

  // A filter is "on" when something other than the catch-all is picked
  const isFiltering = selected !== undefined && selected !== null;

  const needle = query.trim().toLowerCase();
  const visible = needle
    ? options.filter((o) => o.label.toLowerCase().includes(needle))
    : options;

  const open = () => {
    setQuery("");
    setActive(options.findIndex((o) => o.value === (selected ?? null)));
    setIsOpen(true);
  };

  const close = (refocus = true) => {
    setIsOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  const pick = (option: DropdownOption) => {
    onSelectFilter(option.value);
    close();
  };

  // Placed against the button's right edge, kept on screen, and flipped above
  // the button when there is clearly more room there.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(
        Math.max(rect.width, MIN_WIDTH),
        window.innerWidth - 16
      );
      const left = Math.min(
        Math.max(rect.right - width, 8),
        window.innerWidth - width - 8
      );
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const openUp = below < 200 && above > below;
      setPosition({
        left,
        width,
        maxHeight: Math.min(MAX_HEIGHT, openUp ? above : below),
        ...(openUp
          ? { bottom: window.innerHeight - rect.top + 6 }
          : { top: rect.bottom + 6 }),
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (searchable) searchRef.current?.focus();
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        !buttonRef.current?.contains(target) &&
        !popupRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [isOpen, searchable]);

  // Keep the highlighted row in view while arrowing through the list
  useEffect(() => {
    if (!isOpen || active < 0) return;
    popupRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [isOpen, active, position]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        open();
      }
      return;
    }

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (visible.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((prev) =>
        prev < 0
          ? step === 1
            ? 0
            : visible.length - 1
          : (prev + step + visible.length) % visible.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (visible[active]) pick(visible[active]);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      close(false);
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => (isOpen ? close() : open())}
        onKeyDown={handleKeyDown}
        className={`inline-flex h-10 max-w-56 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-all duration-200 [&_svg]:size-4 [&_svg]:shrink-0 ${
          isOpen
            ? "border-navy-500 bg-navy-50 text-navy-700 ring-4 ring-navy-500/10"
            : isFiltering
              ? "border-navy-200 bg-navy-50 text-navy-700 hover:border-navy-300"
              : "border-line bg-white text-ink hover:border-navy-200 hover:bg-navy-50"
        }`}
      >
        {icon}
        <span className="truncate">{label}</span>
        <ChevronDown
          className={`transition-transform duration-200 ${
            isFiltering || isOpen ? "text-navy-500" : "text-muted"
          } ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen &&
        position &&
        createPortal(
          <div
            ref={popupRef}
            style={position}
            className="fixed z-[200] flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-lift"
          >
            {searchable && (
              <div className="relative shrink-0 border-b border-line">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  autoComplete="off"
                  className="w-full bg-transparent py-2.5 pl-9 pr-3 text-sm text-ink outline-none placeholder:text-muted/60"
                />
              </div>
            )}
            <div
              id={listId}
              role="listbox"
              aria-label={label}
              className="min-h-0 flex-1 overflow-y-auto p-1.5 [scrollbar-width:thin]"
            >
              {visible.map((option, index) => {
                const isSelected =
                  selected !== undefined && option.value === selected;
                return (
                  <button
                    key={option.value ?? "__all__"}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-index={index}
                    // Keep focus where it is so keyboard control keeps working
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => pick(option)}
                    className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                      index === active ? "bg-navy-50" : ""
                    } ${
                      isSelected
                        ? "font-semibold text-navy-800"
                        : "font-medium text-ink"
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {option.label}
                    </span>
                    {option.hint && (
                      <span className="shrink-0 text-[11px] font-normal tabular-nums text-muted">
                        {option.hint}
                      </span>
                    )}
                    <Check
                      className={`size-4 shrink-0 text-navy-600 ${
                        isSelected ? "" : "invisible"
                      }`}
                    />
                  </button>
                );
              })}
              {visible.length === 0 && (
                <p className="px-2.5 py-2 text-sm text-muted">
                  No matches found.
                </p>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
