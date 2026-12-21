import { describe, expect, it } from 'vitest';
import type { PixelesPagina } from './aspecto-revista.js';
import { muestrasDeTonos } from './muestra-tono.js';

type Color = readonly [number, number, number];
const PIEL: Color = [205, 160, 125];
const PAPEL: Color = [250, 248, 245];

/** Página de papel con rectángulos de color (en %, los últimos encima). */
function pagina(cuadros: readonly { x: number; y: number; ancho: number; alto: number; color: Color }[]): PixelesPagina {
  const ancho = 360;
  const alto = 466;
  const datos = new Uint8ClampedArray(ancho * alto * 4);
  for (let f = 0; f < alto; f++) {
    for (let c = 0; c < ancho; c++) {
      const x = (c / ancho) * 100;
      const y = (f / alto) * 100;
      const encima = cuadros.findLast((q) => x >= q.x && x < q.x + q.ancho && y >= q.y && y < q.y + q.alto);
      datos.set([...(encima?.color ?? PAPEL), 255], (f * ancho + c) * 4);
    }
  }
  return { datos, ancho, alto };
}

const LABIOS: readonly Color[] = [
  [160, 30, 50],
  [200, 70, 120],
  [110, 40, 60],
  [190, 90, 80],
];
/** Fila de fotos de labios: el código abajo a la izquierda, el labio arriba a la derecha y piel alrededor. */
const celdas = LABIOS.map((color, i) => ({ color, x: 10 + i * 18, y: 70 }));
const tonos = celdas.map((c, i) => ({ clave: `t${i}`, zona: { x: c.x + 1, y: c.y + 9, ancho: 6, alto: 1.5 } }));

describe('muestra de cada tono (D-172, DEC-120)', () => {
  it('encuentra el labio de cada código, no la piel ni el labio del tono de al lado', () => {
    const imagen = pagina([
      ...celdas.map((c) => ({ x: c.x, y: c.y, ancho: 18, alto: 11, color: PIEL })),
      ...celdas.map((c) => ({ x: c.x + 5, y: c.y + 2, ancho: 11, alto: 6, color: c.color })),
    ]);
    const muestras = muestrasDeTonos(imagen, tonos, tonos.map((t) => t.zona));
    expect(muestras.size).toBe(4);
    for (const [i, celda] of celdas.entries()) {
      const muestra = muestras.get(`t${i}`);
      const centro = (muestra?.zona.x ?? 0) + (muestra?.zona.ancho ?? 0) / 2;
      expect(centro).toBeGreaterThan(celda.x + 5);
      expect(centro).toBeLessThan(celda.x + 16);
      expect(muestra?.color).toBe('#' + celda.color.map((v) => v.toString(16).padStart(2, '0')).join(''));
    }
  });

  it('sin fotos junto a los códigos (papel blanco) o con un solo tono no inventa una muestra', () => {
    expect(muestrasDeTonos(pagina([]), tonos, []).size).toBe(0);
    expect(muestrasDeTonos(pagina([]), tonos.slice(0, 1), []).size).toBe(0);
  });
});
