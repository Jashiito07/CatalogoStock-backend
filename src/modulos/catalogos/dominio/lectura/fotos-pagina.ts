import type { PixelesPagina } from './aspecto-revista.js';
import type { ZonaPagina } from './texto-pagina.js';

/**
 * D-160: dónde están las fotos de una página, mirando la imagen (no solo el texto, D-139).
 *
 * 1. La página se reduce a una cuadrícula pequeña (rápido) y se marca lo «claro» (fondo blanco o
 *    crema) y lo que es texto (zonas que dio el PDF).
 * 2. Corte XY: se parte la página por las franjas claras que la cruzan de lado a lado (los
 *    márgenes entre fotos y bloques de texto), una y otra vez. Así cada foto queda en su hoja
 *    (C13 p. 3: labial | Te Deseo | lociones | caja y bolsa).
 * 3. Una hoja es foto si tiene bastante contenido (no claro o con textura) y poco texto.
 * 4. Cada producto va a la foto más cercana a su texto; si varios comparten una foto, se reparte
 *    por las columnas (o filas) con menos contenido, en el orden en que están impresos sus códigos
 *    (C13 p. 82: cuatro productos en una foto).
 *
 * Una página que es toda una foto (fondo a sangre) no se puede partir así: devuelve nada y queda
 * el recorte por texto (D-139). TypeScript puro. El Vendedor corrige lo que quede mal (D-160).
 */

/** Ancho de la cuadrícula de trabajo (la página se reduce a esto). */
const ANCHO_TRABAJO = 350;
/** Una franja clara de al menos este ancho (en celdas) separa dos bloques. */
const FRANJA_MINIMA = 2;
/** Una línea es «clara» si menos de esta fracción de sus celdas tiene contenido. */
const LLENO_MAXIMO_FRANJA = 0.02;
/** Una foto ocupa al menos esto de la página. */
const AREA_MINIMA_FOTO = 0.012;
/** Más que esto de la página es una página toda foto: no sirve para ubicar productos. */
const AREA_MAXIMA_FOTO = 0.45;
/** Una foto tiene al menos esta fracción de contenido y como mucho esta de texto. */
const CONTENIDO_MINIMO = 0.08;
const TEXTO_MAXIMO = 0.2;
/** Al repartir por las marcas, las distancias de arriba abajo pesan menos (el producto va sobre su marca). */
const PESO_VERTICAL_MARCA = 0.25;
/** Una marca más arriba que esto (en celdas) de una parte de la foto no es de esa parte. */
const TOLERANCIA_MARCA_ARRIBA = 4;
/** Más lejos que esto (en % de la página) del texto del producto, la foto no es suya. */
const DISTANCIA_MAXIMA = 22;

interface Mapa {
  readonly ancho: number;
  readonly alto: number;
  /** 1 = contenido (no claro, o con textura), fuera del texto. */
  readonly contenido: Uint8Array;
  readonly texto: Uint8Array;
}

interface Hoja {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function mapaDe(pixeles: PixelesPagina, textos: readonly ZonaPagina[]): Mapa {
  const ancho = Math.min(ANCHO_TRABAJO, pixeles.ancho);
  const alto = Math.max(1, Math.round((pixeles.alto * ancho) / pixeles.ancho));
  const contenido = new Uint8Array(ancho * alto);
  const texto = new Uint8Array(ancho * alto);
  const luz = (px: number, py: number) => {
    const i = (py * pixeles.ancho + px) * 4;
    const r = pixeles.datos[i];
    const g = pixeles.datos[i + 1];
    const b = pixeles.datos[i + 2];
    return { r, g, b, l: 0.3 * r + 0.59 * g + 0.11 * b };
  };
  for (let y = 0; y < alto; y++) {
    const py = Math.min(pixeles.alto - 1, Math.floor(((y + 0.5) * pixeles.alto) / alto));
    const pyAbajo = Math.min(pixeles.alto - 1, py + 2);
    for (let x = 0; x < ancho; x++) {
      const px = Math.min(pixeles.ancho - 1, Math.floor(((x + 0.5) * pixeles.ancho) / ancho));
      const { r, g, b, l } = luz(px, py);
      const mx = Math.max(r, g, b);
      const claro = mx > 225 && mx - Math.min(r, g, b) < 30;
      // Textura: un producto blanco sobre fondo blanco igual tiene bordes y sombras.
      const vecino = luz(Math.min(pixeles.ancho - 1, px + 2), pyAbajo);
      contenido[y * ancho + x] = !claro || Math.abs(vecino.l - l) > 18 ? 1 : 0;
    }
  }
  for (const t of textos) {
    const x0 = Math.max(0, Math.floor((t.x / 100) * ancho));
    const x1 = Math.min(ancho, Math.ceil(((t.x + t.ancho) / 100) * ancho));
    const y0 = Math.max(0, Math.floor((t.y / 100) * alto));
    const y1 = Math.min(alto, Math.ceil(((t.y + t.alto) / 100) * alto));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        texto[y * ancho + x] = 1;
        contenido[y * ancho + x] = 0;
      }
    }
  }
  return { ancho, alto, contenido, texto };
}

/** La franja clara más ancha que cruza toda la hoja, vertical u horizontal; `null` si no hay. */
function franjaClara(m: Mapa, h: Hoja, vertical: boolean): { a: number; b: number } | null {
  const largo = vertical ? h.x1 - h.x0 : h.y1 - h.y0;
  const cruce = vertical ? h.y1 - h.y0 : h.x1 - h.x0;
  let mejor: { a: number; b: number } | null = null;
  let inicio = -1;
  for (let k = 0; k <= largo; k++) {
    let libre = false;
    if (k < largo) {
      let lleno = 0;
      for (let j = 0; j < cruce; j++) {
        const x = vertical ? h.x0 + k : h.x0 + j;
        const y = vertical ? h.y0 + j : h.y0 + k;
        lleno += m.contenido[y * m.ancho + x];
      }
      libre = lleno / Math.max(1, cruce) < LLENO_MAXIMO_FRANJA;
    }
    if (libre && inicio < 0) inicio = k;
    if (!libre && inicio >= 0) {
      // Solo cuenta si separa algo: no toca los bordes de la hoja.
      if (inicio > 0 && k < largo && k - inicio >= FRANJA_MINIMA && (mejor === null || k - inicio > mejor.b - mejor.a)) {
        mejor = { a: inicio, b: k };
      }
      inicio = -1;
    }
  }
  return mejor;
}

function cortar(m: Mapa, h: Hoja, profundidad: number, hojas: Hoja[]): void {
  if (profundidad > 10 || h.x1 - h.x0 < m.ancho * 0.06 || h.y1 - h.y0 < m.alto * 0.04) {
    hojas.push(h);
    return;
  }
  const v = franjaClara(m, h, true);
  const hz = franjaClara(m, h, false);
  const anchoV = v === null ? 0 : v.b - v.a;
  const anchoH = hz === null ? 0 : hz.b - hz.a;
  if (v !== null && anchoV >= anchoH) {
    cortar(m, { ...h, x1: h.x0 + v.a }, profundidad + 1, hojas);
    cortar(m, { ...h, x0: h.x0 + v.b }, profundidad + 1, hojas);
  } else if (hz !== null) {
    cortar(m, { ...h, y1: h.y0 + hz.a }, profundidad + 1, hojas);
    cortar(m, { ...h, y0: h.y0 + hz.b }, profundidad + 1, hojas);
  } else {
    hojas.push(h);
  }
}

/** Lo que ocupa el contenido dentro de la hoja (sin márgenes claros); `null` si está vacía. */
function ajustar(m: Mapa, h: Hoja): Hoja | null {
  let x0 = h.x1;
  let y0 = h.y1;
  let x1 = h.x0;
  let y1 = h.y0;
  for (let y = h.y0; y < h.y1; y++) {
    for (let x = h.x0; x < h.x1; x++) {
      if (m.contenido[y * m.ancho + x] === 1) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x + 1);
        y1 = Math.max(y1, y + 1);
      }
    }
  }
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}

const r = (v: number) => Math.round(v * 100) / 100;

function aZona(m: Mapa, h: Hoja): ZonaPagina {
  return {
    x: r((h.x0 / m.ancho) * 100),
    y: r((h.y0 / m.alto) * 100),
    ancho: r(((h.x1 - h.x0) / m.ancho) * 100),
    alto: r(((h.y1 - h.y0) / m.alto) * 100),
  };
}

function fotosDelMapa(m: Mapa): Hoja[] {
  const hojas: Hoja[] = [];
  cortar(m, { x0: 0, y0: 0, x1: m.ancho, y1: m.alto }, 0, hojas);
  const total = m.ancho * m.alto;
  const fotos: Hoja[] = [];
  for (const hojaEntera of hojas) {
    // Sin sus márgenes claros: una foto con mucho blanco alrededor no es una página toda foto.
    const hoja = ajustar(m, hojaEntera);
    if (hoja === null) continue;
    let celdas = 0;
    let lleno = 0;
    let texto = 0;
    for (let y = hoja.y0; y < hoja.y1; y++) {
      for (let x = hoja.x0; x < hoja.x1; x++) {
        celdas++;
        lleno += m.contenido[y * m.ancho + x];
        texto += m.texto[y * m.ancho + x];
      }
    }
    const area = celdas / total;
    if (area < AREA_MINIMA_FOTO || area > AREA_MAXIMA_FOTO) continue;
    if (lleno / celdas < CONTENIDO_MINIMO || texto / celdas > TEXTO_MAXIMO) continue;
    fotos.push(hoja);
  }
  return fotos;
}

/** D-160: las fotos de la página, en % (vacío si la página es toda una foto o no tiene). */
export function fotosDePagina(pixeles: PixelesPagina, textos: readonly ZonaPagina[]): ZonaPagina[] {
  const m = mapaDe(pixeles, textos);
  return fotosDelMapa(m).map((h) => aZona(m, h));
}

/** Distancia (en % de la página) entre dos rectángulos; 0 si se tocan. */
function distancia(a: ZonaPagina, b: ZonaPagina): number {
  const dx = Math.max(0, a.x - (b.x + b.ancho), b.x - (a.x + a.ancho));
  const dy = Math.max(0, a.y - (b.y + b.alto), b.y - (a.y + a.alto));
  return Math.hypot(dx, dy);
}

/**
 * Parte una foto en `n` pedazos a lo largo (columnas si es más ancha, filas si es más alta), por las
 * líneas con menos contenido cerca de cada corte parejo.
 */
interface Reparto {
  readonly pedazos: Hoja[];
  /** Qué tan vacías son las líneas de corte (0 = cortes por huecos limpios; 1 = por el medio). */
  readonly calidad: number;
  readonly vertical: boolean;
}

/**
 * Parte la foto en `n` por el lado donde hay huecos más limpios entre los productos (C13 p. 3: las
 * tres lociones están una al lado de la otra aunque la foto sea más alta que ancha).
 */
function repartir(m: Mapa, h: Hoja, n: number): Reparto {
  const columnas = repartirEn(m, h, n, true);
  const filas = repartirEn(m, h, n, false);
  return columnas.calidad <= filas.calidad ? columnas : filas;
}

function repartirEn(m: Mapa, h: Hoja, n: number, vertical: boolean): Reparto {
  if (n <= 1) return { pedazos: [h], calidad: 0, vertical };
  const largo = vertical ? h.x1 - h.x0 : h.y1 - h.y0;
  const cruce = vertical ? h.y1 - h.y0 : h.x1 - h.x0;
  const densidad: number[] = [];
  for (let k = 0; k < largo; k++) {
    let lleno = 0;
    for (let j = 0; j < cruce; j++) {
      const x = vertical ? h.x0 + k : h.x0 + j;
      const y = vertical ? h.y0 + j : h.y0 + k;
      lleno += m.contenido[y * m.ancho + x];
    }
    densidad.push(lleno);
  }
  const cortes: number[] = [];
  for (let i = 1; i < n; i++) {
    const parejo = Math.round((largo * i) / n);
    const margen = Math.max(1, Math.round(largo / (n * 3)));
    let mejor = parejo;
    for (let k = Math.max(1, parejo - margen); k <= Math.min(largo - 1, parejo + margen); k++) {
      if (densidad[k] < densidad[mejor]) mejor = k;
    }
    cortes.push(mejor);
  }
  const media = densidad.reduce((a, b) => a + b, 0) / Math.max(1, densidad.length);
  const calidad = media === 0 ? 1 : cortes.reduce((a, k) => a + densidad[k], 0) / cortes.length / media;
  const bordes = [0, ...cortes, largo];
  const pedazos = bordes.slice(0, -1).map((a, i) => {
    const b = bordes[i + 1];
    const pedazo = vertical ? { ...h, x0: h.x0 + a, x1: h.x0 + b } : { ...h, y0: h.y0 + a, y1: h.y0 + b };
    return ajustar(m, pedazo) ?? pedazo;
  });
  return { pedazos, calidad, vertical };
}

/** Un producto de la página: su clave y dónde está impreso su texto (código y nombre). */
export interface ProductoEnPagina {
  readonly clave: string;
  readonly zona: ZonaPagina;
  /**
   * Dónde está, sobre la foto, la marca con su número («2» junto al tubo de «2. Hidratante…»), en %
   * de la página; así se sabe qué parte de una foto compartida es suya.
   */
  readonly marca?: { readonly x: number; readonly y: number };
}

/** Reparte el contenido de la foto: cada celda va al producto de la marca más cercana. */
function repartirPorMarcas(m: Mapa, foto: Hoja, productos: readonly ProductoEnPagina[]): Map<string, Hoja> {
  const marcas = productos.map((p) => ({
    clave: p.clave,
    x: ((p.marca?.x ?? 0) / 100) * m.ancho,
    y: ((p.marca?.y ?? 0) / 100) * m.alto,
  }));
  const cajas = new Map<string, Hoja>();
  for (let y = foto.y0; y < foto.y1; y++) {
    for (let x = foto.x0; x < foto.x1; x++) {
      if (m.contenido[y * m.ancho + x] !== 1) continue;
      // El producto va encima de su número: solo cuentan las marcas que están debajo (o a la par).
      const debajo = marcas.filter((marca) => marca.y >= y - TOLERANCIA_MARCA_ARRIBA);
      const posibles = debajo.length > 0 ? debajo : marcas;
      let mejor = posibles[0];
      let menor = Infinity;
      for (const marca of posibles) {
        const d = Math.hypot(x - marca.x, (y - marca.y) * PESO_VERTICAL_MARCA);
        if (d < menor) {
          menor = d;
          mejor = marca;
        }
      }
      const caja = cajas.get(mejor.clave);
      if (caja === undefined) cajas.set(mejor.clave, { x0: x, y0: y, x1: x + 1, y1: y + 1 });
      else {
        caja.x0 = Math.min(caja.x0, x);
        caja.y0 = Math.min(caja.y0, y);
        caja.x1 = Math.max(caja.x1, x + 1);
        caja.y1 = Math.max(caja.y1, y + 1);
      }
    }
  }
  return cajas;
}

/**
 * D-160: el recorte (foto) de cada producto de la página según la imagen. Los productos sin una
 * foto cercana no salen en el resultado (se queda el recorte de antes).
 */
export function recortesPorFoto(
  pixeles: PixelesPagina,
  textos: readonly ZonaPagina[],
  productos: readonly ProductoEnPagina[],
): Map<string, ZonaPagina> {
  const resultado = new Map<string, ZonaPagina>();
  if (productos.length === 0) return resultado;
  const m = mapaDe(pixeles, textos);
  const fotos = fotosDelMapa(m);
  if (fotos.length === 0) return resultado;
  const zonasFoto = fotos.map((f) => aZona(m, f));
  const porFoto = new Map<number, ProductoEnPagina[]>();
  for (const producto of productos) {
    let elegida = -1;
    let menor = DISTANCIA_MAXIMA;
    // Con marca, la foto es la que tiene su número; si no, la más cercana a su texto.
    const referencia = producto.marca ? { x: producto.marca.x, y: producto.marca.y, ancho: 0, alto: 0 } : producto.zona;
    zonasFoto.forEach((zona, i) => {
      const d = distancia(referencia, zona);
      if (d < menor || (d === menor && elegida >= 0 && zona.ancho * zona.alto > zonasFoto[elegida].ancho * zonasFoto[elegida].alto)) {
        menor = d;
        elegida = i;
      }
    });
    if (elegida >= 0) porFoto.set(elegida, [...(porFoto.get(elegida) ?? []), producto]);
  }
  for (const [indice, suyos] of porFoto) {
    const foto = fotos[indice];
    if (suyos.length > 1 && suyos.every((p) => p.marca !== undefined)) {
      for (const [clave, caja] of repartirPorMarcas(m, foto, suyos)) resultado.set(clave, aZona(m, caja));
      continue;
    }
    const { pedazos, vertical } = repartir(m, foto, suyos.length);
    // En el orden en que están impresos sus textos: de izquierda a derecha si los textos van en
    // fila, o de arriba abajo si van en columna (una lista de códigos).
    const enFila = suyos.some((a) => suyos.some((b) => Math.abs(a.zona.x - b.zona.x) > 10));
    const ordenados = suyos.toSorted((a, b) =>
      enFila ? a.zona.x - b.zona.x || a.zona.y - b.zona.y : a.zona.y - b.zona.y || a.zona.x - b.zona.x,
    );
    void vertical;
    ordenados.forEach((producto, i) => resultado.set(producto.clave, aZona(m, pedazos[i])));
  }
  return resultado;
}

