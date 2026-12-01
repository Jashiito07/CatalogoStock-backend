/**
 * Detección del objeto de una foto dentro de la imagen de una página (D-64).
 * Funciones puras sobre arreglos de píxeles (sin canvas ni pdfjs), para
 * poder probarlas con imágenes sintéticas. Trabajan sobre una copia reducida
 * de la página (`ESCALA_REDUCCION`): cada «celda» son 4 × 4 píxeles.
 *
 * Idea: un producto fotografiado se distingue del fondo liso del catálogo.
 * Un píxel es «saliente» si difiere mucho del promedio de su vecindario; las
 * zonas salientes conexas son los objetos, y la foto de una ficha es el
 * objeto más grande y cercano a su texto, junto con los que lo tocan.
 */

/** Rectángulo en celdas (o en píxeles, según quién lo use). */
export interface Caja {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Objeto encontrado: su caja en celdas y cuántas celdas salientes tiene. */
export interface Objeto extends Caja {
  area: number;
}

/** Cuánto se reduce la imagen de la página antes de buscar objetos. */
export const ESCALA_REDUCCION = 4;
/** Radio (celdas) del vecindario con el que se compara cada píxel. */
export const RADIO_SALIENCIA = 10;
/** Diferencia mínima (suma de los 3 canales) con el promedio del vecindario. */
export const UMBRAL_SALIENCIA = 45;
/** Un objeto más chico que esto (celdas) es ruido. */
export const AREA_MINIMA_OBJETO = 60;
/** Distancia (celdas) a la que el peso de un objeto cae a 1/e. */
export const ESCALA_DISTANCIA = 60;
/** Objetos a menos de esto (celdas) del elegido forman parte de la misma foto. */
export const DISTANCIA_UNION = 10;
/** Margen alrededor del objeto al recortar (fracción de su tamaño). */
export const MARGEN_RECORTE = 0.06;

// ── Calidad del recorte (P-032): mejor sin foto que una foto equivocada ──────

/** Un recorte con un lado menor que esto (píxeles de salida) se descarta. */
export const LADO_MINIMO_FOTO = 120;
/** Un recorte más alargado que esto (lado mayor / lado menor) se descarta. */
export const PROPORCION_MAXIMA_FOTO = 4;
/** Lado de la muestra reducida (bloques) con la que se mide la variación gruesa. */
export const LADO_MUESTRA_VARIACION = 16;
/**
 * Variación gruesa mínima (desviación típica media de los 3 canales en la
 * muestra de 16 × 16). Por debajo, el recorte es solo fondo o escarcha. Con
 * el C12 real, este umbral descarta las 5 texturas y no descarta ninguna foto
 * de producto (la más baja que se conserva es un collar sobre fondo liso).
 */
export const VARIACION_MINIMA_FOTO = 7;

/**
 * Máscara de saliencia de una imagen RGBA (`w × h`): 1 si la suma de las
 * diferencias de cada canal con el promedio de su vecindario (caja de radio
 * `RADIO_SALIENCIA`, con imagen integral) supera `UMBRAL_SALIENCIA`.
 */
export function saliencia(
  rgba: ArrayLike<number>,
  w: number,
  h: number,
): Uint8Array {
  const r = RADIO_SALIENCIA;
  const ancho = w + 1;
  const integrales = [0, 1, 2].map(() => new Float64Array(ancho * (h + 1)));
  for (let c = 0; c < 3; c++) {
    const integral = integrales[c];
    for (let y = 0; y < h; y++) {
      let fila = 0;
      for (let x = 0; x < w; x++) {
        fila += rgba[(y * w + x) * 4 + c];
        integral[(y + 1) * ancho + x + 1] = integral[y * ancho + x + 1] + fila;
      }
    }
  }
  const mascara = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const n = (x1 - x0) * (y1 - y0);
      let diferencia = 0;
      for (let c = 0; c < 3; c++) {
        const integral = integrales[c];
        const suma =
          integral[y1 * ancho + x1] -
          integral[y0 * ancho + x1] -
          integral[y1 * ancho + x0] +
          integral[y0 * ancho + x0];
        diferencia += Math.abs(rgba[(y * w + x) * 4 + c] - suma / n);
      }
      if (diferencia > UMBRAL_SALIENCIA) {
        mascara[y * w + x] = 1;
      }
    }
  }
  return mascara;
}

/** Dilata la máscara una celda en las 8 direcciones (une bordes que casi se tocan). */
export function dilatar(mascara: Uint8Array, w: number, h: number): Uint8Array {
  const salida = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mascara[y * w + x] === 0) {
        continue;
      }
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h) {
            salida[yy * w + xx] = 1;
          }
        }
      }
    }
  }
  return salida;
}

/** Distancia entre dos cajas (0 si se tocan o se superponen). */
export function distanciaEntre(a: Caja, b: Caja): number {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
  const dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  return Math.hypot(dx, dy);
}

/** Componentes conexas (4 vecinos) de la máscara **dentro de la zona**, con al menos `AREA_MINIMA_OBJETO` celdas. */
export function objetosEnZona(
  mascara: Uint8Array,
  w: number,
  h: number,
  zona: Caja,
): Objeto[] {
  const z: Caja = {
    x0: Math.max(0, zona.x0),
    y0: Math.max(0, zona.y0),
    x1: Math.min(w, zona.x1),
    y1: Math.min(h, zona.y1),
  };
  const visitados = new Uint8Array(w * h);
  const objetos: Objeto[] = [];
  const dentro = (x: number, y: number): boolean =>
    x >= z.x0 && x < z.x1 && y >= z.y0 && y < z.y1;
  for (let y = Math.floor(z.y0); y < Math.ceil(z.y1); y++) {
    for (let x = Math.floor(z.x0); x < Math.ceil(z.x1); x++) {
      const inicio = y * w + x;
      if (mascara[inicio] === 0 || visitados[inicio] === 1) {
        continue;
      }
      const pila = [inicio];
      visitados[inicio] = 1;
      let area = 0;
      let x0 = x;
      let x1 = x;
      let y0 = y;
      let y1 = y;
      while (pila.length > 0) {
        const k = pila.pop() as number;
        const kx = k % w;
        const ky = (k - kx) / w;
        area++;
        x0 = Math.min(x0, kx);
        x1 = Math.max(x1, kx);
        y0 = Math.min(y0, ky);
        y1 = Math.max(y1, ky);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const xx = kx + dx;
          const yy = ky + dy;
          if (!dentro(xx, yy)) {
            continue;
          }
          const j = yy * w + xx;
          if (mascara[j] === 1 && visitados[j] === 0) {
            visitados[j] = 1;
            pila.push(j);
          }
        }
      }
      if (area >= AREA_MINIMA_OBJETO) {
        objetos.push({ area, x0, x1: x1 + 1, y0, y1: y1 + 1 });
      }
    }
  }
  return objetos;
}

/**
 * La foto de una ficha dentro de su zona (todo en celdas): el objeto con más
 * peso (`area × e^(−distancia/60)` respecto del texto de la ficha) más los que
 * quedan a menos de `DISTANCIA_UNION` de él, uno tras otro. `null` si la zona
 * no tiene objetos.
 */
export function cajaDeFoto(
  mascara: Uint8Array,
  w: number,
  h: number,
  zona: Caja,
  referencia: Caja,
): Objeto | null {
  const objetos = objetosEnZona(mascara, w, h, zona);
  if (objetos.length === 0) {
    return null;
  }
  const peso = (objeto: Objeto): number =>
    objeto.area * Math.exp(-distanciaEntre(objeto, referencia) / ESCALA_DISTANCIA);
  const semilla = objetos.toSorted((a, b) => peso(b) - peso(a))[0];
  let grupo: Objeto = { ...semilla };
  const usados = new Set<Objeto>([semilla]);
  let cambio = true;
  while (cambio) {
    cambio = false;
    for (const objeto of objetos) {
      if (usados.has(objeto) || distanciaEntre(grupo, objeto) >= DISTANCIA_UNION) {
        continue;
      }
      usados.add(objeto);
      grupo = {
        x0: Math.min(grupo.x0, objeto.x0),
        y0: Math.min(grupo.y0, objeto.y0),
        x1: Math.max(grupo.x1, objeto.x1),
        y1: Math.max(grupo.y1, objeto.y1),
        area: grupo.area + objeto.area,
      };
      cambio = true;
    }
  }
  return grupo;
}

/**
 * Caja de recorte en píxeles de la imagen original (`anchoImagen × altoImagen`):
 * la del objeto (en celdas) con un margen de 6 % de su tamaño, sin salirse
 * de la imagen.
 */
export function cajaDeRecorte(
  objeto: Caja,
  anchoImagen: number,
  altoImagen: number,
  escala: number = ESCALA_REDUCCION,
): Caja {
  const mx = (objeto.x1 - objeto.x0) * MARGEN_RECORTE;
  const my = (objeto.y1 - objeto.y0) * MARGEN_RECORTE;
  return {
    x0: Math.max(0, (objeto.x0 - mx) * escala),
    y0: Math.max(0, (objeto.y0 - my) * escala),
    x1: Math.min(anchoImagen, (objeto.x1 + mx) * escala),
    y1: Math.min(altoImagen, (objeto.y1 + my) * escala),
  };
}

/**
 * `true` si un recorte de `ancho × alto` (píxeles de salida) tiene forma de
 * foto: ningún lado menor que `LADO_MINIMO_FOTO` y no más alargado que
 * `PROPORCION_MAXIMA_FOTO`. Las tiras finas son bordes del diseño o columnas
 * cortadas, que en la app se verían como una raya.
 */
export function formaDeFotoAceptable(ancho: number, alto: number): boolean {
  const menor = Math.min(ancho, alto);
  const mayor = Math.max(ancho, alto);
  return menor >= LADO_MINIMO_FOTO && mayor / menor <= PROPORCION_MAXIMA_FOTO;
}

/**
 * Variación gruesa de un recorte RGBA (`ancho × alto`): se reduce a una
 * muestra de `LADO_MUESTRA_VARIACION` × `LADO_MUESTRA_VARIACION` promediando
 * bloques (filtro de caja) y se devuelve la media de la desviación típica de
 * cada canal. Una textura del fondo (escarcha, papel) varía mucho de píxel a
 * píxel pero casi nada a esta escala.
 */
export function variacionGruesa(
  rgba: ArrayLike<number>,
  ancho: number,
  alto: number,
): number {
  const lado = LADO_MUESTRA_VARIACION;
  if (ancho < 1 || alto < 1 || rgba.length < ancho * alto * 4) {
    return 0;
  }
  const sumas = new Float64Array(lado * lado * 3);
  const cuentas = new Float64Array(lado * lado);
  for (let y = 0; y < alto; y++) {
    const by = Math.min(lado - 1, Math.floor((y * lado) / alto));
    for (let x = 0; x < ancho; x++) {
      const bx = Math.min(lado - 1, Math.floor((x * lado) / ancho));
      const b = by * lado + bx;
      const k = (y * ancho + x) * 4;
      sumas[b * 3] += rgba[k];
      sumas[b * 3 + 1] += rgba[k + 1];
      sumas[b * 3 + 2] += rgba[k + 2];
      cuentas[b]++;
    }
  }
  let total = 0;
  for (let c = 0; c < 3; c++) {
    let suma = 0;
    let cuadrados = 0;
    let bloques = 0;
    for (let b = 0; b < lado * lado; b++) {
      if (cuentas[b] === 0) {
        continue;
      }
      const v = sumas[b * 3 + c] / cuentas[b];
      suma += v;
      cuadrados += v * v;
      bloques++;
    }
    const media = suma / bloques;
    total += Math.sqrt(Math.max(0, cuadrados / bloques - media * media));
  }
  return total / 3;
}

/** Tamaño de salida con el lado mayor ≤ `ladoMaximo` (nunca se agranda). */
export function tamanioDeSalida(
  ancho: number,
  alto: number,
  ladoMaximo: number,
): { ancho: number; alto: number } {
  const k = Math.min(1, ladoMaximo / Math.max(ancho, alto));
  return {
    ancho: Math.max(1, Math.round(ancho * k)),
    alto: Math.max(1, Math.round(alto * k)),
  };
}

/** Convierte los píxeles de una imagen de pdfjs (RGB, RGBA o gris) a RGBA; `null` si el formato no se reconoce. */
export function aRgba(
  datos: ArrayLike<number>,
  ancho: number,
  alto: number,
): Uint8ClampedArray | null {
  const pixeles = ancho * alto;
  if (pixeles <= 0) {
    return null;
  }
  const rgba = new Uint8ClampedArray(pixeles * 4);
  if (datos.length === pixeles * 4) {
    rgba.set(datos);
    return rgba;
  }
  if (datos.length === pixeles * 3) {
    for (let k = 0, j = 0; k < datos.length; k += 3, j += 4) {
      rgba[j] = datos[k];
      rgba[j + 1] = datos[k + 1];
      rgba[j + 2] = datos[k + 2];
      rgba[j + 3] = 255;
    }
    return rgba;
  }
  if (datos.length === pixeles) {
    for (let k = 0, j = 0; k < datos.length; k++, j += 4) {
      rgba[j] = datos[k];
      rgba[j + 1] = datos[k];
      rgba[j + 2] = datos[k];
      rgba[j + 3] = 255;
    }
    return rgba;
  }
  return null;
}
