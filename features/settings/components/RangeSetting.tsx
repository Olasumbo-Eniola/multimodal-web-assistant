import { useId, type CSSProperties } from 'react';

import type { NumericSettingDefinition } from '../schema';

interface RangeSettingProps {
  definition: NumericSettingDefinition;
  onChange: (value: number) => void;
  value: number;
}

/**
 * Native range input: screen readers already announce and operate it, and
 * `aria-valuetext` makes the value read as words ("50 percent").
 */
export function RangeSetting({ definition, onChange, value }: RangeSettingProps) {
  const id = useId();
  const { formatValue, formatValueText, max, maxLabel, min, minLabel, step } =
    definition;
  const progress = ((value - min) / (max - min)) * 100;

  return (
    <div className="range-setting">
      <div className="range-setting-header">
        <label htmlFor={id}>{definition.label}</label>
        <span className="range-setting-value" aria-hidden="true">
          {formatValue(value)}
        </span>
      </div>
      <div className="range-setting-control">
        {minLabel && (
          <span className="range-setting-bound" aria-hidden="true">
            {minLabel}
          </span>
        )}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={formatValueText(value)}
          style={{ '--range-progress': `${progress}%` } as CSSProperties}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        {maxLabel && (
          <span className="range-setting-bound" aria-hidden="true">
            {maxLabel}
          </span>
        )}
      </div>
    </div>
  );
}
