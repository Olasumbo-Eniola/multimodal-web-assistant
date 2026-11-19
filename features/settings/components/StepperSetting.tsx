import { useEffect, useId, useState } from 'react';

import { clampSetting, type NumericSettingDefinition } from '../schema';

interface StepperSettingProps {
  definition: NumericSettingDefinition;
  onChange: (value: number) => void;
  unitLabel: string;
  value: number;
}

/**
 * A native number input (announced as a spin button; arrow keys step it),
 * with larger −/+ buttons for pointer and low-vision users. The buttons are
 * removed from the tab order because the input already supports the arrow
 * keys, which avoids two redundant tab stops.
 */
export function StepperSetting({
  definition,
  onChange,
  unitLabel,
  value,
}: StepperSettingProps) {
  const id = useId();
  const unitId = `${id}-unit`;
  const { key, label, max, min, step } = definition;
  const [draft, setDraft] = useState(String(value));

  useEffect(() => setDraft(String(value)), [value]);

  const commit = (nextValue: number) => {
    const clamped = clampSetting(key, nextValue);

    setDraft(String(clamped));
    onChange(clamped);
  };

  return (
    <div className="stepper-setting">
      <label htmlFor={id}>{label}</label>
      <div className="stepper-setting-control">
        <button
          className="button button--compact stepper-button"
          type="button"
          tabIndex={-1}
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => commit(value - step)}
        >
          −
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={step}
          value={draft}
          aria-describedby={unitId}
          onChange={(event) => {
            const nextDraft = event.target.value;
            const nextValue = Number(nextDraft);

            setDraft(nextDraft);

            // Commit while typing only when the value is already valid, so a
            // partly typed number such as "25" is not snapped mid-entry.
            if (
              nextDraft !== '' &&
              clampSetting(key, nextValue) === nextValue
            ) {
              onChange(nextValue);
            }
          }}
          onBlur={() =>
            draft.trim() === '' ? setDraft(String(value)) : commit(Number(draft))
          }
        />
        <button
          className="button button--compact stepper-button"
          type="button"
          tabIndex={-1}
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => commit(value + step)}
        >
          +
        </button>
        <span id={unitId} className="stepper-setting-unit">
          {unitLabel}
        </span>
      </div>
    </div>
  );
}
