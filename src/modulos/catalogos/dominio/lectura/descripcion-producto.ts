import { LONGITUD_MAXIMA_DESCRIPCION_LECTOR } from './nombre-borrador.js';

/**
 * D-153: el nombre del producto sin su tipo de fragancia («Pasión Parfum» → «Pasión») y la
 * descripción breve armada SOLO con texto del catálogo (DEC-105): el tipo, el contenido y las notas
 * del aroma que trae la página. No se inventa nada; el Vendedor la puede corregir en el panel.
 */

/** Tipos de fragancia que se quitan del nombre, con cómo se dicen en la descripción. */
const TIPOS: readonly { patron: RegExp; texto: string }[] = [
  { patron: /\bEau\s+de\s+Parfum\b|\bEDP\b/i, texto: 'Perfume (Eau de Parfum)' },
  { patron: /\bEau\s+de\s+Toilette\b|\bEDT\b/i, texto: 'Fragancia (Eau de Toilette)' },
  { patron: /\bEau\s+de\s+Cologne\b/i, texto: 'Fragancia (Eau de Cologne)' },
  { patron: /\bParfum\b/i, texto: 'Perfume (Parfum)' },
];
/** «EDL»: edición limitada (no es un tipo de fragancia, pero no es parte del nombre). */
const EDICION_LIMITADA = /\bEDL\b/i;
const TODO_LO_QUITABLE = /\s*\b(?:Eau\s+de\s+(?:Parfum|Toilette|Cologne)|Parfum|EDP|EDT|EDL)\b/gi;

export interface NombreLimpio {
  nombre: string;
  /** Lo que se quitó, dicho para el Cliente («Perfume (Eau de Parfum)»), o `null`. */
  tipo: string | null;
}

/**
 * Quita del nombre «Eau de Parfum», «Eau de Toilette», «Parfum», «EDP», «EDT» y «EDL». Los sets
 * («Set: …») se dejan intactos: su nombre dice qué trae cada parte. Si al quitar no queda un nombre
 * con al menos 2 letras, se deja el original.
 */
export function limpiarNombreFragancia(nombre: string): NombreLimpio {
  const original = nombre.replace(/\s+/g, ' ').trim();
  if (/^set\b/i.test(original)) {
    return { nombre: original, tipo: null };
  }
  const limpio = original
    .replace(TODO_LO_QUITABLE, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/[\s,;:·–-]+$/u, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (limpio === original || (limpio.match(/\p{L}/gu) ?? []).length < 2) {
    return { nombre: original, tipo: null };
  }
  const tipo = TIPOS.find((t) => t.patron.test(original))?.texto ?? null;
  const edicion = EDICION_LIMITADA.test(original) ? 'Edición limitada' : null;
  return { nombre: limpio, tipo: [tipo, edicion].filter((t) => t !== null).join(', ') || null };
}

/** «Con notas de rosa blanca…», «Aroma floral…», «Familia olfativa…»: describe el aroma. */
export const PATRON_NOTAS = /^(?:con\s+notas|notas\s+de|aroma\b|familia\s+olfativa|fragancia\s+\p{Ll})/iu;

/**
 * Une las partes de la descripción (tipo, lo que el lector encontró junto al nombre y las notas
 * del aroma), sin repetir y con el largo máximo. `null` si no hay nada.
 */
export function componerDescripcion(partes: readonly (string | null | undefined)[]): string | null {
  const vistas = new Set<string>();
  const limpias: string[] = [];
  for (const parte of partes) {
    const texto = (parte ?? '').replace(/\s+/g, ' ').trim().replace(/[.;,]+$/, '');
    const clave = texto.toLowerCase();
    if (texto === '' || vistas.has(clave)) {
      continue;
    }
    vistas.add(clave);
    limpias.push(texto);
  }
  if (limpias.length === 0) {
    return null;
  }
  // Después de «!» o «?» no va otro punto («¡el toque final para celebrar!»).
  const texto = limpias
    .map((parte, i) => (/[!?]$/.test(parte) ? parte : `${parte}.`) + (i < limpias.length - 1 ? ' ' : ''))
    .join('');
  return [...texto].slice(0, LONGITUD_MAXIMA_DESCRIPCION_LECTOR).join('');
}
