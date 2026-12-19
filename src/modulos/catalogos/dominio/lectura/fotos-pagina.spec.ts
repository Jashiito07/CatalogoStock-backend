import { describe, expect, it } from 'vitest';
import type { PixelesPagina } from './aspecto-revista.js';
import { fotosDePagina, recortesPorFoto } from './fotos-pagina.js';
import type { ZonaPagina } from './texto-pagina.js';

/** Página blanca de 200 x 280 con rectángulos de color (en % de la página). */
function pagina(rectangulos: readonly (ZonaPagina & { color: [number, number, number] })[]): PixelesPagina {
  const ancho = 200;
  const alto = 280;
  const datos = new Uint8ClampedArray(ancho * alto * 4).fill(255);
  for (const r of rectangulos) {
    for (let y = Math.floor((r.y / 100) * alto); y < Math.floor(((r.y + r.alto) / 100) * alto); y++) {
      for (let x = Math.floor((r.x / 100) * ancho); x < Math.floor(((r.x + r.ancho) / 100) * ancho); x++) {
        datos.set([...r.color, 255], (y * ancho + x) * 4);
      }
    }
  }
  return { datos, ancho, alto };
}

const cerca = (a: ZonaPagina | undefined, b: ZonaPagina, tolerancia = 2) =>
  a !== undefined &&
  Math.abs(a.x - b.x) <= tolerancia &&
  Math.abs(a.y - b.y) <= tolerancia &&
  Math.abs(a.ancho - b.ancho) <= tolerancia &&
  Math.abs(a.alto - b.alto) <= tolerancia;

describe('D-160: fotos de la página por la imagen', () => {
  // C13 p. 3, simplificada: dos fotos arriba separadas por un margen blanco y una abajo.
  const labial = { x: 0, y: 25, ancho: 32, alto: 30, color: [200, 40, 60] as [number, number, number] };
  const colonias = { x: 36, y: 0, ancho: 40, alto: 55, color: [220, 190, 120] as [number, number, number] };
  const lociones = { x: 20, y: 62, ancho: 30, alto: 35, color: [180, 120, 200] as [number, number, number] };
  const pixeles = pagina([labial, colonias, lociones]);
  const textos: ZonaPagina[] = [
    { x: 2, y: 8, ancho: 25, alto: 12 }, // «Labial Dúo Infinity Shine…»
    { x: 80, y: 30, ancho: 18, alto: 20 }, // «Colonias Te Deseo…»
    { x: 2, y: 70, ancho: 15, alto: 20 }, // «Lociones de Seda…»
  ];

  it('corta la página por los márgenes blancos: cada foto queda sola', () => {
    const fotos = fotosDePagina(pixeles, textos);
    expect(fotos).toHaveLength(3);
    expect(fotos.some((f) => cerca(f, labial))).toBe(true);
    expect(fotos.some((f) => cerca(f, colonias))).toBe(true);
    expect(fotos.some((f) => cerca(f, lociones))).toBe(true);
  });

  it('cada producto toma la foto más cercana a su texto', () => {
    const recortes = recortesPorFoto(pixeles, textos, [
      { clave: 'labial', zona: textos[0] },
      { clave: 'colonias', zona: textos[1] },
      { clave: 'lociones', zona: textos[2] },
    ]);
    expect(cerca(recortes.get('labial'), labial)).toBe(true);
    expect(cerca(recortes.get('colonias'), colonias)).toBe(true);
    expect(cerca(recortes.get('lociones'), lociones)).toBe(true);
  });

  it('varios productos en una foto se reparten por los huecos entre ellos (tres botellas en fila)', () => {
    const botellas = pagina([
      { x: 20, y: 60, ancho: 8, alto: 35, color: [180, 120, 200] },
      { x: 31, y: 60, ancho: 8, alto: 35, color: [120, 120, 220] },
      { x: 42, y: 60, ancho: 8, alto: 35, color: [200, 160, 210] },
      // Un fondo suave que las une en una sola foto (sin margen blanco entre ellas).
      { x: 20, y: 95, ancho: 30, alto: 2, color: [230, 210, 230] },
    ]);
    const textoLista: ZonaPagina[] = [
      { x: 2, y: 70, ancho: 15, alto: 4 },
      { x: 2, y: 76, ancho: 15, alto: 4 },
      { x: 2, y: 82, ancho: 15, alto: 4 },
    ];
    const recortes = recortesPorFoto(botellas, textoLista, [
      { clave: 'magnolia', zona: textoLista[0] },
      { clave: 'ambar', zona: textoLista[1] },
      { clave: 'rosa', zona: textoLista[2] },
    ]);
    const xs = ['magnolia', 'ambar', 'rosa'].map((c) => recortes.get(c)?.x ?? -1);
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
    expect(recortes.get('ambar')?.ancho).toBeLessThan(15);
  });

  it('con el número de cada producto sobre la foto, cada uno toma la parte de su marca (C13 p. 82)', () => {
    const foto = pagina([
      { x: 35, y: 30, ancho: 15, alto: 40, color: [230, 200, 170] }, // 2: el tubo
      { x: 52, y: 30, ancho: 22, alto: 16, color: [210, 180, 150] }, // 3: el frasco de arriba
      { x: 52, y: 46, ancho: 22, alto: 24, color: [200, 170, 140] }, // 4: el frasco de abajo
    ]);
    const recortes = recortesPorFoto(foto, [], [
      { clave: 'hidratante', zona: { x: 20, y: 76, ancho: 18, alto: 10 }, marca: { x: 38, y: 70 } },
      { clave: 'ojos', zona: { x: 45, y: 76, ancho: 18, alto: 10 }, marca: { x: 53, y: 44 } },
      { clave: 'crema', zona: { x: 68, y: 76, ancho: 18, alto: 10 }, marca: { x: 51, y: 70 } },
    ]);
    expect(recortes.get('hidratante')?.x).toBeLessThan(40);
    expect(recortes.get('ojos')?.y).toBeLessThan(40);
    expect(recortes.get('crema')?.y).toBeGreaterThan(40);
  });

  it('una página toda foto (fondo a sangre) no da fotos: queda el recorte por texto', () => {
    const sangre = pagina([{ x: 0, y: 0, ancho: 100, alto: 100, color: [120, 60, 30] }]);
    expect(fotosDePagina(sangre, [])).toEqual([]);
    expect(recortesPorFoto(sangre, [], [{ clave: 'x', zona: { x: 10, y: 10, ancho: 10, alto: 5 } }]).size).toBe(0);
  });
});
