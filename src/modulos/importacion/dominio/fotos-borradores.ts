import type { AdvertenciaBorrador } from './advertencias.js';
import type { BloqueTexto, PaginaTexto } from './texto-pagina.js';

/**
 * Geometría de las fotos propuestas (D-64): decide, solo con el texto de cada
 * página, **dónde** buscar la foto de cada borrador. El recorte en sí (qué
 * píxeles son la foto) lo hace la infraestructura sobre la imagen de la página.
 * TypeScript puro: no depende de pdfjs ni de ninguna librería de imágenes.
 *
 * Todas las coordenadas están en puntos del PDF con el origen **arriba a la
 * izquierda**, como `PaginaTexto` (`y0` arriba, `y1` abajo).
 */

/** Rectángulo en puntos del PDF (origen arriba a la izquierda). */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Lo que el planificador necesita de un borrador. */
export interface BorradorParaFoto {
  id: string;
  pagina: number;
  posicion: number;
  codigo: string | null;
  /** Precio vigente como texto exacto (`"35.00"`) o `null`. */
  precio: string | null;
  advertencias: readonly AdvertenciaBorrador[];
}

/** Dónde buscar la foto de un borrador. */
export interface PlanFoto {
  idBorrador: string;
  pagina: number;
  anchoPagina: number;
  altoPagina: number;
  /** Zona de la página en la que puede estar la foto de la ficha. */
  zona: Rect;
  /** Texto de la ficha: se elige el objeto más grande y cercano a él. */
  referencia: Rect;
  /**
   * `null`: este borrador se recorta. Si no, el id del primer borrador de su
   * ficha, cuya foto reutiliza (variantes y tonos, DEC-09).
   */
  heredaDe: string | null;
}

/** Hasta cuántas líneas por encima del ancla forman el texto de la ficha. */
export const MAXIMO_LINEAS_CADENA = 8;
/** Separación vertical máxima (puntos) entre dos líneas seguidas del texto de la ficha. */
export const SEPARACION_MAXIMA_CADENA = 14;
/** Dos textos están en la misma columna si empiezan a menos de esto (puntos). */
export const TOLERANCIA_COLUMNA = 40;
/** Solape horizontal mínimo, relativo al más angosto, para la misma columna. */
export const SOLAPE_MINIMO_COLUMNA = 0.4;
/** Solape vertical mínimo, relativo al más bajo, para estar en la misma fila. */
export const SOLAPE_MINIMO_FILA = 0.3;
/** La foto no empieza más arriba de esta fracción del alto de la página sobre el centro del texto. */
export const ALCANCE_ARRIBA = 0.55;
/** La foto no termina más abajo de esta fracción del alto de la página bajo el centro del texto. */
export const ALCANCE_ABAJO = 0.4;

const LINEA_CODIGO = /C[ÓO]D\./i;
const LINEA_PAGINA = /^P[áa]gs?\./i;

function solapeHorizontal(
  a: Pick<Rect, 'x0' | 'x1'>,
  b: Pick<Rect, 'x0' | 'x1'>,
): number {
  return Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
}

/** Misma columna: se superponen al menos un 40 % del más angosto y empiezan cerca. */
export function mismaColumna(a: Rect, b: Rect): boolean {
  return (
    solapeHorizontal(a, b) >=
      SOLAPE_MINIMO_COLUMNA * Math.max(1, Math.min(a.x1 - a.x0, b.x1 - b.x0)) &&
    Math.abs(a.x0 - b.x0) <= TOLERANCIA_COLUMNA
  );
}

/** El rectángulo que cubre a todos. */
export function unirRects(rects: readonly Rect[]): Rect {
  return {
    x0: Math.min(...rects.map((r) => r.x0)),
    y0: Math.min(...rects.map((r) => r.y0)),
    x1: Math.max(...rects.map((r) => r.x1)),
    y1: Math.max(...rects.map((r) => r.y1)),
  };
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Línea de la que parte el texto de un borrador: la del «CÓD. <código>» o,
 * sin código, una línea «OFERTA» con su precio. `null` si no se encuentra.
 */
export function anclaDe(
  borrador: Pick<BorradorParaFoto, 'codigo' | 'precio'>,
  bloques: readonly BloqueTexto[],
): BloqueTexto | null {
  if (borrador.codigo !== null) {
    const patron = new RegExp(
      `C[ÓO]D\\.?\\s*[:.]?\\s*${escaparRegex(borrador.codigo)}(?![0-9])`,
      'i',
    );
    const linea = bloques.find((bloque) => patron.test(bloque.texto));
    if (linea !== undefined) {
      return linea;
    }
  }
  if (borrador.precio === null) {
    return null;
  }
  // `35.00` también aparece como `35,00`; sin dígitos pegados (no confunde 5.50 con 15.50).
  const precio = new RegExp(
    `(?<![0-9.,])${escaparRegex(borrador.precio).replace('\\.', '[.,]')}(?![0-9])`,
  );
  return (
    bloques.find(
      (bloque) => /OFERTA/i.test(bloque.texto) && precio.test(bloque.texto),
    ) ?? null
  );
}

/**
 * Texto de la ficha: el ancla y las líneas pegadas por encima de ella en la
 * misma columna (a lo sumo 8, separadas ≤ 14 pt), sin otros «CÓD.» ni «Pág.».
 */
export function cadenaDe(ancla: BloqueTexto, bloques: readonly BloqueTexto[]): Rect {
  const lineas: Rect[] = [ancla];
  let actual = ancla;
  for (let i = 0; i < MAXIMO_LINEAS_CADENA; i++) {
    let mejor: BloqueTexto | null = null;
    for (const linea of bloques) {
      if (
        linea === actual ||
        linea.y1 >= actual.y0 + 1 ||
        LINEA_CODIGO.test(linea.texto) ||
        LINEA_PAGINA.test(linea.texto)
      ) {
        continue;
      }
      if (!mismaColumna(linea, ancla)) {
        continue;
      }
      if (actual.y0 - linea.y1 > SEPARACION_MAXIMA_CADENA) {
        continue;
      }
      if (mejor === null || linea.y1 > mejor.y1) {
        mejor = linea;
      }
    }
    if (mejor === null) {
      break;
    }
    lineas.push(mejor);
    actual = mejor;
  }
  return unirRects(lineas);
}

/** Variante de una ficha: hereda el precio de la ficha o no tiene precio propio. */
function esVariante(borrador: BorradorParaFoto): boolean {
  return (
    borrador.advertencias.includes('PRECIO_HEREDADO') ||
    borrador.advertencias.includes('SIN_PRECIO')
  );
}

interface Elemento {
  borrador: BorradorParaFoto;
  rect: Rect;
}

interface Grupo {
  miembros: Elemento[];
  ficha: boolean;
  rect: Rect;
}

/**
 * Agrupa los borradores con texto en fichas: las variantes (tonos) que empiezan
 * a ≤ 40 pt del primer miembro de una ficha van con él; los demás, solos.
 */
function agrupar(elementos: readonly Elemento[]): Grupo[] {
  const grupos: Omit<Grupo, 'rect'>[] = [];
  for (const elemento of elementos) {
    const variante = esVariante(elemento.borrador);
    const grupo = variante
      ? grupos.find(
          (g) =>
            g.ficha &&
            Math.abs(g.miembros[0].rect.x0 - elemento.rect.x0) <=
              TOLERANCIA_COLUMNA,
        )
      : undefined;
    if (grupo !== undefined) {
      grupo.miembros.push(elemento);
    } else {
      grupos.push({ miembros: [elemento], ficha: variante });
    }
  }
  return grupos.map((g) => ({
    ...g,
    rect: unirRects(g.miembros.map((m) => m.rect)),
  }));
}

/**
 * Zona de la foto de un grupo: la banda horizontal entre sus vecinos de la
 * misma fila y, dentro de ella, entre el grupo de arriba y el de abajo; nunca
 * más de 55 % del alto de la página por encima del centro del texto ni 40 %
 * por debajo.
 */
function zonaDe(grupo: Grupo, grupos: readonly Grupo[], pagina: PaginaTexto): Rect {
  const r = grupo.rect;
  let x0 = 0;
  let x1 = pagina.ancho;
  for (const otro of grupos) {
    if (otro === grupo) {
      continue;
    }
    const o = otro.rect;
    const solapeVertical = Math.min(o.y1, r.y1) - Math.max(o.y0, r.y0);
    if (solapeVertical < SOLAPE_MINIMO_FILA * Math.min(o.y1 - o.y0, r.y1 - r.y0)) {
      continue;
    }
    if (o.x0 >= r.x1 - 1) {
      x1 = Math.min(x1, (r.x1 + o.x0) / 2);
    } else if (o.x1 <= r.x0 + 1) {
      x0 = Math.max(x0, (r.x0 + o.x1) / 2);
    }
  }
  let y0 = 0;
  let y1 = pagina.alto;
  for (const otro of grupos) {
    if (otro === grupo || solapeHorizontal({ x0, x1 }, otro.rect) <= 0) {
      continue;
    }
    const o = otro.rect;
    if (o.y1 <= r.y0 + 1 && o.y1 > y0) {
      y0 = o.y1;
    }
    if (o.y0 >= r.y1 - 1 && o.y0 < y1) {
      y1 = o.y0;
    }
  }
  const centro = (r.y0 + r.y1) / 2;
  return {
    x0,
    x1,
    y0: Math.max(y0, centro - ALCANCE_ARRIBA * pagina.alto),
    y1: Math.min(y1, centro + ALCANCE_ABAJO * pagina.alto),
  };
}

/**
 * Plan de las fotos de una importación (D-64, DEC-09). Por cada página con
 * borradores: busca el ancla de cada uno y el texto de su ficha, agrupa las
 * variantes en fichas y calcula la zona donde buscar la foto. En una ficha, el
 * primer borrador (por posición) se recorta y los demás heredan su foto. Un
 * borrador sin ancla no tiene plan (no se le propone foto).
 */
export function planificarFotos(
  paginas: readonly PaginaTexto[],
  borradores: readonly BorradorParaFoto[],
): PlanFoto[] {
  const planes: PlanFoto[] = [];
  for (const pagina of paginas) {
    const deLaPagina = borradores
      .filter((b) => b.pagina === pagina.numero)
      .toSorted((a, b) => a.posicion - b.posicion || a.id.localeCompare(b.id));
    if (deLaPagina.length === 0) {
      continue;
    }
    const elementos: Elemento[] = [];
    for (const borrador of deLaPagina) {
      const ancla = anclaDe(borrador, pagina.bloques);
      if (ancla !== null) {
        elementos.push({ borrador, rect: cadenaDe(ancla, pagina.bloques) });
      }
    }
    const grupos = agrupar(elementos);
    for (const grupo of grupos) {
      const zona = zonaDe(grupo, grupos, pagina);
      const primero = grupo.miembros[0].borrador.id;
      for (const miembro of grupo.miembros) {
        planes.push({
          idBorrador: miembro.borrador.id,
          pagina: pagina.numero,
          anchoPagina: pagina.ancho,
          altoPagina: pagina.alto,
          zona,
          referencia: grupo.rect,
          heredaDe: miembro.borrador.id === primero ? null : primero,
        });
      }
    }
  }
  return planes;
}
