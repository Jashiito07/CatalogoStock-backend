import type { ZonaPagina } from './texto-pagina.js';

/**
 * REV2 (D-130, D-131): color de cada tono y recorte de la foto del producto, calculados de la imagen
 * de la página. TypeScript puro (sin canvas): recibe los píxeles RGBA ya decodificados.
 *
 * Color (prueba del 13-12 con el C12):
 * - si alrededor del texto del código el fondo es casi de un solo color (≥ 30 % de los píxeles en el
 *   mismo grupo), ese fondo es el tono (bases, polvos: el código va sobre la muestra);
 * - si no (labiales sobre fotos), el tono es el color más intenso del cuadro encima del texto, sin
 *   contar los colores generales de la página (piel, fondo).
 * Puede fallar: el Vendedor lo corrige en el panel (D-134).
 */

export interface PixelesPagina {
  readonly datos: Uint8ClampedArray | Uint8Array;
  readonly ancho: number;
  readonly alto: number;
}

interface Grupo {
  n: number;
  r: number;
  g: number;
  b: number;
}

/** Separa el producto de su opción: «Labial – Rosa» o «Brasier · Copa B · Talla M» (como la app). */
const SEPARADOR_OPCION = /\s+[–—-]\s+|\s+·\s+/;

export function nombreDelProducto(nombre: string): string {
  const separador = SEPARADOR_OPCION.exec(nombre);
  if (separador === null || separador.index === 0) return nombre;
  return nombre.slice(separador.index + separador[0].length).trim() === '' ? nombre : nombre.slice(0, separador.index).trim();
}

/** D-157: lo que va después del nombre del producto («Azul Oscur – Talla M»), o '' si no tiene. */
export function opcionDelNombre(nombre: string): string {
  const producto = nombreDelProducto(nombre);
  return producto === nombre ? '' : nombre.slice(producto.length).replace(SEPARADOR_OPCION, ' ').trim();
}

/** Solo los tonos, colores o tallas llevan muestra de color en la ficha. */
export function tieneOpcion(nombre: string): boolean {
  return nombreDelProducto(nombre) !== nombre;
}

const luminancia = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const saturacion = (g: Grupo) => {
  const mx = Math.max(g.r, g.g, g.b);
  const mn = Math.min(g.r, g.g, g.b);
  return mx === 0 ? 0 : (mx - mn) / mx;
};
const distancia = (a: Grupo, b: Grupo) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);

function caja(p: PixelesPagina, x0: number, y0: number, x1: number, y1: number) {
  const ix0 = Math.max(0, Math.floor((x0 / 100) * p.ancho));
  const iy0 = Math.max(0, Math.floor((y0 / 100) * p.alto));
  const ix1 = Math.min(p.ancho, Math.ceil((x1 / 100) * p.ancho));
  const iy1 = Math.min(p.alto, Math.ceil((y1 / 100) * p.alto));
  return { ix0, iy0, ix1, iy1 };
}

/** Agrupa los píxeles de la caja por color (cubetas de `bits` bits por canal) con su color medio. */
function agrupar(
  p: PixelesPagina,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  bits: number,
  filtro: (r: number, g: number, b: number) => boolean = () => true,
): { grupos: Grupo[]; total: number } {
  const { ix0, iy0, ix1, iy1 } = caja(p, x0, y0, x1, y1);
  const desplazar = 8 - bits;
  const cubetas = new Map<number, Grupo>();
  let total = 0;
  for (let y = iy0; y < iy1; y++) {
    for (let x = ix0; x < ix1; x++) {
      const i = (y * p.ancho + x) * 4;
      const r = p.datos[i] ?? 0;
      const g = p.datos[i + 1] ?? 0;
      const b = p.datos[i + 2] ?? 0;
      total++;
      if (!filtro(r, g, b)) continue;
      const clave = ((r >> desplazar) << (2 * bits)) | ((g >> desplazar) << bits) | (b >> desplazar);
      const grupo = cubetas.get(clave) ?? { n: 0, r: 0, g: 0, b: 0 };
      grupo.n++;
      grupo.r += r;
      grupo.g += g;
      grupo.b += b;
      cubetas.set(clave, grupo);
    }
  }
  const grupos = [...cubetas.values()].map((g) => ({ n: g.n, r: g.r / g.n, g: g.g / g.n, b: g.b / g.n }));
  return { grupos: grupos.toSorted((a, b) => b.n - a.n), total };
}

const aHex = (g: Grupo) =>
  '#' + [g.r, g.g, g.b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

/** Colores generales de la página (los 6 grupos más grandes): no cuentan como tono. */
export function coloresDePagina(p: PixelesPagina): readonly Grupo[] {
  return agrupar(p, 0, 0, 100, 100, 4).grupos.slice(0, 6);
}

export const UMBRAL_FONDO_UNIFORME = 0.3;

/** Color del tono impreso junto a la zona del código, `#rrggbb`, o `null` si no se encuentra. */
export function colorDeTono(p: PixelesPagina, zona: ZonaPagina, generales: readonly Grupo[]): string | null {
  if (p.ancho === 0 || p.alto === 0) return null;
  const mx = zona.ancho * 0.6;
  const my = zona.alto * 1.2;
  const alrededor = [zona.x - mx, zona.y - my, zona.x + zona.ancho + mx, zona.y + zona.alto + my] as const;
  const uniforme = agrupar(p, ...alrededor, 3);
  const fraccion = uniforme.total === 0 ? 0 : (uniforme.grupos[0]?.n ?? 0) / uniforme.total;
  if (fraccion >= UMBRAL_FONDO_UNIFORME) {
    const fondo = agrupar(p, ...alrededor, 4, (r, g, b) => {
      const l = luminancia(r, g, b);
      return l > 60 && l < 248;
    }).grupos[0];
    return fondo ? aHex(fondo) : null;
  }
  const encima = agrupar(p, zona.x - 1, zona.y - 8, zona.x + zona.ancho + 1, zona.y + zona.alto, 4, (r, g, b) => {
    const l = luminancia(r, g, b);
    return l > 35 && l < 245;
  });
  const candidatos = encima.grupos.filter(
    (g) => g.n > encima.total * 0.02 && !generales.some((f) => distancia(f, g) < 28),
  );
  const elegido = (candidatos.length > 0 ? candidatos : encima.grupos).toSorted(
    (a, b) => b.n * (0.2 + saturacion(b)) ** 2 - a.n * (0.2 + saturacion(a)) ** 2,
  )[0];
  return elegido ? aHex(elegido) : null;
}

const redondear = (v: number) => Math.round(v * 100) / 100;

/**
 * Recuadro sugerido para la foto del producto: centrado en las zonas de sus códigos y un poco hacia
 * arriba (la foto suele ir sobre el precio). El Vendedor lo ajusta en el panel (D-130).
 */
export function recorteSugerido(zona: ZonaPagina, ancho = 40, alto = 30): ZonaPagina {
  const cx = zona.x + zona.ancho / 2;
  const cy = zona.y + zona.alto / 2;
  const x = Math.min(Math.max(cx - ancho / 2, 0), 100 - ancho);
  const y = Math.min(Math.max(cy - alto * 0.7, 0), 100 - alto);
  return { x: redondear(x), y: redondear(y), ancho, alto };
}

/** Lo que ocupan juntas varias zonas. */
export function unirZonas(zonas: readonly ZonaPagina[]): ZonaPagina {
  const x = Math.min(...zonas.map((z) => z.x));
  const y = Math.min(...zonas.map((z) => z.y));
  return {
    x,
    y,
    ancho: Math.max(...zonas.map((z) => z.x + z.ancho)) - x,
    alto: Math.max(...zonas.map((z) => z.y + z.alto)) - y,
  };
}

/**
 * D-139: dónde va la foto del producto. En las páginas de catálogo el texto (títulos, precios,
 * descripciones) rodea a la foto, así que la foto es el **área grande sin texto** cercana a los
 * códigos del producto. Se divide la página en celdas, se marcan las que tienen texto (con un
 * pequeño margen) y se busca el rectángulo libre con mejor puntaje: grande y cerca de los códigos.
 * Funciona aunque el fondo sea otra foto (no mira los píxeles). Devuelve `null` si no hay un área
 * libre suficiente; el Vendedor corrige lo que quede mal en el panel (D-134).
 */
export function zonaSinTexto(
  textos: readonly ZonaPagina[],
  cerca: ZonaPagina,
  columnas = COLUMNAS_SIN_TEXTO,
  filas = FILAS_SIN_TEXTO,
): ZonaPagina | null {
  const ocupada = new Uint8Array(columnas * filas);
  for (const t of textos) {
    const c0 = Math.max(0, Math.floor((t.x / 100) * columnas) - 1);
    const c1 = Math.min(columnas - 1, Math.ceil(((t.x + t.ancho) / 100) * columnas));
    const f0 = Math.max(0, Math.floor((t.y / 100) * filas) - 1);
    const f1 = Math.min(filas - 1, Math.ceil(((t.y + t.alto) / 100) * filas));
    for (let f = f0; f <= f1; f++) for (let c = c0; c <= c1; c++) ocupada[f * columnas + c] = 1;
  }
  const cx = cerca.x + cerca.ancho / 2;
  const cy = cerca.y + cerca.alto / 2;
  const alturas: number[] = Array.from({ length: columnas }, () => 0);
  let mejor: { zona: ZonaPagina; puntaje: number } | null = null;
  // Rectángulos libres máximos por histograma: para cada fila, la altura libre de cada columna.
  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < columnas; c++) alturas[c] = ocupada[f * columnas + c] === 1 ? 0 : (alturas[c] ?? 0) + 1;
    for (let c0 = 0; c0 < columnas; c0++) {
      let alto = Infinity;
      for (let c1 = c0; c1 < columnas; c1++) {
        alto = Math.min(alto, alturas[c1] ?? 0);
        if (alto === 0) break;
        const zona = {
          x: (c0 / columnas) * 100,
          y: ((f - alto + 1) / filas) * 100,
          ancho: ((c1 - c0 + 1) / columnas) * 100,
          alto: (alto / filas) * 100,
        };
        if (zona.ancho < LADO_MINIMO_FOTO || zona.alto < LADO_MINIMO_FOTO) continue;
        const dx = Math.max(zona.x - cx, 0, cx - (zona.x + zona.ancho));
        const dy = Math.max(zona.y - cy, 0, cy - (zona.y + zona.alto));
        // Una foto es más bien compacta: una franja muy alargada vale menos.
        const forma = Math.min(zona.ancho, zona.alto * 1.4) / Math.max(zona.ancho, zona.alto * 1.4);
        const puntaje = (zona.ancho * zona.alto * Math.sqrt(forma)) / (1 + Math.hypot(dx, dy) / 6) ** 2;
        if (mejor === null || puntaje > mejor.puntaje) mejor = { zona, puntaje };
      }
    }
  }
  if (mejor === null) return null;
  const z = mejor.zona;
  return { x: redondear(z.x), y: redondear(z.y), ancho: redondear(z.ancho), alto: redondear(z.alto) };
}

/** Celdas de la búsqueda del área sin texto (proporción de una página vertical). */
export const COLUMNAS_SIN_TEXTO = 40;
export const FILAS_SIN_TEXTO = 56;
/** Un área libre más estrecha que esto (en %) no es una foto. */
export const LADO_MINIMO_FOTO = 12;

/**
 * D-139: recorte de la foto del producto cuyos códigos están en `zonaCodigos`, usando el texto de la
 * página; sin área libre, el recuadro junto al código de antes (`recorteSugerido`).
 */
export function recorteDeProducto(zonaCodigos: ZonaPagina, textos: readonly ZonaPagina[]): ZonaPagina {
  return zonaSinTexto(textos, zonaCodigos) ?? recorteSugerido(zonaCodigos);
}

/** Un texto más angosto que esto (en %) es una marca suelta: «1», «2», un símbolo. */
export const ANCHO_MARCA_SUELTA = 2;
/** Una línea más corta que esto (en %) y sin otro texto a menos de `DISTANCIA_TEXTO_VECINO` es suelta. */
export const ANCHO_LINEA_SUELTA = 10;
export const DISTANCIA_TEXTO_VECINO = 3;

/** Distancia entre dos zonas (0 si se tocan). */
const separacion = (a: ZonaPagina, b: ZonaPagina) =>
  Math.max(a.x - (b.x + b.ancho), b.x - (a.x + a.ancho), a.y - (b.y + b.alto), b.y - (a.y + a.alto), 0);

/**
 * D-158: en la foto de un SET «Elige 1 + 1» van los dos productos juntos, con marcas sueltas («1»,
 * «2») y lo impreso en los envases. Esos textos van **dentro** de la foto: se quitan para que no la
 * partan en pedazos (C13 p. 65: el recorte del delineador terminaba en la bolsa de regalo). Solo se
 * usa con los SET de combinación; el resto de las páginas sigue igual.
 */
export function textosFueraDeLaFoto(textos: readonly ZonaPagina[]): ZonaPagina[] {
  const reales = textos.filter((t) => t.ancho >= ANCHO_MARCA_SUELTA);
  return reales.filter(
    (t) => t.ancho >= ANCHO_LINEA_SUELTA || reales.some((o) => o !== t && separacion(t, o) < DISTANCIA_TEXTO_VECINO),
  );
}
