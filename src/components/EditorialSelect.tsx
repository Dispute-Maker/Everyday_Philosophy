import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { Check, ChevronDown } from "lucide-react";

export interface EditorialSelectOption<T extends string> {
  value: T;
  label: string;
}

interface EditorialSelectProps<T extends string> {
  id?: string;
  ariaLabel: string;
  value: T;
  options: ReadonlyArray<EditorialSelectOption<T>>;
  onChange: (value: T) => void;
  variant?: "pill" | "field";
  leadingIcon?: ReactNode;
  className?: string;
}

export function EditorialSelect<T extends string>({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  variant = "pill",
  leadingIcon,
  className = "",
}: EditorialSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const generatedId = useId();
  const listboxId = `${generatedId}-listbox`;

  const selectedOption =
    options.find((opt) => opt.value === value) || options[0];

  useEffect(() => {
    if (!open) return;

    function handleMouseDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open]);

  function handleTriggerKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const idx = options.findIndex((o) => o.value === value);
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const nextIdx = (idx + delta + options.length) % options.length;
      if (options[nextIdx]) {
        onChange(options[nextIdx].value);
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen((prev) => !prev);
    }
  }

  return (
    <div
      ref={wrapRef}
      className={`ep-select ep-select--${variant} ${open ? "is-open" : ""} ${className}`}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`ep-select__trigger ep-select__trigger--${variant}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
      >
        {leadingIcon && (
          <span className="ep-select__leading" aria-hidden="true">
            {leadingIcon}
          </span>
        )}
        <span className="ep-select__value">{selectedOption?.label}</span>
        <ChevronDown
          size={14}
          className="ep-select__chevron"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={listboxId}
          className={`ep-select__menu ep-select__menu--${variant}`}
          role="listbox"
          aria-label={ariaLabel}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`ep-select__option ${isSelected ? "is-selected" : ""}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                <span className="ep-select__option-label">{opt.label}</span>
                {isSelected && (
                  <Check
                    size={14}
                    className="ep-select__option-check"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
