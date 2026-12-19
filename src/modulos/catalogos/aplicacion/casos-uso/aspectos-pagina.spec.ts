import { describe, expect, it } from 'vitest';
import { CodigoCatalogo, type DatosCodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import type { PixelesPagina } from '../../dominio/lectura/aspecto-revista.js';
import { colorPorNombre } from '../../dominio/lectura/color-por-nombre.js';
import { aspectosDePagina } from './paginas-catalogo.caso-uso.js';

function codigo(parcial: Partial<DatosCodigoCatalogo>): CodigoCatalogo {
  return CodigoCatalogo.reconstituir({
    id: 'k1',
    idCatalogo: 'c1',
    codigo: '6232',
    nombre: 'Base en Polvo – Tono 1',
    precio: '19.50',
    precioNormal: null,
    pagina: 61,
    advertencias: [],
    corregido: false,
    zona: { x: 10, y: 80, ancho: 10, alto: 4 },
    ...parcial,
  });
}

/** Página blanca con una muestra beige detrás de los códigos (abajo a la izquierda). */
function pagina(): PixelesPagina {
  const datos = new Uint8ClampedArray(100 * 100 * 4).fill(255);
  for (let y = 70; y < 95; y++) for (let x = 0; x < 50; x++) datos.set([218, 179, 139, 255], (y * 100 + x) * 4);
  return { datos, ancho: 100, alto: 100 };
}

describe('aspectosDePagina (REV2, D-130, D-131, D-134)', () => {
  it('llena el color de los tonos y el mismo recorte para los códigos de un producto', () => {
    const cambiados = aspectosDePagina(
      61,
      [
        codigo({}),
        codigo({ id: 'k2', codigo: '6233', nombre: 'Base en Polvo – Tono 2', zona: { x: 25, y: 80, ancho: 10, alto: 4 } }),
        codigo({ id: 'k3', codigo: '2037', nombre: 'Ohm Now Parfum', precio: '39.00', zona: { x: 70, y: 20, ancho: 10, alto: 4 } }),
      ],
      pagina(),
    );
    const porId = new Map(cambiados.map((c) => [c.id, c]));
    expect(porId.get('k1')?.color).toBe('#dab38b');
    expect(porId.get('k2')?.color).toBe('#dab38b');
    // Un producto sin opción no lleva muestra de color, pero sí recorte.
    expect(porId.get('k3')?.color).toBeNull();
    expect(porId.get('k3')?.recorte).not.toBeNull();
    // Los tonos de un producto comparten el recorte (alrededor de las dos zonas).
    expect(porId.get('k1')?.recorte).toEqual(porId.get('k2')?.recorte);
  });

  it('D-157: si el nombre dice el color («– Azul», «– Negro Mate»), el círculo va de ese color y no del de la foto', () => {
    const cambiados = aspectosDePagina(
      61,
      [
        codigo({ nombre: 'Delineador Líquido Punta Inteligente – Azul' }),
        codigo({ id: 'k2', codigo: '5489', nombre: 'Delineador Líquido Punta Inteligente – Negro Mate', zona: { x: 25, y: 80, ancho: 10, alto: 4 } }),
      ],
      pagina(),
    );
    const porId = new Map(cambiados.map((c) => [c.id, c]));
    expect(porId.get('k1')?.color).toBe(colorPorNombre('Azul'));
    expect(porId.get('k2')?.color).toBe(colorPorNombre('Negro Mate'));
    expect(porId.get('k1')?.color).not.toBe('#dab38b');
  });

  it('el código que se llama solo como el producto también lleva color si el producto tiene tonos', () => {
    const cambiados = aspectosDePagina(
      61,
      [codigo({}), codigo({ id: 'k2', codigo: '5164', nombre: 'Base en Polvo', zona: { x: 25, y: 80, ancho: 10, alto: 4 } })],
      pagina(),
    );
    expect(cambiados.find((c) => c.id === 'k2')?.color).toBe('#dab38b');
  });

  it('no pisa lo que el Vendedor corrigió ni toca códigos sin zona', () => {
    const corregido = codigo({ color: '#ff0000', recorte: { x: 1, y: 1, ancho: 10, alto: 10 } });
    expect(aspectosDePagina(61, [corregido, codigo({ id: 'k9', zona: null })], pagina())).toEqual([]);
  });

  it('D-138: también calcula el recorte en otra página donde aparece el código, sin tocar la principal', () => {
    const conOtra = codigo({
      color: '#dab38b',
      recorte: { x: 1, y: 1, ancho: 10, alto: 10 },
      ubicaciones: [{ pagina: 7, zona: { x: 10, y: 80, ancho: 10, alto: 4 }, recorte: null }],
    });
    const [cambiado] = aspectosDePagina(7, [conOtra], pagina());
    expect(cambiado?.recorte).toEqual({ x: 1, y: 1, ancho: 10, alto: 10 });
    expect(cambiado?.ubicaciones[0]?.recorte).not.toBeNull();
    // Ya calculado: no se vuelve a tocar (D-134).
    expect(aspectosDePagina(7, cambiado ? [cambiado] : [], pagina())).toEqual([]);
  });

});
