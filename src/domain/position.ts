/**
 * Tekla writes where an assembly sits on the grid as a code: "2-3/D-C" means
 * between axes 2 and 3, and between D and C. "<1/A" means just outside axis 1.
 */
export interface GridPosition {
  first: string[];
  second: string[];
}

const AXIS = /[<>]?\s*([0-9]+(?:[.,][0-9]+)?['’′]{0,2}|[A-Z]{1,2}[0-9]?['’′]{0,2})/iy;

function axesOf(side: string): string[] {
  const axes: string[] = [];
  let at = 0;
  while (at < side.length) {
    AXIS.lastIndex = at;
    const match = AXIS.exec(side);
    if (!match) return [];
    axes.push(match[1].replace(/[’′]/g, "'").toUpperCase());
    at = AXIS.lastIndex;
    while (at < side.length && /[\s-]/.test(side[at])) at++;
  }
  return axes;
}

export function parsePosition(code: string): GridPosition | null {
  const sides = code.split('/');
  if (sides.length !== 2) return null;
  const first = axesOf(sides[0].trim());
  const second = axesOf(sides[1].trim());
  return first.length > 0 && second.length > 0 ? { first, second } : null;
}
