import { describe, expect, it } from 'vitest';

import { nombreDeSet } from './nombre-set.js';
import { extraerBorradoresYanbal } from './perfil-yanbal.js';
import type { BloqueTexto } from './texto-pagina.js';

const l = (texto: string, x0: number, y1: number, altura = 8): BloqueTexto => ({
  texto,
  x0,
  x1: x0 + texto.length * altura * 0.5,
  y0: y1 - altura,
  y1,
  altura,
});
const leer = (numero: number, bloques: BloqueTexto[]) => extraerBorradoresYanbal([{ numero, ancho: 500, alto: 700, bloques }]);

describe('nombreDeSet (D-175)', () => {
  it('con tres productos: el aroma y qué es cada uno; lo completo va en la descripción', () => {
    expect(
      nombreDeSet(['Ccori Rosé Parfum 50 ml', 'Loción Perfumada 200 ml', 'Desodorante Perfumado 50 g']),
    ).toEqual({
      nombre: 'Ccori Rosé: Perfume + Loción + Desodorante',
      descripcion: 'Incluye: Ccori Rosé Parfum 50 ml + Loción Perfumada 200 ml + Desodorante Perfumado 50 g',
    });
    expect(nombreDeSet(['Cielo EDL Eau de Parfum 50 ml', 'Jabón Perfumado en Barra 90 g', 'Desodorante Perfumado 50 g']).nombre).toBe(
      'Cielo: Perfume + Jabón + Desodorante',
    );
  });

  it('con tres productos y sin perfume no inventa un aroma', () => {
    expect(nombreDeSet(['Shampoo Acondicionador 400 ml', 'Colonia Libre de Alcohol 200 ml', 'Jabón en Barra 90 g']).nombre).toBe(
      'Shampoo + Colonia + Jabón',
    );
  });

  it('con dos productos: los dos nombres sin medidas, y el SPF se conserva', () => {
    expect(nombreDeSet(['Ohm Black Parfum 100 ml', 'Desodorante Perfumado 50 g']).nombre).toBe('Ohm Black + Desodorante Perfumado');
    expect(nombreDeSet(['Crema Antimanchas Día SPF 50+ 40 ml', 'Limpiador Acción Antimanchas 120 ml']).nombre).toBe(
      'Crema Antimanchas Día SPF 50+ + Limpiador Acción Antimanchas',
    );
  });

  it('dos productos del mismo tipo conservan su nombre, y uno sin tipo conocido también', () => {
    expect(nombreDeSet(['Crema de Día 40 ml', 'Crema de Noche 40 ml', 'Bálsamo Reparador 10 g']).nombre).toBe(
      'Crema de Día + Crema de Noche + Bálsamo Reparador',
    );
  });
});

describe('D-175: páginas de la C13', () => {
  it('p. 140: el código partido en dos renglones conserva su nombre corto y el tipo va en la descripción', () => {
    const lista = leer(140, [
      l('A TAN SOLO', 17, 20),
      l('US$ 3.50 c/u', 17, 40, 14),
      l('P. Normal US$ 7.00', 17, 50),
      l('Desodorantes', 17, 72),
      l('Perfumados', 17, 82),
      l('Cont. 50 g', 17, 92),
      l('1. Arom Absolute', 17, 105),
      l('CÓD. 507', 17, 115),
      l('2. Ohm CÓD. 392', 17, 125),
      l('3. Temptation Black', 17, 135),
      l('CÓD. 821', 17, 145),
      l('4. Solo CÓD. 390', 17, 155),
    ]);
    expect(lista.map((b) => [b.codigo, b.nombre, b.descripcion, b.precio])).toEqual([
      ['507', 'Arom Absolute', 'Desodorante Perfumado. Cont. 50 g.', '3.50'],
      ['392', 'Ohm', 'Desodorante Perfumado. Cont. 50 g.', '3.50'],
      ['821', 'Temptation Black', 'Desodorante Perfumado. Cont. 50 g.', '3.50'],
      ['390', 'Solo', 'Desodorante Perfumado. Cont. 50 g.', '3.50'],
    ]);
  });

  it('C12 p. 109: el «+» de «SPF 50+» no convierte un producto en un set', () => {
    const [gel] = leer(109, [
      l('US$ 22.50', 357, 73, 14),
      l('P. Normal US$ 45.00', 357, 83),
      l('Total Block', 357, 103),
      l('Dermafusión', 357, 113),
      l('Gel Velvet SPF 50+', 357, 123),
      l('Cont. 50 ml', 357, 133),
      l('CÓD. 743', 357, 143),
    ]);
    expect(gel).toMatchObject({ codigo: '743', nombre: 'Total Block Dermafusión Gel Velvet SPF 50+', precio: '22.50' });
  });
});
