import { describe, expect, it } from 'vitest';
import {
  colorDeTono,
  coloresDePagina,
  nombreDelProducto,
  textosFueraDeLaFoto,
  type PixelesPagina,
  recorteDeProducto,
  recorteSugerido,
  tieneOpcion,
  unirZonas,
  zonaSinTexto,
} from './aspecto-revista.js';

type Rgb = readonly [number, number, number];

/**
 * Imagen sintética de 100×100: fondo y rectángulos (x0, y0, x1, y1 en píxeles = %). Con `textura`, el
 * fondo varía como una foto real (piel con sombras), no es un color plano.
 */
function imagen(
  fondo: Rgb,
  rectangulos: readonly (readonly [number, number, number, number, Rgb])[],
  textura = false,
): PixelesPagina {
  const datos = new Uint8ClampedArray(100 * 100 * 4);
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 100; x++) {
      const rect = rectangulos.findLast(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1);
      const variacion = textura && !rect ? ((x * 7 + y * 13) % 9) * 6 - 24 : 0;
      const [r, g, b] = rect ? rect[4] : [fondo[0] + variacion, fondo[1] + variacion, fondo[2] + variacion];
      datos.set([r, g, b, 255], (y * 100 + x) * 4);
    }
  }
  return { datos, ancho: 100, alto: 100 };
}

const PIEL: Rgb = [200, 150, 120];
const NEGRO: Rgb = [20, 20, 20];

describe('Color del tono y recorte de la foto (REV2, D-130, D-131)', () => {
  it('con el código sobre una muestra de color uniforme, el tono es ese fondo', () => {
    // Muestra beige de 40×20 con el texto del código (negro) encima.
    const p = imagen([255, 255, 255], [[20, 40, 60, 60, [218, 179, 139]], [30, 48, 50, 52, NEGRO]]);
    expect(colorDeTono(p, { x: 30, y: 48, ancho: 20, alto: 4 }, coloresDePagina(p))).toBe('#dab38b');
  });

  it('con el código sobre una foto, el tono es el color intenso encima del texto, no la piel de la página', () => {
    // Página de piel; sobre el código, unos labios rojos; el texto del código, en blanco.
    const p = imagen(PIEL, [[30, 52, 50, 58, [150, 20, 40]], [28, 60, 52, 62, [250, 250, 250]]], true);
    expect(colorDeTono(p, { x: 28, y: 60, ancho: 24, alto: 2 }, coloresDePagina(p))).toBe('#961428');
  });

  it('una imagen vacía no tiene color', () => {
    expect(colorDeTono({ datos: new Uint8Array(0), ancho: 0, alto: 0 }, { x: 1, y: 1, ancho: 1, alto: 1 }, [])).toBeNull();
  });

  it('el recorte sugerido queda centrado en el producto, un poco hacia arriba y dentro de la página', () => {
    expect(recorteSugerido({ x: 40, y: 60, ancho: 20, alto: 4 })).toEqual({ x: 30, y: 41, ancho: 40, alto: 30 });
    expect(recorteSugerido({ x: 95, y: 99, ancho: 4, alto: 1 })).toEqual({ x: 60, y: 70, ancho: 40, alto: 30 });
    expect(recorteSugerido({ x: 0, y: 0, ancho: 2, alto: 2 })).toEqual({ x: 0, y: 0, ancho: 40, alto: 30 });
  });

  it('distingue el producto de su opción (tono, color o talla) y une zonas', () => {
    expect(nombreDelProducto('Labial – Rosa')).toBe('Labial');
    expect(nombreDelProducto('Brasier · Copa B · Talla M')).toBe('Brasier');
    expect(tieneOpcion('Labial – Rosa')).toBe(true);
    expect(tieneOpcion('Ohm Now Parfum')).toBe(false);
    expect(unirZonas([{ x: 10, y: 10, ancho: 5, alto: 5 }, { x: 30, y: 12, ancho: 5, alto: 5 }])).toEqual({
      x: 10,
      y: 10,
      ancho: 25,
      alto: 7,
    });
  });
});

describe('zonaSinTexto y recorteDeProducto (D-139)', () => {
  // Página tipo: título arriba a la izquierda, recuadro de precio arriba a la derecha y descripción
  // abajo; la foto queda en el medio, sin texto.
  const textos = [
    { x: 8, y: 6, ancho: 45, alto: 8 },
    { x: 72, y: 2, ancho: 26, alto: 24 },
    { x: 8, y: 78, ancho: 50, alto: 14 },
    { x: 10, y: 95, ancho: 80, alto: 2 },
  ];
  const codigo = { x: 74, y: 22, ancho: 8, alto: 2 };

  it('encuentra el área grande sin texto (la foto del producto), no un recuadro junto al código', () => {
    const zona = zonaSinTexto(textos, codigo);
    expect(zona).not.toBeNull();
    // Entre el texto de arriba (hasta ~26 %) y la descripción (desde ~78 %).
    expect(zona?.y).toBeGreaterThanOrEqual(14);
    expect((zona?.y ?? 0) + (zona?.alto ?? 0)).toBeLessThanOrEqual(78);
    expect(zona?.alto).toBeGreaterThan(30);
  });

  it('sin área libre suficiente usa el recuadro junto al código', () => {
    const lleno = [{ x: 0, y: 0, ancho: 100, alto: 100 }];
    expect(zonaSinTexto(lleno, codigo)).toBeNull();
    expect(recorteDeProducto(codigo, lleno)).toEqual(recorteSugerido(codigo));
  });
});

describe('textosFueraDeLaFoto (D-158)', () => {
  it('quita las marcas sueltas y las líneas cortas aisladas; deja los bloques de texto', () => {
    const titulo = { x: 15, y: 6, ancho: 35, alto: 1.5 };
    const subtitulo = { x: 15, y: 8, ancho: 6, alto: 1.5 }; // corta, pero junto al título
    const marca = { x: 25, y: 71, ancho: 0.9, alto: 1.5 };
    const envase = { x: 25, y: 61, ancho: 8, alto: 1.1 };
    expect(textosFueraDeLaFoto([titulo, subtitulo, marca, envase])).toEqual([titulo, subtitulo]);
  });
});
