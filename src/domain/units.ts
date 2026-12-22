/**
 * Lengths are shown in the unit the model was written in. A steel model in
 * millimetres reads "5,970 mm", never a converted value the drawing doesn't have.
 */
export type LengthUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';

export interface ModelUnits {
  length: LengthUnit;
  /** Mass unit as written in the model. */
  mass: 'kg' | 'g' | 't' | 'lb';
}

export const METRES_PER: Record<LengthUnit, number> = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 };

export const DEFAULT_UNITS: ModelUnits = { length: 'mm', mass: 'kg' };

const DECIMALS: Record<LengthUnit, number> = { mm: 0, cm: 1, m: 3, in: 2, ft: 3 };

function number(value: number, maximumFractionDigits: number, minimumFractionDigits = 0): string {
  // Grouping and decimal marks stay the same in every language, like on the drawings.
  return new Intl.NumberFormat('en-US', { maximumFractionDigits, minimumFractionDigits }).format(value);
}

/** A length given in the model's own unit, as stored in its properties. */
export function formatLength(value: number, unit: LengthUnit): string {
  const whole = Math.abs(value - Math.round(value)) < 0.05;
  return `${number(value, unit === 'mm' ? (whole ? 0 : 1) : DECIMALS[unit])} ${unit}`;
}

/** A length measured in the 3D view, which works in metres. */
export function formatMeasured(metres: number, unit: LengthUnit): string {
  return `${number(metres / METRES_PER[unit], DECIMALS[unit])} ${unit}`;
}

export function formatWeight(value: number, unit: ModelUnits['mass']): string {
  return `${number(value, value < 10 ? 2 : value < 1000 ? 1 : 0)} ${unit}`;
}

/** Elevations are written the way drawings write them: +3.980 */
export function formatElevation(metres: number): string {
  const rounded = Math.round(metres * 1000) / 1000;
  const sign = rounded < 0 ? '−' : rounded > 0 ? '+' : '±';
  return `${sign}${number(Math.abs(rounded), 3, 3)}`;
}

/** Reads "+3.980", " -0.150" or "3,98". Returns null for anything else. */
export function parseElevation(label: string): number | null {
  const text = label.trim().replace(/−/g, '-').replace(',', '.').replace(/^±/, '');
  if (!/^[+-]?\s*[0-9]+(\.[0-9]+)?$/.test(text)) return null;
  const value = Number(text.replace(/\s/g, ''));
  return Number.isFinite(value) ? value : null;
}

interface SiUnit { type: string; prefix: string | null; name: string }

const SI_LENGTH: Record<string, LengthUnit> = { MILLI: 'mm', CENTI: 'cm', '': 'm' };

export function unitsFromIfc(si: SiUnit[], conversions: { type: string; name: string }[]): ModelUnits {
  const clean = (v: string | null) => (v ?? '').replace(/\./g, '').toUpperCase();
  const units: ModelUnits = { ...DEFAULT_UNITS };
  const lengthSi = si.find((u) => clean(u.type) === 'LENGTHUNIT');
  if (lengthSi) units.length = SI_LENGTH[clean(lengthSi.prefix)] ?? 'm';
  else {
    const name = clean(conversions.find((u) => clean(u.type) === 'LENGTHUNIT')?.name ?? null);
    if (name.startsWith('INCH')) units.length = 'in';
    else if (name.startsWith('FOOT') || name.startsWith('FEET')) units.length = 'ft';
  }
  const massSi = si.find((u) => clean(u.type) === 'MASSUNIT');
  if (massSi) units.mass = clean(massSi.prefix) === 'KILO' ? 'kg' : clean(massSi.prefix) === 'MEGA' ? 't' : 'g';
  else if (clean(conversions.find((u) => clean(u.type) === 'MASSUNIT')?.name ?? null).startsWith('POUND')) units.mass = 'lb';
  return units;
}
