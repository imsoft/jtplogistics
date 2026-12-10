/**
 * Tarifas por año de las rutas de un cliente. Puro, para poder probarlo.
 *
 * Cada año se puede armar la columna siguiente con un aumento en % sobre la
 * anterior. La del año en curso es la que se propone al registrar embarques.
 */

export interface YearPrice {
  year: number;
  target: number;
}

/** Año en curso en la zona horaria de la empresa. */
export function tariffYear(date = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Mexico_City", year: "numeric" }).format(date));
}

/** Precio con el aumento aplicado, a centavos. */
export function withIncrease(price: number, percent: number): number {
  return Math.round(price * (1 + percent / 100) * 100) / 100;
}

/** La tarifa de ese año; si no hay, la de respaldo (la tarifa vieja de la ruta). */
export function priceForYear(prices: YearPrice[], year: number, fallback: number | null): number | null {
  return prices.find((p) => p.year === year)?.target ?? fallback;
}

/** Los años con tarifa de un conjunto de rutas, siempre con el año en curso. */
export function yearsOf(routes: { prices: YearPrice[] }[], current = tariffYear()): number[] {
  const set = new Set<number>([current]);
  for (const r of routes) for (const p of r.prices) set.add(p.year);
  return [...set].sort((a, b) => a - b);
}
