"use client";

type Props = {
  id: string;
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
};

/** A quantity input with step buttons, capped at max (at least 1). */
export function QuantityStepper({ id, label, value, max, onChange, disabled = false }: Props) {
  const cap = Math.max(1, max);
  const set = (next: number) => onChange(Math.min(cap, Math.max(1, Math.round(next) || 1)));
  const button =
    "grid size-11 place-items-center rounded-[10px] text-lg font-semibold text-ink hover:bg-stone disabled:text-hairline disabled:hover:bg-transparent";

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-muted">
        {label}
      </label>
      <div className="inline-flex h-12 w-fit items-center rounded-input border border-hairline bg-surface px-0.5">
        <button
          type="button"
          className={button}
          onClick={() => set(value - 1)}
          disabled={disabled || value <= 1}
          aria-label="Decrease quantity"
        >
          −
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={1}
          max={cap}
          value={value}
          disabled={disabled}
          onChange={(event) => set(Number(event.target.value))}
          className="tabular h-11 w-12 appearance-none bg-transparent text-center font-semibold [-moz-appearance:textfield] focus-visible:outline-offset-0 [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button
          type="button"
          className={button}
          onClick={() => set(value + 1)}
          disabled={disabled || value >= cap}
          aria-label="Increase quantity"
        >
          +
        </button>
      </div>
    </div>
  );
}
