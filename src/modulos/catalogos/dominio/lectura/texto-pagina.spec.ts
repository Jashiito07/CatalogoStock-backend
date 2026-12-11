import { describe, expect, it } from 'vitest';
import { zonaDeLineas } from './texto-pagina.js';

const PAGINA = { ancho: 500, alto: 800 };

describe('D-119: zona de un producto en la página (revista interactiva)', () => {
  it('encierra las líneas del código y del nombre, en % de la página con dos decimales', () => {
    expect(
      zonaDeLineas(
        [
          { x0: 100, y0: 200, x1: 180, y1: 210 },
          { x0: 90, y0: 180, x1: 200, y1: 192 },
        ],
        PAGINA,
      ),
    ).toEqual({ x: 18, y: 22.5, ancho: 22, alto: 3.75 });
    expect(zonaDeLineas([{ x0: 1, y0: 1, x1: 2, y1: 4 }], { ancho: 3, alto: 7 })).toEqual({
      x: 33.33,
      y: 14.29,
      ancho: 33.33,
      alto: 42.86,
    });
  });

  it('se recorta a los bordes de la página', () => {
    expect(zonaDeLineas([{ x0: -10, y0: 790, x1: 520, y1: 830 }], PAGINA)).toEqual({ x: 0, y: 98.75, ancho: 100, alto: 1.25 });
  });

  it('sin líneas, sin tamaño de página o con un rectángulo vacío no hay zona', () => {
    expect(zonaDeLineas([], PAGINA)).toBeNull();
    expect(zonaDeLineas([{ x0: 1, y0: 1, x1: 2, y1: 2 }], { ancho: 0, alto: 800 })).toBeNull();
    expect(zonaDeLineas([{ x0: 10, y0: 10, x1: 10, y1: 20 }], PAGINA)).toBeNull();
  });
});
