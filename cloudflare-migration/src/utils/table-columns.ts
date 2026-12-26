/**
 * ¿Ya existe esta columna en la base? Para escribir columnas nuevas solo cuando
 * su migración está aplicada (y no romper ventas o pedidos si aún no).
 * Se recuerda solo el "sí": mientras falte, se vuelve a preguntar, así que la
 * migración surte efecto sin redesplegar.
 */
const known = new Set<string>();

export async function hasColumn(db: D1Database, table: string, column: string): Promise<boolean> {
  const key = `${table}.${column}`;
  if (known.has(key)) return true;
  try {
    const { results } = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    const exists = (results || []).some((r) => r.name === column);
    if (exists) known.add(key);
    return exists;
  } catch {
    return false;
  }
}

/** Solo para pruebas: olvidar lo aprendido. */
export function resetKnownColumns() {
  known.clear();
}
