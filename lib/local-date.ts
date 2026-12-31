/** Fecha AAAA-MM-DD según el reloj del equipo (no la de UTC, que en Colombia cambia a las 7 p. m.). */
export function localDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
