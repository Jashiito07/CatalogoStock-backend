import type { PixelesPagina } from './aspecto-revista.js';
import type { ZonaPagina } from './texto-pagina.js';

/**
 * D-172: dónde está en la página la foto de cada tono (la uña pintada, el labio, la gota de base)
 * para mostrarla en el círculo de la ficha. TypeScript puro: recibe los píxeles ya decodificados.
 *
 * La revista imprime los tonos de un producto en una cuadrícula: la foto va siempre en el mismo sitio
 * respecto de su código (al lado, arriba o abajo). Por eso no se busca tono por tono: se prueba el
 * mismo desplazamiento para todos y gana aquel en que los tonos se distinguen más entre sí, cada uno
 * es parejo por dentro, no hay letras encima y está cerca de su código.
 */

export interface TonoEnPagina {
  readonly clave: string;
  readonly zona: ZonaPagina;
}

export interface MuestraDeTono {
  readonly zona: ZonaPagina;
  /** Color medio del centro de la muestra, `#rrggbb`. */
  readonly color: string;
}

/** Ancho del cuadro que se compara y del que se muestra, en % del ancho de la página. */
const LADOS_BUSQUEDA = [5, 3.6] as const;
const LADO_MUESTRA = 7.5;
const ALCANCE = 13;
const PASO = 0.7;
/** Con menos diferencia media entre los tonos no hay una muestra clara: se queda el color. */
const SEPARACION_MINIMA = 18;
const COLOR_REPETIDO = 5;
/** Tope por par: que la mitad caiga en el fondo blanco no cuenta como «se distinguen mucho». */
const DIFERENCIA_MAXIMA = 110;
const COLOR_FONDO = 7;
/** Tonos casi sin color (letras sobre papel blanco): no es una muestra. */
const CROMA_MINIMO = 12;
const MISMA_FILA = 1.5;
const BAJO_LINEA = 0.9;
const ANCHO_REDUCIDO = 360;

interface Resumen {
  readonly media: readonly [number, number, number];
  readonly desviacion: number;
}

/** Sumas acumuladas de la página reducida: la media y la variación de un cuadro salen al instante. */
class SumasPagina {
  private readonly columnas: number;
  private readonly filas: number;
  private readonly sumas: readonly Float64Array[];

  constructor(p: PixelesPagina) {
    const salto = Math.max(1, Math.floor(p.ancho / ANCHO_REDUCIDO));
    this.columnas = Math.floor(p.ancho / salto);
    this.filas = Math.floor(p.alto / salto);
    const paso = this.columnas + 1;
    const sumas = Array.from({ length: 6 }, () => new Float64Array(paso * (this.filas + 1)));
    for (let f = 0; f < this.filas; f++) {
      for (let c = 0; c < this.columnas; c++) {
        const i = (f * salto * p.ancho + c * salto) * 4;
        for (let canal = 0; canal < 3; canal++) {
          const v = p.datos[i + canal] ?? 0;
          this.acumular(sumas[canal], paso, f, c, v);
          this.acumular(sumas[canal + 3], paso, f, c, v * v);
        }
      }
    }
    this.sumas = sumas;
  }

  private acumular(s: Float64Array | undefined, paso: number, f: number, c: number, v: number): void {
    if (s === undefined) return;
    const i = (f + 1) * paso + c + 1;
    s[i] = v + (s[i - 1] ?? 0) + (s[i - paso] ?? 0) - (s[i - paso - 1] ?? 0);
  }

  /** El color que más se repite en la página: su fondo. */
  colorDeFondo(): Resumen {
    const cubetas = new Map<number, { n: number; media: [number, number, number] }>();
    for (let y = 0; y + 1 < 100; y += 1) {
      for (let x = 0; x + 1 < 100; x += 1) {
        const media = this.resumen({ x, y, ancho: 1, alto: 1 })?.media;
        if (media === undefined) continue;
        const clave = media.reduce((k, v) => k * 16 + Math.floor(v / 16), 0);
        const c = cubetas.get(clave) ?? { n: 0, media: [0, 0, 0] };
        cubetas.set(clave, { n: c.n + 1, media: [c.media[0] + media[0], c.media[1] + media[1], c.media[2] + media[2]] });
      }
    }
    let mayor = { n: 1, media: [0, 0, 0] as [number, number, number] };
    for (const c of cubetas.values()) if (c.n > mayor.n) mayor = c;
    return { media: [mayor.media[0] / mayor.n, mayor.media[1] / mayor.n, mayor.media[2] / mayor.n], desviacion: 0 };
  }

  resumen(z: ZonaPagina): Resumen | null {
    const x0 = Math.round((z.x / 100) * this.columnas);
    const y0 = Math.round((z.y / 100) * this.filas);
    const x1 = Math.round(((z.x + z.ancho) / 100) * this.columnas);
    const y1 = Math.round(((z.y + z.alto) / 100) * this.filas);
    if (x0 < 0 || y0 < 0 || x1 > this.columnas || y1 > this.filas || x1 <= x0 || y1 <= y0) return null;
    const paso = this.columnas + 1;
    const n = (x1 - x0) * (y1 - y0);
    const total = (s: Float64Array | undefined) =>
      ((s?.[y1 * paso + x1] ?? 0) - (s?.[y0 * paso + x1] ?? 0) - (s?.[y1 * paso + x0] ?? 0) + (s?.[y0 * paso + x0] ?? 0)) / n;
    const media = [total(this.sumas[0]), total(this.sumas[1]), total(this.sumas[2])] as const;
    const varianza = media.reduce((suma, m, i) => suma + Math.max(0, total(this.sumas[i + 3]) - m * m), 0);
    return { media, desviacion: Math.sqrt(varianza) };
  }
}

const distanciaColor = (a: Resumen, b: Resumen) =>
  Math.hypot(a.media[0] - b.media[0], a.media[1] - b.media[1], a.media[2] - b.media[2]);

/** Diferencia media entre todos los pares de tonos. */
function separacionMedia(tonos: readonly Resumen[]): number {
  let suma = 0;
  let pares = 0;
  tonos.forEach((a, i) => {
    for (const b of tonos.slice(i + 1)) {
      suma += Math.min(DIFERENCIA_MAXIMA, distanciaColor(a, b));
      pares++;
    }
  });
  return pares === 0 ? 0 : suma / pares;
}

/** Qué parte de los tonos es casi igual a otro: señal de que el cuadro cayó en el fondo de la página. */
function fraccionRepetida(tonos: readonly Resumen[]): number {
  const repetidos = tonos.filter((a) => tonos.some((b) => b !== a && distanciaColor(a, b) < COLOR_REPETIDO));
  return repetidos.length / tonos.length;
}

/** Cuánto color tiene (0 en grises y blancos). */
const croma = (r: Resumen) => Math.max(...r.media) - Math.min(...r.media);

/**
 * El color parece piel (y no un labio o un esmalte): más amarillo que rosado. Junto a una uña o un
 * labio siempre hay piel, que también cambia un poco de foto en foto. En las bases y polvos todos los
 * sitios parecen piel, así que no cambia cuál gana.
 */
function parecePiel({ media: [r, g, b] }: Resumen): boolean {
  return r > 90 && r > g && g > b && r - b > 30 && g - b > 0.35 * (r - g);
}

/** Distancia de un punto a una zona, en % del ancho de la página (0 si está dentro). */
function hasta(x: number, y: number, z: ZonaPagina, proporcion: number): number {
  const dx = Math.max(z.x - x, 0, x - (z.x + z.ancho));
  const dy = Math.max(z.y - y, 0, y - (z.y + z.alto)) / proporcion;
  return Math.hypot(dx, dy);
}

function fraccionTapada(z: ZonaPagina, textos: readonly ZonaPagina[]): number {
  let tapado = 0;
  for (const t of textos) {
    const ancho = Math.min(z.x + z.ancho, t.x + t.ancho) - Math.max(z.x, t.x);
    const alto = Math.min(z.y + z.alto, t.y + t.alto) - Math.max(z.y, t.y);
    if (ancho > 0 && alto > 0) tapado += ancho * alto;
  }
  return Math.min(1, tapado / (z.ancho * z.alto));
}

const aHex = (media: readonly number[]) =>
  '#' + media.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

const redondear = (v: number) => Math.round(v * 100) / 100;

function mediana(valores: readonly number[]): number {
  const orden = valores.toSorted((a, b) => a - b);
  return orden[Math.floor(orden.length / 2)] ?? 0;
}

/**
 * La muestra de cada tono de un producto, por su `clave`. Vacío si son menos de dos tonos o si no hay
 * un sitio donde de verdad se distingan (por ejemplo, códigos unidos a la foto con una línea).
 */
export function muestrasDeTonos(
  p: PixelesPagina,
  tonos: readonly TonoEnPagina[],
  textos: readonly ZonaPagina[],
): Map<string, MuestraDeTono> {
  if (tonos.length < 2 || p.ancho === 0 || p.alto === 0) return new Map();
  // % de alto que mide lo mismo que 1 % de ancho: los cuadros se ven cuadrados en la página.
  const proporcion = p.ancho / p.alto;
  const sumas = new SumasPagina(p);
  // Un código que se llevó también el título del producto tiene una zona enorme: se usa el tamaño usual.
  const altoUsual = mediana(tonos.map((t) => t.zona.alto));
  const anchoUsual = mediana(tonos.map((t) => t.zona.ancho));
  const zonas = tonos.map(({ zona: z }): ZonaPagina => {
    if (z.alto <= altoUsual * 2 && z.ancho <= anchoUsual * 2) return z;
    const dentro = textos.filter(
      (o) => o.x < z.x + z.ancho && o.x + o.ancho > z.x && o.y + o.alto / 2 > z.y && o.y + o.alto / 2 < z.y + z.alto + 1,
    );
    const ultima = dentro.toSorted((a, b) => b.y - a.y)[0];
    const linea = ultima ?? { x: z.x, y: z.y + z.alto - altoUsual, ancho: anchoUsual, alto: altoUsual };
    return { x: linea.x, y: linea.y + linea.alto - altoUsual, ancho: linea.ancho, alto: altoUsual };
  });
  const fondo = sumas.colorDeFondo();
  // En una fila de tonos el código va a la izquierda de su cuadro: lo que está antes suele ser del tono anterior.
  const enFila = zonas.map((z) => zonas.some((o) => o !== z && Math.abs(o.y + o.alto - z.y - z.alto) < MISMA_FILA));
  // La caja de una línea termina en su base: las letras que bajan quedan fuera, por eso se alarga.
  const letras = textos.map((o) => ({ ...o, alto: o.alto + BAJO_LINEA }));

  let mejor: { puntaje: number; centros: { x: number; y: number }[]; resumenes: Resumen[] } | null = null;
  for (const anclaX of [0, 0.5]) {
    for (const lado of LADOS_BUSQUEDA) {
      const alto = lado * proporcion;
      for (let dy = -ALCANCE; dy <= ALCANCE; dy += PASO) {
        for (let dx = -ALCANCE; dx <= ALCANCE; dx += PASO) {
          const centros = zonas.map((z) => ({ x: z.x + z.ancho * anclaX + dx, y: z.y + z.alto / 2 + dy * proporcion }));
          const resumenes: Resumen[] = [];
          let lejos = 0;
          let tapado = 0;
          let dudoso = 0;
          let antes = 0;
          for (const [i, centro] of centros.entries()) {
            const propia = zonas[i];
            if (propia === undefined) break;
            const cuadro = { x: centro.x - lado / 2, y: centro.y - alto / 2, ancho: lado, alto };
            if (enFila[i] === true && centro.x < propia.x - 1) antes++;
            const resumen = sumas.resumen(cuadro);
            const d = hasta(centro.x, centro.y, propia, proporcion);
            // La muestra nunca es el fondo de la página.
            if (resumen !== null && distanciaColor(resumen, fondo) < COLOR_FONDO) break;
            // La foto es de este código solo si ningún otro la tiene más cerca.
            const otra = Math.min(...zonas.map((o) => (o === propia ? Infinity : hasta(centro.x, centro.y, o, proporcion))));
            if (resumen === null || otra < d) break;
            dudoso += d / otra;
            resumenes.push(resumen);
            lejos += d;
            tapado += fraccionTapada(
              { x: centro.x - LADO_MUESTRA / 2, y: centro.y - (LADO_MUESTRA * proporcion) / 2, ancho: LADO_MUESTRA, alto: LADO_MUESTRA * proporcion },
              letras,
            );
          }
          if (resumenes.length < tonos.length) continue;
          const separacion = separacionMedia(resumenes);
          if (separacion < SEPARACION_MINIMA) continue;
          const n = tonos.length;
          const desviacion = resumenes.reduce((s, r) => s + r.desviacion, 0) / n;
          const color = resumenes.reduce((s, r) => s + croma(r), 0) / n;
          if (color < CROMA_MINIMO) continue;
          const piel = resumenes.filter(parecePiel).length / n;
          const puntaje =
            separacion +
            0.6 * color -
            0.6 * desviacion -
            80 * fraccionRepetida(resumenes) -
            (100 * tapado) / n -
            (3 * lejos) / n -
            (40 * dudoso) / n -
            60 * piel -
            (35 * antes) / n +
            lado * 1.5;
          // Con solo dos tonos cualquier par de manchas «se distingue»: se exige que sean parejas y estén pegadas.
          if (n === 2 && (desviacion > 12 || lejos / n > 2.5)) continue;
          if (mejor === null || puntaje > mejor.puntaje) mejor = { puntaje, centros, resumenes };
        }
      }
    }
  }
  if (mejor === null) return new Map();

  const { centros, resumenes } = mejor;
  // El círculo se ve un poco más amplio que el cuadro comparado, sin entrar en el tono de al lado.
  let lado = LADO_MUESTRA;
  centros.forEach((a, i) => {
    for (const b of centros.slice(i + 1)) {
      lado = Math.min(lado, 0.95 * Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y) / proporcion));
    }
  });
  lado = Math.max(lado, LADOS_BUSQUEDA[1]);
  const alto = lado * proporcion;
  return new Map(
    tonos.flatMap(({ clave }, i) => {
      const centro = centros[i];
      const resumen = resumenes[i];
      if (centro === undefined || resumen === undefined) return [];
      const zona = {
        x: redondear(Math.min(100 - lado, Math.max(0, centro.x - lado / 2))),
        y: redondear(Math.min(100 - alto, Math.max(0, centro.y - alto / 2))),
        ancho: redondear(lado),
        alto: redondear(alto),
      };
      return [[clave, { zona, color: aHex(resumen.media) }] as const];
    }),
  );
}
