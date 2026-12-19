import { describe, expect, it } from 'vitest';
import { opcionDelNombre } from './aspecto-revista.js';
import { colorPorNombre } from './color-por-nombre.js';

const rgb = (hex: string | null) => {
  if (hex === null) throw new Error('sin color');
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
};

describe('colorPorNombre (D-157)', () => {
  it('el delineador del SET C13 p. 65: azul, marrón, negro y negro mate', () => {
    const [r, g, b] = rgb(colorPorNombre('Azul'));
    expect(b).toBeGreaterThan(r + 80);
    expect(b).toBeGreaterThan(g + 80);
    const marron = rgb(colorPorNombre('Marrón'));
    expect(marron[0]).toBeGreaterThan(marron[2]);
    expect(Math.max(...marron)).toBeLessThan(140);
    const negro = rgb(colorPorNombre('Negro'));
    expect(Math.max(...negro)).toBeLessThan(40);
    const mate = colorPorNombre('Negro Mate');
    expect(mate).not.toBe(colorPorNombre('Negro'));
    expect(Math.max(...rgb(mate))).toBeLessThan(60);
  });

  it('entiende los nombres recortados del catálogo y sus matices', () => {
    const azul = rgb(colorPorNombre('Azul'));
    const oscuro = rgb(colorPorNombre('Azul Oscur'));
    const claro = rgb(colorPorNombre('Azul Claro'));
    expect(oscuro[2]).toBeLessThan(azul[2]);
    expect(claro[0]).toBeGreaterThan(azul[0]);
    expect(colorPorNombre('Morado Cla')).toBe(colorPorNombre('Morado Claro'));
    expect(colorPorNombre('Verde Medi')).toBe(colorPorNombre('Verde'));
    expect(colorPorNombre('Cafe Choco')).not.toBeNull();
    expect(colorPorNombre('Palo De Ro')).not.toBeNull();
  });

  it('salta la copa y la talla: «Copa B – Rosa Palid – Talla 34»', () => {
    expect(colorPorNombre('Copa B – Rosa Palid – Talla 34')).toBe(colorPorNombre('Rosa Pálido'));
    expect(colorPorNombre('Copa B. Antes$29.99 – Blanco – Talla 36')).toBe(colorPorNombre('Blanco'));
  });

  it('sin un color en el nombre devuelve null (se usa el de la foto, D-131)', () => {
    for (const opcion of ['Tono 3N', 'Rímel Fácil Retirado', 'Rímel a Prueba de Agua', 'Black Cherry', 'Rayas', 'Talla M', '']) {
      expect({ opcion, color: colorPorNombre(opcion) }).toEqual({ opcion, color: null });
    }
  });

  it('opcionDelNombre deja solo la opción', () => {
    expect(opcionDelNombre('Delineador Líquido Punta Inteligente – Negro Mate')).toBe('Negro Mate');
    expect(opcionDelNombre('Brasier Leonisa – Azul Oscur – Talla M')).toBe('Azul Oscur – Talla M');
    expect(opcionDelNombre('Hydra-Lip')).toBe('');
  });
});
