import { describe, expect, it } from 'vitest';
import { calcularAdvertencias, esNombreDudoso } from './advertencias.js';
import { separarPreciosPegados } from './perfil-leonisa.js';
import { extraerBorradoresYanbal } from './perfil-yanbal.js';
import type { BloqueTexto, PaginaTexto } from './texto-pagina.js';

/**
 * D-159: «nombre dudoso» resuelto con lo que el PDF sí dice. Fragmentos reproducidos a mano de
 * las campañas 12 y 13 de Yanbal y de Leonisa, con la fuente de cada tramo (N = negrita, como
 * «CÓD.»; R = letra normal de la descripción).
 */
const NEGRITA = 'N';
const NORMAL = 'R';

function l(texto: string, x0: number, base: number, altura = 8, tramos?: [string, string][]): BloqueTexto {
  const partes = tramos ?? [[texto, NEGRITA]];
  return {
    texto,
    x0,
    x1: x0 + texto.length * altura * 0.5,
    y0: base - altura,
    y1: base,
    altura,
    tramos: partes.map(([t, fuente]) => ({ texto: t, fuente })),
  };
}

/** Línea escrita toda en letra normal. */
const r = (texto: string, x0: number, base: number, altura = 8) => l(texto, x0, base, altura, [[texto, NORMAL]]);

function pagina(numero: number, bloques: BloqueTexto[]): PaginaTexto {
  return { numero, ancho: 510, alto: 708, bloques };
}

const resumen = (paginas: PaginaTexto[]) =>
  extraerBorradoresYanbal(paginas).map((b) => ({
    codigo: b.codigo,
    nombre: b.nombre,
    descripcion: b.descripcion,
    dudoso: b.advertencias.includes('NOMBRE_DUDOSO'),
  }));

describe('D-159: el nombre va en negrita y la descripción en letra normal (Yanbal)', () => {
  it('C13 p. 82: «Crema Reparadora Intensiva» y su descripción en la misma línea se separan', () => {
    const [crema] = resumen([
      pagina(82, [
        l('4. Crema Reparadora', 340, 546),
        l('Intensiva Acción antiarrugas y', 340, 556, 8, [
          ['Intensiva', NEGRITA],
          [' Acción antiarrugas y', NORMAL],
        ]),
        r('reafirmante intensiva: redefine', 340, 566),
        r('el contorno del rostro y rellena', 340, 576),
        r('la piel. Para noche.', 340, 586),
        r('Cont. 45 g', 340, 596),
        l('OFERTA', 340, 611, 6),
        l('US$ 50.00', 340, 626, 14),
        l('35% dscto.', 340, 641, 14),
        r('P. Normal US$ 77.00', 340, 651),
        l('CÓD. 143', 340, 663),
      ]),
    ]);
    expect(crema).toEqual({
      codigo: '143',
      nombre: 'Crema Reparadora Intensiva',
      descripcion:
        'Acción antiarrugas y reafirmante intensiva: redefine el contorno del rostro y rellena la piel. Para noche. Cont. 45 g.',
      dudoso: false,
    });
  });

  it('un nombre que ya se leía bien no cambia aunque siga texto en letra normal («Indómito» / «Wood Essence»)', () => {
    const [perfume] = resumen([
      pagina(127, [
        l('Indómito', 408, 77),
        r('Wood Essence', 408, 87),
        r('Cont. 75 ml', 408, 97),
        l('CÓD. 224', 408, 110),
        l('US$ 39.00', 408, 125, 14),
      ]),
    ]);
    expect(perfume.nombre).toBe('Indómito Wood Essence');
  });

  it('C13 p. 7: salta la etiqueta «A TAN SOLO» entre el precio y el nombre', () => {
    const [aretes] = resumen([
      pagina(7, [
        l('2. Aretes Ccori', 187, 563),
        r('Bañados en oro amarillo brillante', 187, 573),
        r('de 24 quilates con finos', 187, 583),
        r('cristales. Largo aprox. 2.1 cm.', 187, 593),
        r('Con poste.', 187, 603),
        l('A TAN SOLO', 187, 615, 6),
        l('US$ 14.00', 187, 630, 14),
        r('P. Normal US$ 24.00', 187, 640),
        l('CÓD. 43488', 187, 650),
      ]),
    ]);
    expect(aretes).toEqual({
      codigo: '43488',
      nombre: 'Aretes Ccori',
      descripcion: 'Bañados en oro amarillo brillante de 24 quilates con finos cristales. Largo aprox. 2.1 cm. Con poste.',
      dudoso: false,
    });
  });

  it('C13 p. 86: el nombre y la descripción en la columna de la izquierda del precio', () => {
    const borradores = resumen([
      pagina(86, [
        l('Óleo Reparación Intensa', 51, 529),
        l('Suero Antioxidante Iluminador', 255, 529),
        r('Alto poder antiedad, nutritivo y', 51, 539),
        r('Previene el envejecimiento prematuro y ayuda', 255, 539),
        r('antioxidante que actúa contra arrugas,', 51, 549),
        r('a recuperar la apariencia joven de la piel,', 255, 549),
        r('flacidez y descolgamiento.', 51, 559),
        r('brindando luminosidad y uniformidad.', 255, 559),
        r('Cont. 30 ml', 51, 569),
        r('Cont. 30 ml', 255, 569),
        l('OFERTA', 153, 584, 6),
        l('OFERTA', 357, 584, 6),
        l('US$ 35.70', 153, 599, 14),
        l('US$ 35.70', 357, 599, 14),
        l('35% dscto.', 153, 614, 14),
        l('35% dscto.', 357, 614, 14),
        r('P. Normal US$ 55.00', 153, 624),
        r('P. Normal US$ 55.00', 357, 624),
        l('CÓD. 161', 153, 637),
        l('CÓD. 74', 357, 637),
      ]),
    ]);
    expect(borradores.map((b) => [b.codigo, b.nombre, b.dudoso])).toEqual([
      ['161', 'Óleo Reparación Intensa', false],
      ['74', 'Suero Antioxidante Iluminador', false],
    ]);
    expect(borradores[0].descripcion).toBe(
      'Alto poder antiedad, nutritivo y antioxidante que actúa contra arrugas, flacidez y descolgamiento. Cont. 30 ml.',
    );
  });

  it('C12 p. 43: cada «TALLA n CÓD.» de abajo toma el nombre de la de arriba, con su talla', () => {
    const borradores = resumen([
      pagina(43, [
        l('4. Sortija Brilia', 400, 590),
        l('OFERTA', 400, 612, 6),
        l('US$ 34.00 c/u', 400, 627, 14),
        r('P. Normal US$ 43.00', 400, 637),
        l('TALLA 6 CÓD. 43846', 400, 650),
        l('TALLA 7 CÓD. 43847', 400, 660),
        l('TALLA 8 CÓD. 43848', 400, 669),
      ]),
    ]);
    expect(borradores.map((b) => [b.codigo, b.nombre, b.dudoso])).toEqual([
      ['43846', 'Sortija Brilia – Talla 6', false],
      ['43847', 'Sortija Brilia – Talla 7', false],
      ['43848', 'Sortija Brilia – Talla 8', false],
    ]);
  });

  it('C13 p. 98: el tono sobre el código y el producto bajo el precio compartido («BB Lips – Natural»)', () => {
    const borradores = resumen([
      pagina(98, [
        l('A TAN SOLO', 17, 25, 11),
        l('US$ 7.00 c/u', 17, 47, 14),
        r('P. Normal US$ 14.00', 17, 57),
        l('BB Lips', 17, 77),
        r('Cont. 3.80 g', 17, 87),
        l('Natural', 18, 651, 9),
        l('Black Cherry', 343, 651, 9),
        l('CÓD. 170', 18, 681),
        l('CÓD. 1815', 343, 681),
      ]),
    ]);
    expect(borradores.map((b) => [b.codigo, b.nombre, b.dudoso])).toEqual([
      ['170', 'BB Lips – Natural', false],
      ['1815', 'BB Lips – Black Cherry', false],
    ]);
  });

  it('C13 p. 77: con viñetas de descripción arriba, el nombre es el tramo en la fuente de «CÓD.»', () => {
    const [rimel] = resumen([
      pagina(77, [
        l('Alarga, define, da volumen', 68, 560, 10, [['Alarga, define, da volumen', NORMAL]]),
        r('y rizado de larga duración.', 74, 570),
        l('No mancha ni transfiere.', 68, 584, 10, [['No mancha ni transfiere.', NORMAL]]),
        l('Ya! Rímel a Prueba de Agua', 68, 602),
        r('Cont. 7.50 g', 68, 612),
        l('OFERTA', 68, 624, 6),
        l('US$ 9.60', 68, 639, 14),
        l('40% dscto.', 68, 654, 14),
        r('P. Normal US$ 16.00', 68, 664),
        l('Negro CÓD. 5434', 68, 674),
      ]),
    ]);
    expect(rimel.nombre).toBe('Ya! Rímel a Prueba de Agua');
    expect(rimel.descripcion).toContain('Alarga, define, da volumen y rizado de larga duración');
    expect(rimel.dudoso).toBe(false);
  });
});

/** Línea impresa de lado, como la entrega el lector de PDF en `girados`. */
const lado = (texto: string, x: number, y1 = 523, largo = 30): BloqueTexto => ({
  texto,
  x0: x - 8,
  x1: x,
  y0: y1 - largo,
  y1,
  altura: 8,
  girado: true,
});

describe('D-159: tonos y códigos impresos de lado (C13 p. 75)', () => {

  it('cada código toma el tono de las columnas de su izquierda y el producto de la oferta «c/u»', () => {
    const pag: PaginaTexto = {
      ...pagina(75, [
        l('A TAN SOLO', 408, 25, 11),
        l('US$ 9.50 c/u', 408, 47, 14),
        r('P. Normal US$ 19.00', 408, 57),
        l('Ya! Barra Multiusos', 408, 77),
        r('Cont. 5.50 g', 408, 87),
      ]),
      girados: [
        lado('Bronce', 159),
        lado('CÓD. 5442', 169),
        lado('Sunset', 194),
        lado('Bronzer', 204),
        lado('CÓD. 6261', 214),
      ],
    };
    const borradores = extraerBorradoresYanbal([pag]);
    expect(borradores.map((b) => [b.codigo, b.nombre, b.precio, b.precioNormal])).toEqual([
      ['5442', 'Ya! Barra Multiusos – Bronce', '9.50', '19.00'],
      ['6261', 'Ya! Barra Multiusos – Sunset Bronzer', '9.50', '19.00'],
    ]);
    expect(borradores.every((b) => !b.advertencias.includes('NOMBRE_DUDOSO'))).toBe(true);
    // El botón va sobre el código (abajo), no se estira hasta el nombre del producto (arriba).
    expect(borradores[0].zona?.y).toBeGreaterThan(60);
  });

  it('sin una oferta «c/u» en la página no se inventa el producto ni el precio', () => {
    const pag: PaginaTexto = { ...pagina(75, [l('Ya! Barra Multiusos', 408, 77)]), girados: [lado('Bronce', 159), lado('CÓD. 5442', 169)] };
    expect(extraerBorradoresYanbal([pag])).toEqual([]);
  });
});

describe('D-159: nombres largos que no son dudosos', () => {
  it('un SET armado con sus partes puede pasar de 80 letras si cada parte es corta', () => {
    const set = 'Set: Ccori Rosé Parfum 50 ml + Loción Perfumada 200 ml + Desodorante Perfumado 50 g';
    expect([...set].length).toBeGreaterThan(80);
    expect(esNombreDudoso(set)).toBe(false);
    expect(esNombreDudoso(`Set: ${'x'.repeat(90)} + Loción`)).toBe(true);
  });

  it('el color y la talla de Leonisa no cuentan para el largo del nombre', () => {
    const polo = 'Polo fred perry con abertura a los lados y pechera con 4 botones · Verde Medi · Talla XL';
    expect(esNombreDudoso(polo)).toBe(false);
    expect(calcularAdvertencias({ codigo: '07328', nombre: polo, precio: null, precioNormal: null })).not.toContain(
      'NOMBRE_DUDOSO',
    );
    expect(esNombreDudoso(`${'Polo '.repeat(20)}· Rojo`)).toBe(true);
  });
});

describe('D-159: Leonisa p. 54, precio pegado a la línea de la otra columna', () => {
  it('«• Levanta glúteos. $38.99» se separa: el precio vuelve a su columna', () => {
    const pegada: BloqueTexto = {
      texto: '• Levanta glúteos. $38.99',
      x0: 244,
      x1: 379,
      y0: 644,
      y1: 660,
      altura: 16,
      tramos: [
        { texto: '• ', fuente: 'a', x0: 244 },
        { texto: 'Levanta glúteos.', fuente: 'b', x0: 251 },
        { texto: ' $38.99', fuente: 'a', x0: 324 },
      ],
    };
    const [viñeta, precio] = separarPreciosPegados([pegada]);
    expect(viñeta.texto).toBe('• Levanta glúteos.');
    expect(precio).toMatchObject({ texto: '$38.99', x0: 324, y1: 660 });
  });

  it('un precio en su propia columna o sin tramos no se toca', () => {
    const sola: BloqueTexto = { texto: '$20.99', x0: 29, x1: 84, y0: 318, y1: 334, altura: 16 };
    expect(separarPreciosPegados([sola])).toEqual([sola]);
  });
});

describe('D-164: listas con nombre general y aromas (C13 p. 3 y 4)', () => {
  it('cada aroma se llama «tipo + aroma» y lleva la frase de la cabecera como descripción', () => {
    const borradores = resumen([
      pagina(3, [
        r('Piel luminosa', 34, 498),
        r('y perfumada,', 34, 508),
        r('¡el toque final', 34, 518),
        r('para celebrar!', 34, 528),
        l('EDICIÓN LIMITADA', 36, 545, 7),
        l('Lociones de Seda', 34, 558),
        l('OFERTA US$ 10.50', 34, 568, 6),
        l('Magnolia y Vainilla', 34, 578),
        l('CÓD. 864', 34, 588),
        l('Ámbar y Miel', 34, 598),
        l('CÓD. 862', 34, 608),
        l('Rosa y Musk', 34, 618),
        l('CÓD. 863', 34, 628),
        r('Pág. 111', 34, 638),
      ]),
    ]);
    expect(borradores.map((b) => [b.codigo, b.nombre, b.descripcion])).toEqual([
      ['864', 'Loción de Seda Magnolia y Vainilla', 'Piel luminosa y perfumada, ¡el toque final para celebrar!'],
      ['862', 'Loción de Seda Ámbar y Miel', 'Piel luminosa y perfumada, ¡el toque final para celebrar!'],
      ['863', 'Loción de Seda Rosa y Musk', 'Piel luminosa y perfumada, ¡el toque final para celebrar!'],
    ]);
  });

  it('si el aroma ya trae el nombre («Te Deseo Felicidad») queda así; con el código en la línea también sirve', () => {
    const colonias = resumen([
      pagina(3, [
        r('Regala tus mejores', 391, 200),
        r('deseos con aromas', 391, 210),
        r('irresistibles.', 391, 220),
        l('EDICIÓN LIMITADA', 393, 232, 7),
        l('Colonias Te Deseo', 391, 244),
        l('OFERTA US$ 11.50', 391, 254, 6),
        l('Te Deseo Amor', 391, 264),
        l('COD. 906', 391, 274),
        l('Te Deseo Felicidad', 391, 284),
        l('CÓD. 907', 391, 294),
        r('Pág. 25', 391, 324),
      ]),
    ]);
    expect(colonias.map((b) => [b.codigo, b.nombre])).toEqual([
      ['906', 'Te Deseo Amor'],
      ['907', 'Te Deseo Felicidad'],
    ]);
    const exfoliantes = resumen([
      pagina(4, [
        r('Estas Fiestas,', 221, 405),
        r('disfruta una deliciosa', 221, 415),
        r('experiencia en tu piel.', 221, 425),
        l('NUEVOS', 223, 446, 7),
        l('Azúcar Exfoliante', 221, 459),
        l('Corporal Mix & Chic', 221, 469),
        l('OFERTA US$ 22.00 c/u', 221, 479, 6),
        l('Berry CÓD. 798', 221, 489),
        l('Apple CÓD. 796', 221, 499),
        r('Pág. 114', 221, 519),
      ]),
    ]);
    expect(exfoliantes.map((b) => b.nombre)).toEqual([
      'Azúcar Exfoliante Corporal Mix & Chic Berry',
      'Azúcar Exfoliante Corporal Mix & Chic Apple',
    ]);
  });

  it('las medidas de una bolsa van a la descripción, no al nombre', () => {
    const [bolsa] = resumen([
      pagina(3, [
        l('Bolsa de Regalo', 272, 586),
        r('18 x 26 x 7 cm', 272, 596),
        l('US$ 0.50 CÓD. 60121', 272, 606),
      ]),
    ]);
    expect(bolsa.nombre).toBe('Bolsa de Regalo');
    expect(bolsa.descripcion).toContain('18 x 26 x 7 cm');
  });
});

describe('D-165: tira de tonos (cada código con su tono justo encima)', () => {
  it('C13 p. 51: el código que cae bajo el precio también lleva su tono («Golden Wish»)', () => {
    const esmaltes = resumen([
      pagina(51, [
        l('2. Esmalte de Uñas', 204, 542),
        r('Cont. 8 ml', 204, 552),
        l('OFERTA', 204, 562, 6),
        l('US$ 6.00 c/u', 204, 577, 14),
        r('Pure Gold', 77, 640),
        r('Ever Green', 153, 640),
        r('Golden Wish', 226, 640),
        r('Golden Orange', 300, 640),
        l('CÓD. 787', 77, 650),
        l('CÓD. 786', 153, 650),
        l('CÓD. 788', 226, 650),
        l('CÓD. 785', 300, 650),
      ]),
    ]);
    expect(esmaltes.map((b) => [b.codigo, b.nombre, b.descripcion?.split('.')[0]])).toEqual([
      ['787', 'Esmalte de Uñas', 'Tono: Pure Gold'],
      ['786', 'Esmalte de Uñas', 'Tono: Ever Green'],
      ['788', 'Esmalte de Uñas', 'Tono: Golden Wish'],
      ['785', 'Esmalte de Uñas', 'Tono: Golden Orange'],
    ]);
  });

  it('C13 p. 99: con una fila de títulos encima, cada código toma su producto y su precio', () => {
    const cremas = extraerBorradoresYanbal([
      pagina(99, [
        l('BB Cream Matificante', 68, 478),
        r('Matifica y controla el brillo. SPF 30. Cont. 30 ml', 68, 488),
        l('BB Cream Antiedad', 356, 478),
        r('Piel rejuvenecida al instante. SPF 30. Cont. 30 ml', 356, 488),
        l('OFERTA', 68, 568, 6),
        l('OFERTA', 356, 568, 6),
        l('US$ 20.40', 68, 583, 14),
        l('US$ 24.00', 356, 583, 14),
        l('BB Cream Matificante', 43, 651, 9),
        l('BB Cream Antiedad', 389, 651, 9),
        r('Claro', 34, 681),
        r('Mediano', 102, 681),
        r('Claro', 358, 681),
        r('Mediano', 442, 681),
        l('CÓD. 174', 34, 691),
        l('CÓD. 67', 102, 691),
        l('CÓD. 6399', 358, 691),
        l('CÓD. 6400', 442, 691),
      ]),
    ]);
    expect(cremas.map((b) => [b.codigo, b.nombre, b.descripcion?.split('.')[0], b.precio?.toString()])).toEqual([
      ['174', 'BB Cream Matificante', 'Tono: Claro', '20.40'],
      ['67', 'BB Cream Matificante', 'Tono: Mediano', '20.40'],
      ['6399', 'BB Cream Antiedad', 'Tono: Claro', '24.00'],
      ['6400', 'BB Cream Antiedad', 'Tono: Mediano', '24.00'],
    ]);
  });

  it('C12 p. 56: «Hidratante» bajo «Base Hidratante y Base Matificante» con su tono de grupo', () => {
    const bases = resumen([
      pagina(56, [
        l('Base Hidratante y Base Matificante', 51, 589, 11),
        r('N: Tonos Neutros', 17, 635),
        r('C: Tonos Cálidos', 85, 635),
        l('1N', 17, 648),
        l('2N', 113, 648),
        l('2C', 213, 648),
        r('Hidratante', 17, 661),
        r('Hidratante', 113, 661),
        r('Hidratante', 213, 661),
        l('CÓD. 5187', 17, 671),
        l('CÓD. 5188', 113, 671),
        l('CÓD. 5189', 213, 671),
      ]),
    ]);
    expect(bases.map((b) => [b.codigo, b.nombre, b.descripcion])).toEqual([
      ['5187', 'Base Hidratante', 'Tono: 1N (Tonos Neutros).'],
      ['5188', 'Base Hidratante', 'Tono: 2N (Tonos Neutros).'],
      ['5189', 'Base Hidratante', 'Tono: 2C (Tonos Cálidos).'],
    ]);
  });

  it('C13 p. 73: colores sueltos de la única ficha sin código se llaman «Esmalte de Uñas» con su tono', () => {
    const pagina73 = resumen([
      pagina(73, [
        l('2 X 1', 408, 27, 14),
        l('US$ 10.00', 408, 49, 14),
        r('Pasión', 445, 208),
        l('CÓD. 4729', 445, 218),
        r('Iconic 67', 445, 265),
        l('CÓD. 6415', 445, 275),
        r('Arena', 378, 425),
        l('CÓD. 5057', 378, 435),
        r('Lila & Rosé', 378, 532),
        l('CÓD. 4180', 378, 542),
        r('Amantes de', 445, 469),
        r('Medianoche', 445, 479),
        l('CÓD. 4167', 445, 489),
        l('1. Base', 68, 616),
        l('2. Esmalte', 170, 616),
        l('Fortalecedora', 68, 626),
        l('de Uñas', 170, 626),
        l('de Uñas', 68, 636),
        r('Cont. 8 ml', 170, 636),
        r('Cont. 8 ml', 68, 646),
        l('CÓD. 4854', 68, 659),
      ]),
    ]);
    expect(pagina73.map((b) => [b.codigo, b.nombre, b.descripcion])).toEqual([
      ['4729', 'Esmalte de Uñas', 'Tono: Pasión. Cont. 8 ml.'],
      ['6415', 'Esmalte de Uñas', 'Tono: Iconic 67. Cont. 8 ml.'],
      ['5057', 'Esmalte de Uñas', 'Tono: Arena. Cont. 8 ml.'],
      ['4167', 'Esmalte de Uñas', 'Tono: Amantes de Medianoche. Cont. 8 ml.'],
      ['4180', 'Esmalte de Uñas', 'Tono: Lila & Rosé. Cont. 8 ml.'],
      ['4854', 'Base Fortalecedora de Uñas', 'Cont. 8 ml.'],
    ]);
  });
});

describe('D-166: frase antes del nombre y productos gratis a la descripción', () => {
  it('C13 p. 2: «Un aroma inolvidable para celebrar. Ícono» se llama «Ícono»; «Gratis Loción Perfumada» va a la descripción', () => {
    const [icono] = resumen([
      pagina(2, [
        r('Un aroma inolvidable', 323, 310),
        r('para celebrar.', 323, 320),
        l('Ícono', 323, 332),
        r('Eau de Parfum', 323, 342),
        r('Gratis Loción Perfumada', 323, 352),
        l('OFERTA US$ 32.00 CÓD. 2191', 323, 362, 6),
      ]),
    ]);
    expect(icono.nombre).toBe('Ícono');
    expect(icono.descripcion).toContain('Un aroma inolvidable para celebrar.');
    expect(icono.descripcion).toContain('¡GRATIS! Loción Perfumada.');
  });

  it('C13 p. 7: el bloque «¡GRATIS!» bajo el código va a la descripción del producto que lo trae', () => {
    const [ccori] = resumen([
      pagina(7, [
        l('US$ 37.00', 391, 95, 14),
        l('1. Ccori', 391, 125),
        r('Parfum', 391, 135),
        r('Cont. 50 ml', 391, 145),
        l('CÓD. 231', 391, 157),
        l('+', 391, 172, 14),
        l('¡GRATIS!', 391, 187, 14),
        l('Loción Perfumada', 391, 207),
        r('Cont. 200 ml', 391, 217),
        r('Por la compra de cada', 391, 227),
        r('Ccori Parfum.', 391, 237),
      ]),
    ]);
    expect(ccori.nombre).toBe('Ccori');
    expect(ccori.descripcion).toContain('¡GRATIS! Loción Perfumada. Cont. 200 ml. Por la compra de cada Ccori Parfum.');
  });

  it('una marca corta con signo («Ya! Labial Mate») no es una frase: el nombre queda igual', () => {
    const [labial] = resumen([pagina(78, [l('Ya! Labial Mate', 68, 500), l('US$ 9.00 CÓD. 5438', 68, 510)])]);
    expect(labial.nombre).toBe('Ya! Labial Mate');
  });
});

describe('D-168: limpieza de nombres', () => {
  it('«OFERTA MILLONARIA» y «¡NUEVO! OFERTA DE LANZAMIENTO» son el título de la oferta, no el nombre', () => {
    const [temptation] = resumen([
      pagina(17, [
        l('OFERTA', 391, 27, 14),
        l('MILLONARIA', 391, 42, 14),
        l('50%', 391, 70, 24),
        l('dscto.', 391, 85, 14),
        l('US$ 30.00', 391, 110, 14),
        r('P. Normal US$ 60.00', 391, 120),
        l('1. Temptation', 391, 140),
        r('Eau de Parfum', 391, 150),
        r('Cont. 50 ml', 391, 160),
        l('CÓD. 238', 391, 173),
      ]),
    ]);
    expect(temptation.nombre).toBe('Temptation');
    const [rimel] = resumen([
      pagina(61, [
        l('¡NUEVO!', 406, 28, 20),
        l('OFERTA DE', 408, 73, 11),
        l('LANZAMIENTO', 408, 85, 11),
        l('US$ 11.00', 408, 107, 14),
        r('P. Normal US$ 20.00', 408, 132),
        l('Max Impact Rímel', 408, 152),
        l('Máximo Volumen y', 408, 162),
        l('Alargamiento', 408, 172),
        r('Cont. 11 g', 408, 182),
        l('CÓD. 4725', 408, 195),
      ]),
    ]);
    expect(rimel.nombre).toBe('Max Impact Rímel Máximo Volumen y Alargamiento');
  });

  it('lista numerada bajo el tipo de producto: «Desodorante Aerosol Clinical», con el contenido', () => {
    const desodorantes = resumen([
      pagina(121, [
        l('A TAN SOLO', 408, 25, 11),
        l('US$ 6.50 c/u', 408, 47, 14),
        r('P. Normal US$ 13.00', 408, 57),
        l('Desodorante Aerosol', 408, 77),
        r('Cont. 150 ml', 408, 87),
        l('1. Clinical CÓD. 733', 408, 97),
        l('2. Aclarante CÓD. 732', 408, 107),
      ]),
    ]);
    expect(desodorantes.map((b) => [b.nombre, b.descripcion])).toEqual([
      ['Desodorante Aerosol Clinical', 'Cont. 150 ml.'],
      ['Desodorante Aerosol Aclarante', 'Cont. 150 ml.'],
    ]);
  });

  it('el tipo puede ir encima del precio, debajo de la lista o a su izquierda; el plural pasa a singular', () => {
    const cremas = resumen([
      pagina(116, [
        l('Crema para Cuerpo', 357, 557),
        r('Cont. 400 ml', 357, 567),
        l('OFERTA', 357, 579, 6),
        l('US$ 17.40 c/u', 357, 594, 14),
        r('P. Normal US$ 29.00', 357, 619),
        l('1. Uña de Gato CÓD. 304', 357, 644),
        l('2. Cacao CÓD. 634', 357, 654),
      ]),
    ]);
    expect(cremas.map((b) => b.nombre)).toEqual(['Crema para Cuerpo Uña de Gato', 'Crema para Cuerpo Cacao']);
    const batidos = resumen([
      pagina(114, [
        l('1. Apple CÓD. 800', 147, 574),
        l('2. Berry CÓD. 799', 147, 584),
        l('3. Mango CÓD. 801', 147, 594),
        l('Mix & Chic Batido', 147, 612),
        l('Hidratante Corporal', 147, 622),
        r('Cont. 400 ml', 147, 632),
        l('OFERTA', 147, 645, 6),
        l('US$ 14.80 c/u', 147, 660, 14),
      ]),
    ]);
    expect(batidos.map((b) => b.nombre)).toEqual([
      'Mix & Chic Batido Hidratante Corporal Apple',
      'Mix & Chic Batido Hidratante Corporal Berry',
      'Mix & Chic Batido Hidratante Corporal Mango',
    ]);
    const rollOn = resumen([
      pagina(121, [
        l('Desodorantes Perfumados', 42, 599),
        r('Cont. 50 g', 42, 609),
        l('A TAN SOLO', 42, 622, 6),
        l('US$ 4.00', 42, 637, 14),
        l('1. Clinical CÓD. 516', 153, 599),
        l('2. Sensitive CÓD. 613', 153, 612),
      ]),
    ]);
    expect(rollOn.map((b) => b.nombre)).toEqual(['Desodorante Perfumado Clinical', 'Desodorante Perfumado Sensitive']);
  });

  it('sin asteriscos de nota y con las medidas de la joya en la descripción', () => {
    const [esponja] = resumen([pagina(58, [l('Esponja*', 68, 500), l('US$ 5.00 CÓD. 60098', 68, 510)])]);
    expect(esponja.nombre).toBe('Esponja');
    const [astra] = resumen([
      pagina(35, [
        l('Colección Astra Collar (largo aprox. 41 a 47 cm, dije 1.6 cm) y aretes', 68, 500),
        r('con pasador (aprox. 2.8 cm).', 68, 510),
        l('US$ 45.00 CÓD. 43916', 68, 520),
      ]),
    ]);
    expect(astra.nombre).toBe('Colección Astra Collar y aretes');
    expect(astra.descripcion).toBe('Collar (largo aprox. 41 a 47 cm, dije 1.6 cm) y aretes con pasador (aprox. 2.8 cm).');
  });
});

describe('D-170: letras, códigos sin «CÓD.» y ofertas «2 X 1»', () => {
  it('C13 p. 47: cada letra es un código del mismo producto, con su precio; las columnas no se mezclan', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(47, [
        l('4. Collar Inicial Dorezzi', 272, 495),
        r('Largo aprox. 41 a 46 cm.', 272, 505),
        l('OFERTA', 272, 528, 6),
        l('US$ 28.00 c/u', 272, 543, 14),
        r('P. Normal US$ 35.00', 272, 553),
        l('CÓD. A 43231, B 43232,', 272, 562, 7),
        l('C 43233, D 43234.', 272, 571, 7),
        l('5. Pulsera Inicial Doretti', 391, 495),
        r('Largo aprox. 15 a 18 cm.', 391, 505),
        l('OFERTA', 391, 528, 6),
        l('US$ 27.00 c/u', 391, 543, 14),
        r('P. Normal US$ 34.00', 391, 553),
        l('CÓD. A 43490, B 43491,', 391, 562, 7),
        l('Z 43514.', 391, 571, 7),
      ]),
    ]);
    expect(borradores.map((b) => [b.codigo, b.nombre, b.precio, b.precioNormal])).toEqual([
      ['43231', 'Collar Inicial Dorezzi – A', '28.00', '35.00'],
      ['43232', 'Collar Inicial Dorezzi – B', '28.00', '35.00'],
      ['43233', 'Collar Inicial Dorezzi – C', '28.00', '35.00'],
      ['43234', 'Collar Inicial Dorezzi – D', '28.00', '35.00'],
      ['43490', 'Pulsera Inicial Doretti – A', '27.00', '34.00'],
      ['43491', 'Pulsera Inicial Doretti – B', '27.00', '34.00'],
      ['43514', 'Pulsera Inicial Doretti – Z', '27.00', '34.00'],
    ]);
  });

  it('C13 p. 28: el número final es el código si los vecinos de la lista llevan «CÓD.»; si no, no se inventa', () => {
    const precio = [l('US$ 3.50 c/u', 17, 547, 14), r('P. Normal US$ 7.00', 17, 557)];
    const lista = extraerBorradoresYanbal([
      pagina(28, [
        ...precio,
        l('3. Gaïa CÓD. 354', 34, 617),
        l('4. Ccori Rosé 505', 34, 627),
        l('5. Osadía CÓD. 358', 34, 637),
      ]),
    ]);
    expect(lista.map((b) => [b.codigo, b.nombre, b.precio])).toEqual([
      ['354', 'Gaïa', '3.50'],
      ['505', 'Ccori Rosé', '3.50'],
      ['358', 'Osadía', '3.50'],
    ]);
    const brochas = extraerBorradoresYanbal([pagina(58, [l('1. Brocha para base N° 101', 340, 322), l('2. Brocha para polvos N° 102', 340, 330)])]);
    expect(brochas.filter((b) => b.codigo !== null)).toEqual([]);
  });

  it('C13 p. 27 y 137: «2 X 1» marca los códigos de la oferta, con precio propio o compartido', () => {
    const colonias = extraerBorradoresYanbal([
      pagina(27, [
        l('2 X 1', 408, 26, 14),
        l('US$ 26.00', 408, 48, 14),
        l('Mix & Chic', 408, 68),
        r('Colonia', 408, 78),
        r('Cont. 200 ml', 408, 88),
        l('1. Mix & Chic Mango', 408, 127),
        l('Tonic CÓD. 2190', 408, 137),
        l('2. Mix & Chic Berry', 408, 151),
        l('Tonic CÓD. 2189', 408, 161),
      ]),
    ]);
    expect(colonias.map((b) => [b.codigo, b.nombre, b.precio])).toEqual([
      ['2190', 'Mix & Chic Mango Tonic', '26.00'],
      ['2189', 'Mix & Chic Berry Tonic', '26.00'],
    ]);
    expect(colonias.every((b) => b.advertencias.includes('OFERTA_DOS_POR_UNO'))).toBe(true);
    const musk = extraerBorradoresYanbal([
      pagina(137, [
        l('2 X 1', 408, 27, 14),
        l('US$ 50.00', 408, 49, 14),
        l('Musk', 408, 69),
        r('Cont. 100 ml', 408, 89),
        l('CÓD. 216', 408, 102),
        r('Pide 1, recibe 2.', 408, 116),
        // Otro producto de la página, con su precio aparte: no es de la oferta.
        l('Gaïa', 60, 500),
        l('US$ 20.00', 60, 515, 14),
        l('CÓD. 299', 60, 530),
      ]),
    ]);
    expect(musk.map((b) => [b.codigo, b.advertencias.includes('OFERTA_DOS_POR_UNO')])).toEqual([
      ['216', true],
      ['299', false],
    ]);
  });

  it('C13 p. 78: con el precio pegado al título de lado, cada cuadrícula lleva su propia ficha', () => {
    const tono = (nombre: string, codigo: string, x: number, y: number) => [l(nombre, x, y), l(`CÓD. ${codigo}`, x, y + 10)];
    const labiales = extraerBorradoresYanbal([
      {
        ...pagina(78, [
          l('US$ 6.00', 17, 47, 14),
          l('c/u', 17, 62, 14),
          r('P. Normal US$ 12.00', 17, 72),
          l('Ya! Labial Mate', 17, 92),
          r('Cont. 2 g', 17, 102),
          ...tono('Canela', '5438', 75, 264),
          ...tono('Caramelo', '6263', 158, 264),
          ...tono('Cereza', '5440', 233, 264),
          l('Ya! Labial Hidratante', 136, 453),
          r('Cont. 3.60 g', 136, 463),
          l('OFERTA', 136, 475, 6),
          l('Comienza a MaquiYArteUS$ 6.00', 30, 490, 24),
          l('40% dscto.', 136, 505, 14),
          r('P. Normal US$ 10.00', 136, 515),
          ...tono('Alma Nude', '6139', 73, 585),
          ...tono('Rojo Corazón', '6135', 158, 585),
          ...tono('Marrón Chocolate', '6136', 238, 585),
          ...tono('Rosa Natural', '6137', 74, 645),
        ]),
        girados: [l('Comienza a MaquiYArte', 30, 490, 24)],
      },
    ]);
    const hidratantes = labiales.filter((b) => b.nombre === 'Ya! Labial Hidratante');
    expect(hidratantes.map((b) => b.codigo).toSorted()).toEqual(['6135', '6136', '6137', '6139']);
    expect(hidratantes.every((b) => b.precio === '6.00' && b.precioNormal === '10.00')).toBe(true);
    expect(hidratantes.find((b) => b.codigo === '6136')?.descripcion).toBe('Tono: Marrón Chocolate. Cont. 3.60 g.');
    expect(labiales.filter((b) => ['5438', '6263', '5440'].includes(b.codigo ?? '')).every((b) => b.precioNormal === '12.00')).toBe(true);
  });

  it('C13 p. 28: la lista lejos de la oferta lleva el tipo de producto de su título', () => {
    const lista = extraerBorradoresYanbal([
      pagina(28, [
        l('US$ 3.50 c/u', 17, 47, 14),
        r('P. Normal US$ 7.00', 17, 57),
        l('Desodorante', 17, 77),
        l('Perfumado Roll on', 17, 87),
        r('Cont. 50 g', 17, 97),
        l('3. Gaïa CÓD. 354', 34, 617),
        l('4. Ccori Rosé 505', 34, 627),
        l('5. Osadía CÓD. 358', 34, 637),
      ]),
    ]);
    // D-175: el nombre es la fragancia y el tipo va en la descripción.
    expect(lista.map((b) => b.nombre)).toEqual(['Gaïa', 'Ccori Rosé', 'Osadía']);
    expect(lista.every((b) => b.descripcion?.startsWith('Desodorante Perfumado Roll on.'))).toBe(true);
  });
});
