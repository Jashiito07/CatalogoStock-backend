import {
  aRgba,
  cajaDeFoto,
  cajaDeRecorte,
  dilatar,
  distanciaEntre,
  formaDeFotoAceptable,
  LADO_MINIMO_FOTO,
  objetosEnZona,
  PROPORCION_MAXIMA_FOTO,
  saliencia,
  tamanioDeSalida,
  VARIACION_MINIMA_FOTO,
  variacionGruesa,
} from './saliencia.js';

/** Imagen RGBA blanca de `w × h`. */
function imagenBlanca(w: number, h: number): Uint8ClampedArray {
  return new Uint8ClampedArray(w * h * 4).fill(255);
}

function pintar(
  rgba: Uint8ClampedArray,
  w: number,
  caja: { x0: number; y0: number; x1: number; y1: number },
  color: [number, number, number],
): void {
  for (let y = caja.y0; y < caja.y1; y++) {
    for (let x = caja.x0; x < caja.x1; x++) {
      rgba.set([...color, 255], (y * w + x) * 4);
    }
  }
}

/** Máscara con rectángulos llenos de 1. */
function mascaraCon(
  w: number,
  h: number,
  cajas: Array<{ x0: number; y0: number; x1: number; y1: number }>,
): Uint8Array {
  const mascara = new Uint8Array(w * h);
  for (const caja of cajas) {
    for (let y = caja.y0; y < caja.y1; y++) {
      for (let x = caja.x0; x < caja.x1; x++) {
        mascara[y * w + x] = 1;
      }
    }
  }
  return mascara;
}

const contar = (mascara: Uint8Array) => mascara.reduce((suma, v) => suma + v, 0);

describe('D-64: detección del objeto de la foto (saliencia, imágenes sintéticas)', () => {
  it('saliencia: un fondo liso no tiene nada; una figura de color se marca en sus bordes, no lejos de ella', () => {
    const w = 80;
    const h = 60;
    expect(contar(saliencia(imagenBlanca(w, h), w, h))).toBe(0);

    const rgba = imagenBlanca(w, h);
    pintar(rgba, w, { x0: 30, y0: 20, x1: 50, y1: 40 }, [220, 30, 30]);
    const mascara = saliencia(rgba, w, h);
    expect(mascara[20 * w + 30]).toBe(1); // esquina de la figura
    expect(mascara[30 * w + 40]).toBe(1); // centro de una figura chica (< 2 radios)
    expect(mascara[2 * w + 2]).toBe(0); // esquina de la página, lejos
    expect(mascara[30 * w + 75]).toBe(0);
  });

  it('dilatar agrega los 8 vecinos sin salirse de la imagen', () => {
    const w = 5;
    const h = 4;
    const uno = mascaraCon(w, h, [{ x0: 2, y0: 1, x1: 3, y1: 2 }]);
    expect(contar(dilatar(uno, w, h))).toBe(9);
    const esquina = mascaraCon(w, h, [{ x0: 0, y0: 0, x1: 1, y1: 1 }]);
    expect(contar(dilatar(esquina, w, h))).toBe(4);
  });

  it('objetosEnZona: componentes conexas dentro de la zona; descarta las de menos de 60 celdas y no da la vuelta al borde', () => {
    const w = 100;
    const h = 50;
    const mascara = mascaraCon(w, h, [
      { x0: 5, y0: 5, x1: 15, y1: 15 }, // 100 celdas
      { x0: 40, y0: 5, x1: 45, y1: 10 }, // 25 celdas: ruido
      { x0: 70, y0: 20, x1: 100, y1: 30 }, // toca el borde derecho
      { x0: 0, y0: 31, x1: 10, y1: 40 }, // fila siguiente, borde izquierdo
    ]);

    const todos = objetosEnZona(mascara, w, h, { x0: 0, y0: 0, x1: w, y1: h });
    expect(todos).toEqual([
      { area: 100, x0: 5, y0: 5, x1: 15, y1: 15 },
      { area: 300, x0: 70, y0: 20, x1: 100, y1: 30 },
      { area: 90, x0: 0, y0: 31, x1: 10, y1: 40 },
    ]);
    // La zona corta los objetos (y una zona fuera de la imagen se recorta a ella).
    expect(objetosEnZona(mascara, w, h, { x0: 60, y0: 0, x1: 130, y1: 25 })).toEqual([
      { area: 150, x0: 70, y0: 20, x1: 100, y1: 25 },
    ]);
  });

  it('cajaDeFoto elige el objeto con más peso (área y cercanía al texto) y le suma los que están a menos de 10 celdas', () => {
    const w = 200;
    const h = 100;
    const texto = { x0: 10, y0: 60, x1: 40, y1: 70 };
    const mascara = mascaraCon(w, h, [
      { x0: 10, y0: 30, x1: 40, y1: 55 }, // 750 celdas, pegado al texto
      { x0: 45, y0: 30, x1: 55, y1: 40 }, // 100 celdas, a 5 del anterior: se une
      { x0: 150, y0: 10, x1: 190, y1: 50 }, // 1600 celdas, pero a más de 110 del texto
    ]);
    expect(cajaDeFoto(mascara, w, h, { x0: 0, y0: 0, x1: w, y1: h }, texto)).toEqual({
      area: 850,
      x0: 10,
      y0: 30,
      x1: 55,
      y1: 55,
    });
    expect(cajaDeFoto(new Uint8Array(w * h), w, h, { x0: 0, y0: 0, x1: w, y1: h }, texto)).toBeNull();
    expect(distanciaEntre({ x0: 0, y0: 0, x1: 3, y1: 3 }, { x0: 6, y0: 7, x1: 9, y1: 9 })).toBe(5);
  });

  it('cajaDeRecorte suma 6 % de margen, vuelve a píxeles (×4) y no se sale de la imagen', () => {
    expect(cajaDeRecorte({ x0: 50, y0: 50, x1: 100, y1: 150 }, 1000, 1000)).toEqual({
      x0: 188,
      y0: 176,
      x1: 412,
      y1: 624,
    });
    expect(cajaDeRecorte({ x0: 0, y0: 0, x1: 100, y1: 100 }, 380, 390)).toEqual({
      x0: 0,
      y0: 0,
      x1: 380,
      y1: 390,
    });
  });

  it('tamanioDeSalida: el lado mayor no pasa de 800 y nunca se agranda', () => {
    expect(tamanioDeSalida(1600, 1200, 800)).toEqual({ ancho: 800, alto: 600 });
    expect(tamanioDeSalida(300, 900, 800)).toEqual({ ancho: 267, alto: 800 });
    expect(tamanioDeSalida(200, 100, 800)).toEqual({ ancho: 200, alto: 100 });
  });

  it('aRgba convierte RGB y gris a RGBA, copia RGBA y rechaza otros formatos', () => {
    expect([...(aRgba([1, 2, 3, 4, 5, 6], 2, 1) ?? [])]).toEqual([1, 2, 3, 255, 4, 5, 6, 255]);
    expect([...(aRgba([1, 2, 3, 9], 1, 1) ?? [])]).toEqual([1, 2, 3, 9]);
    expect([...(aRgba([7, 8], 2, 1) ?? [])]).toEqual([7, 7, 7, 255, 8, 8, 8, 255]);
    expect(aRgba([1, 2, 3, 4, 5], 2, 1)).toBeNull();
    expect(aRgba([], 0, 0)).toBeNull();
  });
});

/** Imagen RGBA `ancho × alto` con el color que devuelve `color(x, y)`. */
function imagen(
  ancho: number,
  alto: number,
  color: (x: number, y: number) => [number, number, number],
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(ancho * alto * 4);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      const [r, g, b] = color(x, y);
      rgba.set([r, g, b, 255], (y * ancho + x) * 4);
    }
  }
  return rgba;
}

describe('P-032: calidad del recorte (mejor sin foto que una foto equivocada)', () => {
  it('formaDeFotoAceptable rechaza las tiras finas y las columnas muy alargadas', () => {
    expect(formaDeFotoAceptable(300, 400)).toBe(true);
    expect(formaDeFotoAceptable(LADO_MINIMO_FOTO, LADO_MINIMO_FOTO)).toBe(true);
    expect(formaDeFotoAceptable(200, 200 * PROPORCION_MAXIMA_FOTO)).toBe(true);
    // Bordes del diseño del C12: 13 × 441 px.
    expect(formaDeFotoAceptable(13, 441)).toBe(false);
    expect(formaDeFotoAceptable(LADO_MINIMO_FOTO - 1, 300)).toBe(false);
    expect(formaDeFotoAceptable(800, 148)).toBe(false);
    expect(formaDeFotoAceptable(166, 800)).toBe(false);
  });

  it('variacionGruesa: un color liso no varía y un producto sobre fondo claro sí', () => {
    expect(variacionGruesa(imagen(64, 64, () => [200, 190, 170]), 64, 64)).toBe(0);
    // Mitad fondo claro, mitad producto oscuro: muy por encima del mínimo.
    const producto = imagen(64, 64, (x) => (x < 32 ? [230, 225, 215] : [120, 30, 40]));
    expect(variacionGruesa(producto, 64, 64)).toBeGreaterThan(VARIACION_MINIMA_FOTO * 5);
  });

  it('variacionGruesa: la escarcha (puntos brillantes sueltos sobre un fondo liso) queda bajo el mínimo', () => {
    // Un punto blanco cada 7 píxeles: varía mucho píxel a píxel, casi nada por bloques.
    const escarcha = imagen(160, 160, (x, y) =>
      (x * 3 + y * 5) % 7 === 0 ? [255, 255, 250] : [200, 190, 170],
    );
    expect(variacionGruesa(escarcha, 160, 160)).toBeLessThan(VARIACION_MINIMA_FOTO);
  });

  it('variacionGruesa sin píxeles suficientes devuelve 0', () => {
    expect(variacionGruesa(new Uint8ClampedArray(0), 0, 0)).toBe(0);
    expect(variacionGruesa(new Uint8ClampedArray(4), 2, 2)).toBe(0);
  });
});
