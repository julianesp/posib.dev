// Convierte las guías de docs/ayuda/*.md en lib/ayuda/guias.generated.json, que es
// lo que lee la app (el Worker no tiene acceso a archivos). Correr después de
// editar una guía:  node scripts/gen-ayuda.mjs
// lib/__tests__/ayuda.test.ts falla si el JSON quedó desactualizado.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'docs/ayuda');

const unquote = (v) => v.trim().replace(/^"(.*)"$/, '$1');

function parse(md) {
  const [, head, body] = md.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const meta = Object.fromEntries(
    head.split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), unquote(l.slice(l.indexOf(':') + 1))])
  );
  const guide = { tema: meta.modulo, titulo: meta.titulo, menu: meta.menu, quien: meta.quien, requiere: meta.requiere, pedazos: [] };
  let faq = false;
  let current = null;
  for (const line of body.split('\n')) {
    const h = line.match(/^(##|###) (.+)$/);
    if (!h) {
      if (current) current.texto += `${line}\n`;
      continue;
    }
    current = null;
    if (h[1] === '##') faq = h[2].trim() === 'Preguntas frecuentes';
    if (h[1] === '##' && faq) continue;
    current = { titulo: h[2].trim(), faq, texto: '' };
    guide.pedazos.push(current);
  }
  // Los títulos que solo agrupan (sin texto propio) no son respuesta de nada.
  guide.pedazos = guide.pedazos.map((p) => ({ ...p, texto: p.texto.trim() })).filter((p) => p.texto);
  return guide;
}

const guides = fs.readdirSync(dir).filter((f) => /^\d+-.*\.md$/.test(f)).sort()
  .map((f) => parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const json = `${JSON.stringify(guides, null, 1)}\n`;
if (process.argv.includes('--stdout')) process.stdout.write(json);
else fs.writeFileSync(path.join(root, 'lib/ayuda/guias.generated.json'), json);
