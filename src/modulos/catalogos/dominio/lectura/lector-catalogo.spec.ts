import type { BloqueTexto, PaginaTexto } from './texto-pagina.js';
import { leerCatalogo } from './lector-catalogo.js';
import { extraerBorradoresLeonisa } from './perfil-leonisa.js';
import { extraerBorradoresYanbal } from './perfil-yanbal.js';
import { normalizarPrecio } from './precio-catalogo.js';

/**
 * Fragmentos reproducidos a mano de las páginas de referencia (D-49, D-55):
 * el PDF real no se versiona. Las coordenadas son las del PDF original
 * (puntos, origen arriba a la izquierda); el ancho se estima por caracteres.
 */
function l(texto: string, x0: number, base: number, altura = 8): BloqueTexto {
  return {
    texto,
    x0,
    x1: x0 + texto.length * altura * 0.5,
    y0: base - altura,
    y1: base,
    altura,
  };
}

function pagina(numero: number, bloques: BloqueTexto[]): PaginaTexto {
  return { numero, ancho: 510, alto: 708, bloques };
}

describe('RF-PRO-01: perfil Yanbal (páginas de referencia)', () => {
  it('oferta top con gratis: precio vigente y normal, nombre entre el precio y el código, «Cont.» a la descripción', () => {
    const [borrador, ...resto] = extraerBorradoresYanbal([
      pagina(9, [
        l('50%', 357, 33, 24),
        l('dscto.', 357, 48, 14),
        l('US$ 41.00', 357, 73, 14),
        l('P. Normal US$ 82.00', 357, 83),
        l('Sofisticación en', 68, 86, 21),
        l('Liberatta', 357, 103),
        l('Parfum', 357, 113),
        l('Cont. 50 ml', 357, 123),
        l('CÓD. 236', 357, 136),
        l('+', 357, 151, 14),
        l('¡GRATIS!', 357, 166, 14),
        l('Hydra-Lip Líquido Mate', 357, 186),
        l('Caramel Nude', 357, 196),
        l('OFERTA TOP + GRATIS', 493, 255, 24),
      ]),
    ]);

    expect(resto).toHaveLength(0);
    expect(borrador).toMatchObject({
      pagina: 9,
      codigo: '236',
      nombre: 'Liberatta',
      // D-166: el producto gratis va en la descripción del que lo trae.
      descripcion: 'Perfume (Parfum). Cont. 50 ml. ¡GRATIS! Hydra-Lip Líquido Mate Caramel Nude.',
      precio: '41.00',
      precioNormal: '82.00',
      advertencias: ['PRECIO_EN_OFERTA'],
    });
    // D-119: la zona encierra el código y su nombre (en % de la página de 510 × 708).
    const zona = borrador?.zona;
    if (!zona) throw new Error('Falta la zona');
    expect(zona.x).toBeLessThanOrEqual((357 / 510) * 100 + 0.01);
    expect(zona.y).toBeLessThanOrEqual((95 / 708) * 100 + 0.01);
    expect(zona.x + zona.ancho).toBeGreaterThanOrEqual((389 / 510) * 100 - 0.01);
    expect(zona.y + zona.alto).toBeGreaterThanOrEqual((136 / 708) * 100 - 0.01);
    // No llega a los productos de más abajo («¡GRATIS!» empieza en y = 152).
    expect(zona.y + zona.alto).toBeLessThan((152 / 708) * 100);
  });

  it('el diámetro y el contenido pegado al nombre pasan a la descripción, no al nombre (catálogo real, campaña 12)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(50, [
        l('4. Argollas', 136, 579),
        l('Classy Dorezzi', 136, 589),
        l('Diámetro aprox. 2.4 cm.', 136, 599),
        l('Con snap-in.', 136, 609),
        l('OFERTA', 136, 621, 6),
        l('US$ 22.00', 136, 636, 14),
        l('P. Normal US$ 28.00', 136, 646),
        l('CÓD. 39784', 136, 659),
        l('Hidratante Cont. 30 g', 300, 621),
        l('US$ 12.00', 300, 636, 14),
        l('CÓD. 5193', 300, 659),
      ]),
    ]);

    expect(borradores[0]).toMatchObject({
      codigo: '39784',
      nombre: 'Argollas Classy Dorezzi',
      descripcion: 'Diámetro aprox. 2.4 cm. Con snap-in.',
      precio: '22.00',
      precioNormal: '28.00',
    });
    expect(borradores[1]).toMatchObject({
      codigo: '5193',
      nombre: 'Hidratante',
      descripcion: 'Cont. 30 g.',
      precio: '12.00',
    });
  });

  it('joyas numeradas: dos columnas, cada una con su precio, su precio normal y su nombre sin el número', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(33, [
        l('1. Collar Verena', 51, 580),
        l('Largo aprox.', 51, 590),
        l('40 a 48 cm.', 51, 600),
        l('OFERTA', 51, 612, 6),
        l('US$ 104.00', 51, 627, 14),
        l('P. Normal US$ 130.00', 51, 637),
        l('CÓD. 43844', 51, 650),
        l('2. Aretes Verena Largos', 145, 580),
        l('Largo aprox. 4.4 cm.', 145, 590),
        l('Con pasador.', 145, 600),
        l('OFERTA', 145, 612, 6),
        l('US$ 38.00', 145, 627, 14),
        l('P. Normal US$ 48.00', 145, 637),
        l('CÓD. 43858', 145, 650),
      ]),
    ]);

    expect(borradores).toHaveLength(2);
    expect(borradores[0]).toMatchObject({
      codigo: '43844',
      nombre: 'Collar Verena',
      descripcion: 'Largo aprox. 40 a 48 cm.',
      precio: '104.00',
      precioNormal: '130.00',
    });
    expect(borradores[1]).toMatchObject({
      codigo: '43858',
      nombre: 'Aretes Verena Largos',
      precio: '38.00',
      precioNormal: '48.00',
    });
  });

  it('precio y código en bloques seguidos: «OFERTA US$ 0.50» sobre «CÓD.»; la etiqueta «EDICIÓN LIMITADA» no es el nombre', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(3, [
        l('Bolsa de Regalo', 68, 563),
        l('OFERTA US$ 0.50', 68, 573, 6),
        l('CÓD. 60121', 68, 583),
        l('Pág. 5', 68, 593),
        l('EDICIÓN LIMITADA', 391, 242),
        l('Solo EDL', 391, 252),
        l('Parfum', 391, 262),
        l('OFERTA US$ 34.00', 391, 272, 6),
        l('CÓD. 2043', 391, 282),
        l('Pág. 123', 391, 292),
      ]),
    ]);

    expect(borradores).toHaveLength(2);
    const porCodigo = new Map(borradores.map((b) => [b.codigo, b]));
    expect(porCodigo.get('60121')).toMatchObject({
      nombre: 'Bolsa de Regalo',
      precio: '0.50',
      precioNormal: null,
      advertencias: [],
    });
    expect(porCodigo.get('2043')).toMatchObject({
      codigo: '2043',
      nombre: 'Solo',
      precio: '34.00',
    });
  });

  it('D-104: única oferta libre de la página → la toman sus códigos; sin nombre → «Sin nombre» + NOMBRE_DUDOSO; sin código y con precio → SIN_CODIGO', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(25, [
        // El 5.50 es el precio propio del esmalte: la única oferta libre es la de 3.00.
        l('A TAN SOLO', 408, 25, 11),
        l('US$ 3.00', 408, 47, 14),
        l('1. Temptation', 81, 535),
        l('Mujer', 81, 545),
        l('CÓD. 6402', 81, 555),
        l('CÓD. 7777', 200, 600),
        l('Esmate de Uñas', 236, 654),
        l('OFERTA US$ 5.50', 236, 672, 6),
        l('Pág. 54', 236, 682),
      ]),
    ]);

    const porCodigo = new Map(borradores.map((b) => [b.codigo, b]));
    expect(porCodigo.get('6402')).toMatchObject({
      nombre: 'Temptation Mujer',
      precio: '3.00',
      advertencias: ['PRECIO_HEREDADO'],
    });
    expect(porCodigo.get('7777')).toMatchObject({
      nombre: 'Sin nombre (CÓD. 7777)',
      precio: '3.00',
      advertencias: ['PRECIO_HEREDADO', 'NOMBRE_DUDOSO'],
    });
    expect(porCodigo.get(null)).toMatchObject({
      nombre: 'Esmate de Uñas',
      precio: '5.50',
      advertencias: ['SIN_CODIGO'],
    });
  });

  it('no inventa: una página sin «CÓD.» ni precio de oferta no produce borradores', () => {
    expect(
      extraerBorradoresYanbal([
        pagina(1, [l('Regala bienestar con', 52, 640, 21), l('30', 17, 700, 6)]),
      ]),
    ).toEqual([]);
  });
});

describe('RF-PRO-01: perfil Leonisa (páginas de referencia)', () => {
  it('«A. Cover Bra | $48.99 | descripción» con dos referencias: precio, primera referencia como código, VARIAS_REFERENCIAS y referencias en la descripción', () => {
    const [borrador, ...resto] = extraerBorradoresLeonisa([
      pagina(10, [
        l('COVER BRA', 38, 80, 10),
        l('Todo lo tiene, nada le sobra.', 24, 92),
        l('A. Cover Bra', 309, 555, 10),
        l('$48.99', 309, 571, 16),
        l('Con arco. Varillas laterales. PowerSlim en sisa y', 309, 581, 7),
        l('en la base del busto para mayor control. Multiu-', 309, 589, 7),
        l('sos: convencional y cruzado. 3 broches, 4 ajus-', 309, 596, 7),
        l('tes.', 309, 604, 7),
        l('Ref. 011970 / Copa B.', 309, 616),
        l('Tallas', 309, 625, 7),
        l('34', 363, 625, 7),
        l('36', 388, 625, 7),
        l('Blanco', 309, 633, 7),
        l('58149 58156', 357, 633, 7),
        l('Negro', 309, 641, 7),
        l('03525 03533', 357, 641, 7),
        l('Ref. 011970C / Copa C.', 309, 670),
        l('Tallas', 309, 679, 7),
        l('36', 363, 679, 7),
        l('Blanco', 309, 687, 7),
        l('00810 00828', 357, 687, 7),
        l('10', 28, 730, 10),
      ]),
    ]);

    // D-91: la segunda referencia y cada código de color y talla también se piden por código.
    expect(resto.map((b) => [b.codigo, b.nombre, b.precio])).toEqual([
      ['58149', 'Cover Bra · Copa B · Blanco · Talla 34', '48.99'],
      ['58156', 'Cover Bra · Copa B · Blanco · Talla 36', '48.99'],
      ['03525', 'Cover Bra · Copa B · Negro · Talla 34', '48.99'],
      ['03533', 'Cover Bra · Copa B · Negro · Talla 36', '48.99'],
      ['011970C', 'Cover Bra · Copa C', '48.99'],
      ['00810', 'Cover Bra · Copa C · Blanco · Talla 36', '48.99'],
      ['00828', 'Cover Bra · Copa C · Blanco · Talla 36', '48.99'],
    ]);
    expect(borrador).toMatchObject({
      pagina: 10,
      codigo: '011970',
      nombre: 'Cover Bra',
      precio: '48.99',
      precioNormal: null,
      advertencias: ['VARIAS_REFERENCIAS'],
      // D-119: la zona es la del ítem «A. Cover Bra» (309, 545)–(369, 555) en la página de 510 × 708.
      zona: { x: 60.59, y: 76.98, ancho: 11.76, alto: 1.41 },
    });
    // Sus colores y tallas comparten la zona del producto.
    expect(new Set(resto.map((b) => JSON.stringify(b.zona)))).toEqual(new Set([JSON.stringify(borrador.zona)]));
    // D-182: cada color y talla lleva la descripción del modelo.
    expect(new Set(resto.map((b) => b.descripcion))).toEqual(
      new Set([
        'Con arco. Varillas laterales. PowerSlim en sisa y en la base del busto para mayor control. ' +
          'Multiusos: convencional y cruzado. 3 broches, 4 ajustes.',
      ]),
    );
    expect(borrador.descripcion).toBe(
      'Con arco. Varillas laterales. PowerSlim en sisa y en la base del busto para mayor control. ' +
        'Multiusos: convencional y cruzado. 3 broches, 4 ajustes. ' +
        'Ref. 011970 / Copa B (tallas 34, 36; Blanco, Negro). ' +
        'Ref. 011970C / Copa C (tallas 36; Blanco).',
    );
  });

  it('tres ítems en una fila: cada uno con su precio, su referencia alfanumérica y «Antes$» como precio normal', () => {
    const borradores = extraerBorradoresLeonisa([
      pagina(42, [
        l('A. Bóxer en algodón', 28, 577, 10),
        l('B. Hípster', 176, 577, 10),
        l('C. Cachetero x2', 325, 577, 10),
        l('$14.99', 28, 593, 16),
        l('$10.99', 176, 593, 16),
        l('$23.98', 325, 593, 16),
        l('Unidad a $11.99', 325, 602, 7),
        l('Tiro medio. Elástico suave en cintura.', 28, 603, 7),
        l('Tiro medio-bajo. Elaborado en microfi-', 176, 603, 7),
        l('Descaderados. Encaje en trasero.', 325, 612, 7),
        l('bra. Refuerzo inferior en algodón.', 176, 610, 7),
        l('Ref. 092082', 28, 630),
        l('Ref. 092094', 176, 623),
        l('Antes$12.99', 230, 623, 7),
        l('Ref. 12946X2', 325, 655),
        l('Tallas', 28, 639, 7),
      ]),
    ]);

    expect(borradores).toHaveLength(3);
    expect(borradores.map((b) => [b.codigo, b.nombre, b.precio])).toEqual([
      ['092082', 'Bóxer en algodón', '14.99'],
      ['092094', 'Hípster', '10.99'],
      ['12946X2', 'Cachetero x2', '23.98'],
    ]);
    expect(borradores[1].precioNormal).toBe('12.99');
    expect(borradores[1].advertencias).toEqual(['PRECIO_EN_OFERTA']);
    expect(borradores[2].descripcion).toContain('Unidad a $11.99');
  });

  it('sin referencia o sin precio: se importa con SIN_CODIGO / SIN_PRECIO; una leyenda «A. texto» sin precio ni referencia se ignora; los textos promocionales no son productos', () => {
    const borradores = extraerBorradoresLeonisa([
      pagina(20, [
        l('NUEVO', 100, 40, 12),
        l('HASTA COPA C', 57, 114),
        l('A. Varillas laterales', 325, 391),
        l('A. Panty sin costuras', 28, 500, 10),
        l('$9.99', 28, 516, 16),
        l('B. Bra sin precio', 176, 500, 10),
        l('Ref. 5555 / Copa B.', 176, 530),
        l('A. Antes de dormir', 28, 650, 10),
      ]),
    ]);

    expect(borradores).toHaveLength(2);
    expect(borradores[0]).toMatchObject({
      nombre: 'Panty sin costuras',
      codigo: null,
      precio: '9.99',
      advertencias: ['SIN_CODIGO'],
    });
    expect(borradores[1]).toMatchObject({
      nombre: 'Bra sin precio',
      codigo: '5555',
      precio: null,
      advertencias: ['SIN_PRECIO'],
    });
  });

  it('una palabra del nombre cortada con guion al final de línea se recompone (catálogo real, campaña 2617)', () => {
    const [borrador] = extraerBorradoresLeonisa([
      pagina(21, [
        l('A. Camiseta con cruce en delan-', 28, 500, 10),
        l('tero y pechera', 28, 512, 10),
        l('$18.99', 28, 530, 16),
        l('Ref. TX900', 28, 560),
      ]),
    ]);

    expect(borrador).toMatchObject({
      nombre: 'Camiseta con cruce en delantero y pechera',
      codigo: 'TX900',
      precio: '18.99',
    });
  });
});

describe('RF-PRO-01 / D-55: el perfil se elige por el contenido', () => {
  const paginaYanbal = pagina(9, [
    l('Liberatta', 357, 103),
    l('OFERTA US$ 41.00', 357, 113, 6),
    l('CÓD. 236', 357, 126),
  ]);
  const paginaLeonisa = pagina(10, [
    l('A. Cover Bra', 309, 555, 10),
    l('$48.99', 309, 571, 16),
    l('Ref. 011970 / Copa B.', 309, 616),
  ]);

  it('un documento de Yanbal no se lee con las reglas de Leonisa', () => {
    expect(extraerBorradoresLeonisa([paginaYanbal])).toEqual([]);
    const lectura = leerCatalogo([paginaYanbal]);
    expect(lectura.perfil).toBe('YANBAL');
    expect(lectura.borradores.map((b) => b.codigo)).toEqual(['236']);
  });

  it('un documento de Leonisa no se lee con las reglas de Yanbal', () => {
    expect(extraerBorradoresYanbal([paginaLeonisa])).toEqual([]);
    const lectura = leerCatalogo([paginaLeonisa]);
    expect(lectura.perfil).toBe('LEONISA');
    expect(lectura.borradores.map((b) => b.codigo)).toEqual(['011970']);
  });

  it('con contenido mezclado gana el perfil que reconoce más productos', () => {
    const lectura = leerCatalogo([paginaYanbal, paginaLeonisa, { ...paginaLeonisa, numero: 11 }]);
    expect(lectura.perfil).toBe('LEONISA');
    expect(lectura.borradores).toHaveLength(2);
  });

  it('si ningún perfil reconoce productos, no hay perfil ni borradores (el caso de uso responde 422 PDF_ILEGIBLE)', () => {
    expect(leerCatalogo([pagina(1, [l('Texto sin productos', 10, 20)])])).toEqual({
      perfil: null,
      borradores: [],
    });
  });

  it('CODIGO_REPETIDO se marca en todos los borradores con el mismo código, en cualquier perfil', () => {
    const lectura = leerCatalogo([
      paginaLeonisa,
      { ...paginaLeonisa, numero: 12 },
    ]);
    expect(lectura.borradores.map((b) => b.advertencias)).toEqual([
      ['CODIGO_REPETIDO'],
      ['CODIGO_REPETIDO'],
    ]);
  });
});

/** Ficha con su precio arriba a la derecha y dos tonos abajo, cada uno con su «CÓD.». */
function ficha(extra: BloqueTexto[] = []): PaginaTexto {
  return pagina(61, [
    l('OFERTA TOP', 391, 27),
    l('50%', 391, 55, 24),
    l('dscto.', 391, 70, 14),
    l('US$ 19.50', 391, 95, 14),
    l('P. Normal US$ 39.00', 391, 105),
    l('Full Powder Proof Mate', 391, 125),
    l('Base en Polvo', 391, 135),
    l('Cont. 7 g', 391, 145),
    l('Tono 1', 51, 674),
    l('CÓD. 6232', 51, 684),
    l('Tono 2', 119, 674),
    l('CÓD. 6233', 119, 684),
    ...extra,
  ]);
}

describe('RF-PRO-01 / PRECIO_HEREDADO: el precio de la ficha pasa a las variantes solo si es inequívoco (catálogo Yanbal)', () => {

  it('hereda el precio y el precio normal de la única ficha, marca PRECIO_HEREDADO y antepone el título real al tono', () => {
    const borradores = extraerBorradoresYanbal([ficha()]);

    expect(borradores).toHaveLength(2);
    expect(borradores[0]).toMatchObject({
      codigo: '6232',
      nombre: 'Full Powder Proof Mate Base en Polvo – Tono 1',
      precio: '19.50',
      precioNormal: '39.00',
      advertencias: ['PRECIO_HEREDADO', 'PRECIO_EN_OFERTA'],
    });
    expect(borradores[1]).toMatchObject({
      codigo: '6233',
      nombre: 'Full Powder Proof Mate Base en Polvo – Tono 2',
      precio: '19.50',
    });
  });

  it('un código con precio propio no hereda: conserva el suyo y sin PRECIO_HEREDADO (p. ej. la bolsa de regalo)', () => {
    const borradores = extraerBorradoresYanbal([
      ficha([
        l('Bolsa de Regalo', 203, 598),
        l('OFERTA US$ 0.50 CÓD. 60121', 203, 608),
      ]),
    ]);
    const primero = borradores.find((b) => b.codigo === '6232')!;
    const bolsa = borradores.find((b) => b.codigo === '60121')!;

    expect(borradores).toHaveLength(3);
    expect(primero).toMatchObject({ precio: '19.50', advertencias: ['PRECIO_HEREDADO', 'PRECIO_EN_OFERTA'] });
    expect(bolsa).toMatchObject({
      codigo: '60121',
      precio: '0.50',
      advertencias: [],
    });
  });

  it('con varios precios candidatos en la página no hereda: quedan SIN_PRECIO y con su nombre', () => {
    const borradores = extraerBorradoresYanbal([
      ficha([l('US$ 8.00', 255, 561, 14), l('P. Normal US$ 16.00', 255, 571)]),
    ]);

    expect(borradores).toHaveLength(2);
    for (const borrador of borradores) {
      expect(borrador.precio).toBeNull();
      expect(borrador.advertencias).toEqual(['SIN_PRECIO']);
    }
    expect(borradores[0].nombre).toBe('Tono 1');
  });

  it('un precio que acompaña a un artículo promocional (material promocional) no se hereda', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(29, [
        l('US$ 0.50', 408, 47, 14),
        l('Bolsa de Regalo', 408, 92),
        l('Material promocional limitado hasta agotar stock.', 408, 102),
        l('Violeta Salvaje', 263, 623),
        l('CÓD. 2195', 263, 633),
      ]),
    ]);

    expect(borradores).toHaveLength(1);
    expect(borradores[0]).toMatchObject({
      codigo: '2195',
      nombre: 'Violeta Salvaje',
      precio: null,
      advertencias: ['SIN_PRECIO'],
    });
  });

  describe('D-111: SET de combinación', () => {
    const encabezadoP66 = [
      l('SET', 17, 25),
      l('US$ 19.50', 17, 47, 14),
      l('50% dscto.', 17, 62),
      l('P. Normal US$ 39.00', 17, 72),
      l('1. Uniquecil Extra XL', 17, 92),
      l('Rímel Alargador', 17, 102),
      l('Cont. 9 g', 17, 112),
      l('+', 17, 122),
      l('2. Delineador Plumón', 17, 132),
      l('Tattoo Cont. 0.80 ml', 17, 142),
      l('Elige 1 tono de rímel', 17, 156),
    ];

    it('p. 66: reparte los códigos entre las dos partes y todos llevan el precio del SET', () => {
      const borradores = extraerBorradoresYanbal([
        pagina(66, [
          ...encabezadoP66,
          l('1. Pestañas', 17, 615),
          l('2. Delineados', 373, 615),
          l('Marrón', 118, 623),
          l('CÓD. 5013', 118, 633),
          l('Negro', 118, 653),
          l('CÓD. 4683', 118, 663),
          l('ni transfiere y punta', 373, 659),
          l('flexible. CÓD. 5104', 373, 669),
        ]),
      ]);

      expect(
        borradores.map((b) => [b.codigo, b.nombre, b.precio, b.precioNormal, b.combinacion]),
      ).toEqual([
        ['5013', 'Uniquecil Extra XL Rímel Alargador – Marrón', '19.50', '39.00', { grupo: 'p66-1', parte: 1 }],
        ['4683', 'Uniquecil Extra XL Rímel Alargador – Negro', '19.50', '39.00', { grupo: 'p66-1', parte: 1 }],
        ['5104', 'Delineador Plumón Tattoo', '19.50', '39.00', { grupo: 'p66-1', parte: 2 }],
      ]);
      expect(borradores.every((b) => b.advertencias.includes('SET_COMBINACION'))).toBe(true);
    });

    it('p. 100-101: los códigos de la página vecina también entran; el título precisa la opción', () => {
      const borradores = extraerBorradoresYanbal([
        pagina(100, [
          l('BB Cream Hidratante', 89, 654),
          l('BB Cream Matificante', 342, 654),
          l('Claro', 34, 681),
          l('CÓD. 176', 34, 691),
          l('Mediano', 399, 681),
          l('CÓD. 67', 399, 691),
        ]),
        pagina(101, [
          l('SET', 408, 25),
          l('US$ 24.00', 408, 47, 14),
          l('P. Normal US$ 48.00', 408, 72),
          l('1. BB Cream Hidratante', 408, 92),
          l('o Matificante', 408, 102),
          l('Cont. 30 ml', 408, 112),
          l('+', 408, 122),
          l('2. BB Lips', 408, 132),
          l('Cont. 3.8 g', 408, 142),
          l('Cualquier combinación', 408, 156),
          l('3. BB Lips', 340, 546),
          l('Natural', 66, 671),
          l('CÓD. 170', 66, 681),
          l('Black Cherry', 376, 671),
          l('CÓD. 1815', 376, 681),
        ]),
      ]);

      expect(borradores.map((b) => [b.codigo, b.nombre, b.precio, b.combinacion?.parte])).toEqual([
        ['176', 'BB Cream Hidratante – Claro', '24.00', 1],
        ['67', 'BB Cream Matificante – Mediano', '24.00', 1],
        ['170', 'BB Lips – Natural', '24.00', 2],
        ['1815', 'BB Lips – Black Cherry', '24.00', 2],
      ]);
      expect(new Set(borradores.map((b) => b.combinacion?.grupo))).toEqual(new Set(['p101-1']));
    });

    it('si una parte se queda sin códigos, no se asigna nada y siguen sin precio', () => {
      const borradores = extraerBorradoresYanbal([
        pagina(66, [
          ...encabezadoP66,
          l('2. Delineados', 373, 615),
          l('flexible. CÓD. 5104', 373, 669),
        ]),
      ]);

      expect(borradores).toHaveLength(1);
      expect(borradores[0]).toMatchObject({ codigo: '5104', precio: null, advertencias: ['SIN_PRECIO'] });
      expect(borradores[0].combinacion).toBeUndefined();
    });

    it('D-156 (C13 p. 65): los rímeles impresos dentro del recuadro y los delineadores de abajo forman el SET', () => {
      const borradores = extraerBorradoresYanbal([
        pagina(65, [
          l('SET', 408, 25),
          l('US$ 20.50', 408, 47, 14),
          l('50% dscto.', 408, 62),
          l('P. Normal US$ 41.00', 408, 72),
          l('1. Delineador Líquido', 408, 92),
          l('Punta Inteligente', 408, 102),
          l('Cont. 2.50 ml', 408, 112),
          l('+', 408, 122),
          l('2. Crece Extreme', 408, 132),
          l('Rímel Acelerador de', 408, 142),
          l('Crecimiento Cont. 11 g', 408, 152),
          l('Rímel Fácil Retirado', 408, 162),
          l('CÓD. 4681', 408, 172),
          l('Rímel a Prueba de Agua', 408, 182),
          l('CÓD. 6249', 408, 192),
          l('Elige 1 delineador Punta', 408, 206),
          l('Azul', 94, 644),
          l('CÓD. 5491', 94, 654),
          l('Negro Mate', 343, 644),
          l('CÓD. 5489', 343, 654),
        ]),
      ]);

      expect(
        borradores.map((b) => [b.codigo, b.nombre, b.precio, b.precioNormal, b.combinacion]),
      ).toEqual([
        [
          '4681',
          'Crece Extreme Rímel Acelerador de Crecimiento – Rímel Fácil Retirado',
          '20.50',
          '41.00',
          { grupo: 'p65-1', parte: 2 },
        ],
        [
          '6249',
          'Crece Extreme Rímel Acelerador de Crecimiento – Rímel a Prueba de Agua',
          '20.50',
          '41.00',
          { grupo: 'p65-1', parte: 2 },
        ],
        ['5491', 'Delineador Líquido Punta Inteligente – Azul', '20.50', '41.00', { grupo: 'p65-1', parte: 1 }],
        ['5489', 'Delineador Líquido Punta Inteligente – Negro Mate', '20.50', '41.00', { grupo: 'p65-1', parte: 1 }],
      ]);
      expect(borradores.every((b) => b.advertencias.includes('SET_COMBINACION'))).toBe(true);
    });
  });

  it('D-110: dos precios de fichas vecinas pegados en una línea se separan por columna (p. 41)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(41, [
        l('3. Pulsera', 340, 580),
        l('Gilda', 340, 590),
        l('4. Argollas', 425, 580),
        l('Gilda Doré', 425, 590),
        { ...l('US$ 38.00 US$ 14.00', 340, 637, 14), x1: 491 },
        l('P. Normal US$ 48.00', 340, 647),
        l('P. Normal US$ 18.00', 425, 647),
        l('CÓD. 43872', 340, 660),
        l('CÓD. 43874', 425, 660),
      ]),
    ]);

    expect(borradores.map((b) => [b.codigo, b.precio, b.precioNormal])).toEqual([
      ['43872', '38.00', '48.00'],
      ['43874', '14.00', '18.00'],
    ]);
  });

  it('D-109: en un «2 X 1» cada código toma el precio por unidad y lleva la nota de la oferta', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(71, [
        l('2 X 1', 408, 27),
        l('US$ 18.00', 408, 49, 14),
        l('Hydra-Lip Labial Larga', 408, 69),
        l('Rosa de mis Sueños', 330, 252),
        l('CÓD. 4082', 330, 262),
        l('Pink Coral', 425, 252),
        l('CÓD. 6303', 425, 262),
      ]),
    ]);

    expect(borradores).toHaveLength(2);
    // D-155: el nombre es el de la ficha y el tono va a la descripción.
    expect(borradores[0]).toMatchObject({
      codigo: '4082',
      nombre: 'Hydra-Lip Labial Larga',
      descripcion: 'Tono: Rosa de mis Sueños.',
      precio: '18.00',
      advertencias: ['OFERTA_DOS_POR_UNO'],
    });
    expect(borradores[1]).toMatchObject({
      codigo: '6303',
      nombre: 'Hydra-Lip Labial Larga',
      descripcion: 'Tono: Pink Coral.',
      precio: '18.00',
      advertencias: ['OFERTA_DOS_POR_UNO'],
    });
  });

  it('un código por encima del bloque de precio no hereda', () => {
    const [borrador] = extraerBorradoresYanbal([
      pagina(5, [
        l('Pink Coral', 51, 20),
        l('CÓD. 6303', 51, 30),
        l('US$ 18.00', 408, 95, 14),
        l('Labial Líquido Mate', 408, 125),
      ]),
    ]);

    expect(borrador).toMatchObject({ codigo: '6303', precio: null });
  });

  it('el nombre no se compone si ya es largo, comparte la palabra inicial con el título o la ficha es un set', () => {
    const largo = extraerBorradoresYanbal([
      pagina(75, [
        l('US$ 5.50 c/u', 408, 47, 14),
        l('Base Fortalecedora, Esmalte y Brillo', 408, 92),
        l('Secante y Protector', 408, 102),
        l('Brillo Secante y Protector', 255, 590),
        l('CÓD. 4190', 255, 595),
      ]),
    ]);
    expect(largo[0]).toMatchObject({ nombre: 'Brillo Secante y Protector', precio: '5.50' });

    const mismaPalabra = extraerBorradoresYanbal([
      pagina(102, [
        l('US$ 6.50', 17, 47, 14),
        l('Totalist Crema SPF 30', 17, 92),
        l('Totalist Crema Aclarante', 51, 616),
        l('CÓD. 28', 51, 639),
      ]),
    ]);
    expect(mismaPalabra[0].nombre).toBe('Totalist Crema Aclarante');

    const set = extraerBorradoresYanbal([
      pagina(10, [
        l('US$ 44.50', 17, 95, 14),
        l('Ccori', 17, 125),
        l('Parfum', 17, 135),
        l('+', 17, 155),
        l('Desodorante Perfumado', 17, 205),
        l('Cont. 50 g', 17, 215),
        l('CÓD. 79968', 17, 228),
      ]),
    ]);
    // D-103: un set con un solo código es un solo producto con lo que incluye.
    expect(set[0]).toMatchObject({
      nombre: 'Ccori + Desodorante Perfumado',
      descripcion: 'Incluye: Ccori Parfum + Desodorante Perfumado 50 g.',
      precio: '44.50',
      advertencias: [],
    });
  });

  it('sin precio de ficha en la página, nada se inventa: SIN_PRECIO', () => {
    const [borrador] = extraerBorradoresYanbal([
      pagina(80, [l('Burgundy', 51, 590), l('CÓD. 4601', 51, 600)]),
    ]);

    expect(borrador).toMatchObject({ precio: null, advertencias: ['SIN_PRECIO'] });
  });
});

describe('D-103 y D-104: sets y ofertas con precio compartido (catálogo Yanbal, campaña 12)', () => {
  it('set con un solo código: nombre con lo que incluye, precio y precio normal (p. 10, Ccori)', () => {
    const [set, bolsa] = extraerBorradoresYanbal([
      pagina(10, [
        l('SET AL', 21, 30, 14),
        l('55%', 21, 60, 24),
        l('dscto.', 21, 75, 12),
        l('US$ 44.50', 21, 100, 14),
        l('P. Normal US$ 99.00', 21, 110),
        l('Ccori', 21, 130),
        l('Parfum', 21, 140),
        l('Cont. 50 ml', 21, 150),
        l('+', 21, 160),
        l('Loción Perfumada', 21, 170),
        l('Cont. 200 ml', 21, 180),
        l('+', 21, 190),
        l('Desodorante', 21, 200),
        l('Perfumado', 21, 210),
        l('Cont. 50 g', 21, 220),
        l('CÓD. 79968', 21, 233),
        l('Bolsa de Regalo', 260, 640),
        l('OFERTA US$ 0.50 CÓD. 60121', 260, 650),
      ]),
    ]);
    expect(set).toMatchObject({
      codigo: '79968',
      nombre: 'Ccori: Perfume + Loción + Desodorante',
      descripcion: 'Incluye: Ccori Parfum 50 ml + Loción Perfumada 200 ml + Desodorante Perfumado 50 g.',
      precio: '44.50',
      precioNormal: '99.00',
      advertencias: ['PRECIO_EN_OFERTA'],
    });
    expect(bolsa).toMatchObject({ codigo: '60121', nombre: 'Bolsa de Regalo', precio: '0.50' });
  });

  it('oferta «c/u» con lista numerada: el mismo precio y precio normal para todos, con el nombre de su línea (p. 12, Gaïa)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(12, [
        l('Parfum', 400, 520),
        l('Cont. 50 ml', 400, 530),
        l('OFERTA', 400, 545),
        l('US$ 48.10 c/u', 400, 560, 14),
        l('35% dscto.', 400, 575, 12),
        l('P. Normal US$ 74.00', 400, 585),
        l('1. Gaïa Elixir CÓD. 2197', 400, 600),
        l('2. Gaïa CÓD. 230', 400, 612),
        l('3. Gaïa Eternal CÓD. 849', 400, 624),
      ]),
    ]);
    expect(borradores.map((b) => [b.codigo, b.nombre, b.precio, b.precioNormal])).toEqual([
      ['2197', 'Gaïa Elixir', '48.10', '74.00'],
      ['230', 'Gaïa', '48.10', '74.00'],
      ['849', 'Gaïa Eternal', '48.10', '74.00'],
    ]);
    // D-105: se puede pedir; queda marcado para que el Vendedor lo vea en el panel.
    expect(borradores.every((b) => b.advertencias.includes('PRECIO_HEREDADO'))).toBe(true);
  });

  it('varias ofertas «c/u» en la página: cada código toma la de su columna, la más cercana por encima (p. 31)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(31, [
        l('US$ 14.50 c/u', 380, 90, 14),
        l('P. Normal US$ 29.00', 380, 100),
        l('1. Té Verde CÓD. 262', 380, 150),
        l('2. Lavanda CÓD. 261', 380, 160),
        l('3. Flor de Naranjo CÓD. 2030', 380, 170),
        l('US$ 3.00 c/u', 190, 600, 14),
        l('P. Normal US$ 6.00', 190, 610),
        l('4. Té Verde CÓD. 717', 190, 640),
        l('5. Lavanda CÓD. 716', 190, 650),
        l('6. Flor de Naranjo CÓD. 718', 190, 660),
      ]),
    ]);
    const precioDe = (codigo: string) =>
      borradores.find((b) => b.codigo === codigo)?.precio;
    expect(['262', '261', '2030'].map(precioDe)).toEqual(['14.50', '14.50', '14.50']);
    expect(['717', '716', '718'].map(precioDe)).toEqual(['3.00', '3.00', '3.00']);
    expect(borradores.find((b) => b.codigo === '716')?.precioNormal).toBe('6.00');
  });

  it('con dos precios en una línea, la oferta «c/u» usa el que va pegado a «c/u» (p. 43)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(43, [
        l('US$ 99.00', 20, 300, 14),
        l('Collar Brilia CÓD. 43859', 20, 320),
        l('US$ 83.00 US$ 34.00 c/u', 200, 400, 14),
        l('P. Normal US$ 104.00 P. Normal US$ 43.00', 200, 410),
        l('Aretes CÓD. 43846', 300, 450),
        l('Aretes CÓD. 43847', 300, 460),
      ]),
    ]);
    expect(borradores.find((b) => b.codigo === '43847')).toMatchObject({
      precio: '34.00',
      precioNormal: '43.00',
    });
  });

  it('lista numerada con su oferta «c/u» al lado (un poco más abajo): toma la más cercana (p. 121, roll-on)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(121, [
        l('1. Clinical CÓD. 516', 153, 599),
        l('2. Sensitive CÓD. 613', 153, 609),
        l('3. Aclarante CÓD. 472', 408, 599),
        l('4. Original CÓD. 346', 408, 609),
        l('US$ 4.00 c/u', 42, 637, 14),
        l('P. Normal US$ 8.00', 42, 647),
        l('US$ 3.50', 334, 637, 14),
        l('c/u', 334, 652, 14),
        l('P. Normal US$ 7.00', 334, 662),
      ]),
    ]);
    const de = (codigo: string) => borradores.find((b) => b.codigo === codigo);
    expect([de('516')?.precio, de('613')?.precio]).toEqual(['4.00', '4.00']);
    expect([de('472')?.precio, de('346')?.precio]).toEqual(['3.50', '3.50']);
    expect(de('346')?.precioNormal).toBe('7.00');
  });

  it('variantes sin precio en una página sin precios: toman la única oferta libre de la vecina del pliego (p. 26 → 27)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(26, [
        l('1. Soy Sexy', 220, 150),
        l('Con neroli, sándalo y musk.', 220, 160),
        l('CÓD. 2219', 220, 175),
        l('2. Soy Única', 220, 200),
        l('Con lichi y piña colada.', 220, 210),
        l('CÓD. 2210', 220, 225),
      ]),
      pagina(27, [
        l('US$ 11.50 c/u', 390, 95, 14),
        l('P. Normal US$ 23.00', 390, 105),
        l('Colonias Soy', 390, 125),
        l('US$ 18.00 c/u', 51, 263, 14),
        l('5. Pulsera Soy Sexy', 51, 293),
        l('CÓD. 43334', 51, 303),
      ]),
    ]);
    const de = (codigo: string) => borradores.find((b) => b.codigo === codigo);
    expect(de('2219')).toMatchObject({ nombre: 'Soy Sexy', precio: '11.50', precioNormal: '23.00' });
    expect(de('2210')).toMatchObject({ nombre: 'Soy Única', precio: '11.50' });
    expect(de('43334')?.precio).toBe('18.00');
  });

  it('la oferta «SET» de combinación no se reparte ni a su página ni a la vecina (p. 100 → 101, pendiente de regla)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(100, [l('Claro', 20, 690), l('CÓD. 176', 20, 700)]),
      pagina(101, [
        l('SET', 390, 20, 12),
        l('US$ 24.00', 390, 45, 14),
        l('P. Normal US$ 48.00', 390, 55),
        l('Natural', 60, 680),
        l('CÓD. 170', 60, 700),
      ]),
    ]);
    expect(borradores.map((b) => [b.codigo, b.precio])).toEqual([
      ['176', null],
      ['170', null],
    ]);
  });

  it('sin ninguna oferta cerca, el código queda sin precio (no se adivina)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(121, [
        l('1. Clinical CÓD. 516', 200, 300),
        l('US$ 4.00 c/u', 20, 620, 14),
        l('US$ 3.50 c/u', 400, 620, 14),
      ]),
    ]);
    expect(borradores.find((b) => b.codigo === '516')).toMatchObject({
      precio: null,
      advertencias: ['SIN_PRECIO'],
    });
  });
});

describe('D-155: variantes por tipo, tono o color toman el nombre y el precio de su ficha (catálogo Yanbal)', () => {
  it('lista de tonos de bases: el tipo elige la ficha («1. Base Hidratante») y el tono va a la descripción', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(56, [
        l('N: Tonos Neutros', 17, 40),
        l('1N', 17, 52),
        l('Hidratante CÓD. 5187', 17, 65),
        l('Matificante CÓD. 5197', 17, 75),
        l('Base Hidratante y Base Matificante', 136, 88, 11),
        l('2. Base Matificante', 340, 194, 11),
        l('Para piel mixta-grasa.', 340, 204),
        l('De cobertura modulable', 340, 214),
        l('media a alta. Cont. 30 g', 340, 224),
        l('OFERTA', 340, 270, 6),
        l('US$ 20.40', 340, 285, 14),
        l('P. Normal US$ 34.00', 340, 310),
        l('C: Tonos Cálidos', 17, 455),
        l('1. Base Hidratante', 136, 464, 11),
        l('2C', 17, 467),
        l('Para piel seca-mixta.', 136, 474),
        l('Hidratante CÓD. 5189', 17, 480),
        l('De cobertura modulable', 136, 484),
        l('media a alta. Cont. 30 g', 136, 494),
        l('OFERTA', 136, 553, 6),
        l('US$ 20.40', 136, 568, 14),
        l('P. Normal US$ 34.00', 136, 593),
      ]),
    ]);

    const porCodigo = new Map(borradores.map((b) => [b.codigo, b]));
    expect(porCodigo.get('5187')).toMatchObject({
      nombre: 'Base Hidratante',
      descripcion: 'Tono: 1N (Tonos Neutros). Para piel seca-mixta. De cobertura modulable media a alta. Cont. 30 g.',
      precio: '20.40',
      precioNormal: '34.00',
      advertencias: ['PRECIO_HEREDADO', 'PRECIO_EN_OFERTA'],
    });
    expect(porCodigo.get('5197')).toMatchObject({
      nombre: 'Base Matificante',
      descripcion: 'Tono: 1N (Tonos Neutros). Para piel mixta-grasa. De cobertura modulable media a alta. Cont. 30 g.',
      precio: '20.40',
    });
    expect(porCodigo.get('5189')).toMatchObject({
      nombre: 'Base Hidratante',
      descripcion: expect.stringMatching(/^Tono: 2C \(Tonos Cálidos\)\./),
    });
  });

  it('título en dos líneas con el precio encima («1. Base Líquida» / «Hidratante Cont. 30 g»)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(57, [
        l('OFERTA', 407, 25, 11),
        l('US$ 18.70', 407, 47, 14),
        l('P. Normal US$ 34.00', 407, 72),
        l('1. Base Líquida', 407, 95),
        l('Hidratante Cont. 30 g', 407, 105),
        l('2. Base Líquida', 407, 118),
        l('Matificante Cont. 30 g', 407, 128),
        l('4N', 51, 648),
        l('Hidratante', 51, 661),
        l('CÓD. 5192', 51, 671),
        l('Matificante', 51, 681),
        l('CÓD. 5202', 51, 691),
      ]),
    ]);

    const porCodigo = new Map(borradores.map((b) => [b.codigo, b]));
    expect(porCodigo.get('5192')).toMatchObject({
      nombre: 'Base Líquida Hidratante',
      descripcion: 'Tono: 4N. Cont. 30 g.',
      precio: '18.70',
      precioNormal: '34.00',
    });
    expect(porCodigo.get('5202')).toMatchObject({
      nombre: 'Base Líquida Matificante',
      descripcion: 'Tono: 4N. Cont. 30 g.',
      precio: '18.70',
    });
  });

  it('colores sueltos junto a una ficha sin código: mismo nombre y precio, el color a la descripción', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(62, [
        l('Iron Infinity Rímel Metálico', 51, 414),
        l('Uniquecil Extra XL', 255, 414),
        l('Alargador Cont. 4 g', 51, 424),
        l('Rímel Alargador', 255, 424),
        l('Cont. 9 g', 255, 434),
        l('OFERTA', 51, 437, 6),
        l('OFERTA', 255, 447, 6),
        l('US$ 12.00', 51, 452, 14),
        l('US$ 12.00', 255, 462, 14),
        l('P. Normal US$ 20.00', 51, 477),
        l('P. Normal US$ 20.00', 255, 487),
        l('CÓD. 1816', 51, 489),
        l('Negro CÓD. 4683', 294, 546),
        l('Marrón CÓD. 5013', 293, 592),
      ]),
    ]);

    const porCodigo = new Map(borradores.map((b) => [b.codigo, b]));
    expect(porCodigo.get('1816')).toMatchObject({
      nombre: 'Iron Infinity Rímel Metálico Alargador',
      descripcion: 'Cont. 4 g.',
    });
    for (const [codigo, color] of [
      ['4683', 'Negro'],
      ['5013', 'Marrón'],
    ] as const) {
      expect(porCodigo.get(codigo)).toMatchObject({
        nombre: 'Uniquecil Extra XL Rímel Alargador',
        descripcion: `Color: ${color}. Cont. 9 g.`,
        precio: '12.00',
        precioNormal: '20.00',
        advertencias: ['PRECIO_HEREDADO', 'PRECIO_EN_OFERTA'],
      });
    }
  });

  it('ante la duda no se toca: colores lejos de toda ficha siguen sin precio (RN-13)', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(65, [
        l('SET', 408, 25, 11),
        l('US$ 20.50', 408, 47, 14),
        l('1. Delineador Líquido', 408, 92),
        l('Azul', 94, 644),
        l('CÓD. 5491', 94, 654),
        l('Negro', 262, 644),
        l('CÓD. 5488', 262, 654),
      ]),
    ]);

    expect(borradores.map((b) => [b.codigo, b.nombre, b.precio])).toEqual([
      ['5491', 'Azul', null],
      ['5488', 'Negro', null],
    ]);
  });

  it('una variante que ya tiene nombre propio con la misma marca no se renombra', () => {
    const borradores = extraerBorradoresYanbal([
      pagina(102, [
        l('Hidratante Totalist', 51, 300),
        l('Totalist Crema Aclarante', 51, 320),
        l('Hidratante CÓD. 28', 51, 330),
      ]),
    ]);

    expect(borradores[0]).toMatchObject({ codigo: '28', precio: null });
    expect(borradores[0]?.nombre).not.toBe('Hidratante Totalist');
  });

  it('el contenido («Cont. 50 ml») nunca queda en el nombre', () => {
    const [borrador] = extraerBorradoresYanbal([
      pagina(20, [
        l('OFERTA', 51, 80, 6),
        l('US$ 25.00', 51, 95, 14),
        l('Crema Corporal Cont. 200 ml', 51, 60),
        l('CÓD. 1234', 51, 110),
      ]),
    ]);

    expect(borrador?.nombre).not.toMatch(/Cont\./);
  });
});

describe('RN-11: los precios son dinero exacto (texto con 2 decimales)', () => {
  it.each([
    ['35', '35.00'],
    ['35.5', '35.50'],
    ['35,5', '35.50'],
    ['1,234.50', '1234.50'],
    ['48.99', '48.99'],
  ])('«%s» se normaliza a «%s»', (entrada, esperado) => {
    expect(normalizarPrecio(entrada)).toBe(esperado);
  });

  it.each(['0', '0.00', '100000', 'abc', '12.505'])(
    '«%s» no es un precio válido',
    (entrada) => {
      expect(normalizarPrecio(entrada)).toBeNull();
    },
  );
});
