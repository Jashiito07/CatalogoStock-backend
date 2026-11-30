import type { AdvertenciaBorrador } from './advertencias.js';
import {
  anclaDe,
  type BorradorParaFoto,
  cadenaDe,
  mismaColumna,
  planificarFotos,
  unirRects,
} from './fotos-borradores.js';
import type { BloqueTexto, PaginaTexto } from './texto-pagina.js';

/** Línea de texto: `x1` aproximado (4 pt por carácter) y `base` medida desde arriba. */
function l(texto: string, x0: number, base: number, altura = 8): BloqueTexto {
  return { texto, x0, x1: x0 + texto.length * 4, y0: base - altura, y1: base, altura };
}

function pagina(numero: number, bloques: BloqueTexto[]): PaginaTexto {
  return { numero, ancho: 510, alto: 708, bloques };
}

function borrador(
  id: string,
  posicion: number,
  codigo: string | null,
  precio: string | null,
  advertencias: AdvertenciaBorrador[] = [],
  numeroPagina = 1,
): BorradorParaFoto {
  return { id, pagina: numeroPagina, posicion, codigo, precio, advertencias };
}

/**
 * Página como el catálogo sintético con fotos: dos fichas en una fila (crema y
 * perfume) y, debajo, una ficha de esmaltes con dos tonos sin precio propio.
 */
const PAGINA_FICHAS = pagina(1, [
  l('Crema Hidratante Mani', 40, 300),
  l('OFERTA US$ 35.00', 40, 312),
  l('CÓD. 43873', 40, 324),
  l('Perfume Floral Ciel', 290, 300),
  l('OFERTA US$ 20.00', 290, 312),
  l('CÓD. 11111', 290, 324),
  l('Esmalte Tono Rosa', 40, 520),
  l('CÓD. 6232', 40, 530),
  l('Esmalte Tono Coral', 40, 550),
  l('CÓD. 6233', 40, 560),
]);

const BORRADORES_FICHAS = [
  borrador('crema', 0, '43873', '35.00'),
  borrador('perfume', 1, '11111', '20.00'),
  borrador('rosa', 2, '6232', null, ['SIN_PRECIO']),
  borrador('coral', 3, '6233', null, ['SIN_PRECIO']),
];

describe('D-64: geometría de las fotos propuestas (planificarFotos)', () => {
  describe('ancla y texto de la ficha', () => {
    it('el ancla es la línea «CÓD. <código>» (no confunde 6232 con 62321)', () => {
      const bloques = [l('CÓD. 62321', 40, 100), l('CÓD. 6232', 40, 200)];
      expect(anclaDe({ codigo: '6232', precio: null }, bloques)?.texto).toBe('CÓD. 6232');
      expect(anclaDe({ codigo: '999', precio: null }, bloques)).toBeNull();
    });

    it('sin código (o sin su línea), el ancla es la línea «OFERTA» con su precio, también con coma; 5.50 no es 15.50', () => {
      const bloques = [l('OFERTA US$ 15.50', 40, 100), l('OFERTA US$ 5,50', 40, 200)];
      expect(anclaDe({ codigo: null, precio: '5.50' }, bloques)?.texto).toBe('OFERTA US$ 5,50');
      expect(anclaDe({ codigo: '777', precio: '15.50' }, bloques)?.texto).toBe('OFERTA US$ 15.50');
      expect(anclaDe({ codigo: null, precio: '9.99' }, bloques)).toBeNull();
      expect(anclaDe({ codigo: null, precio: null }, bloques)).toBeNull();
      // El precio solo cuenta en una línea «OFERTA».
      expect(anclaDe({ codigo: null, precio: '5.50' }, [l('US$ 5.50', 40, 100)])).toBeNull();
    });

    it('la cadena junta las líneas pegadas por encima (≤ 14 pt) en la misma columna, sin otros «CÓD.» ni «Pág.»', () => {
      const ancla = l('CÓD. 43873', 40, 324);
      const bloques = [
        l('Título lejano', 40, 250),
        l('Crema Hidratante Mani', 40, 300),
        l('Pág. 12', 40, 306),
        l('OFERTA US$ 35.00', 40, 312),
        l('CÓD. 11111', 40, 318),
        l('Otra columna', 200, 316),
        ancla,
      ];
      expect(cadenaDe(ancla, bloques)).toEqual({ x0: 40, y0: 292, x1: 124, y1: 324 });
    });

    it('misma columna: se superponen al menos un 40 % y empiezan a ≤ 40 pt', () => {
      expect(mismaColumna(l('abcdefghij', 40, 10), l('abcdefghij', 50, 20))).toBe(true);
      // Se superponen lo suficiente, pero empiezan a 45 pt.
      expect(mismaColumna(l('abcdefghijklmnopqrst', 40, 10), l('abcdefghijklmnopqrst', 85, 20))).toBe(false);
      expect(mismaColumna(l('abc', 40, 10), l('abcdefghijklmnopqrstuvwxyz', 70, 20))).toBe(false);
      expect(unirRects([l('a', 10, 20), l('bb', 5, 50)])).toEqual({ x0: 5, y0: 12, x1: 14, y1: 50 });
    });
  });

  describe('fichas y herencia (DEC-09)', () => {
    it('agrupa los tonos sin precio de la misma columna: el primero se recorta y el otro hereda su foto', () => {
      const planes = planificarFotos([PAGINA_FICHAS], BORRADORES_FICHAS);

      expect(planes.map((p) => [p.idBorrador, p.heredaDe])).toEqual([
        ['crema', null],
        ['perfume', null],
        ['rosa', null],
        ['coral', 'rosa'],
      ]);
      const rosa = planes.find((p) => p.idBorrador === 'rosa')!;
      const coral = planes.find((p) => p.idBorrador === 'coral')!;
      // Toda la ficha comparte referencia y zona.
      expect(rosa.referencia).toEqual({ x0: 40, y0: 512, x1: 112, y1: 560 });
      expect(coral.referencia).toEqual(rosa.referencia);
      expect(coral.zona).toEqual(rosa.zona);
      expect(rosa).toMatchObject({ pagina: 1, anchoPagina: 510, altoPagina: 708 });
    });

    it('PRECIO_HEREDADO también es variante; el primero de la ficha es el de menor posición aunque llegue después', () => {
      const planes = planificarFotos(
        [PAGINA_FICHAS],
        [
          borrador('coral', 3, '6233', '19.50', ['PRECIO_HEREDADO']),
          borrador('rosa', 2, '6232', '19.50', ['PRECIO_HEREDADO']),
        ],
      );
      expect(planes.map((p) => [p.idBorrador, p.heredaDe])).toEqual([
        ['rosa', null],
        ['coral', 'rosa'],
      ]);
    });

    it('un borrador con precio propio no se agrupa aunque esté en la misma columna; variantes a más de 40 pt van aparte', () => {
      const conPrecio = planificarFotos(
        [PAGINA_FICHAS],
        [borrador('rosa', 2, '6232', '9.00'), borrador('coral', 3, '6233', '9.00')],
      );
      expect(conPrecio.map((p) => p.heredaDe)).toEqual([null, null]);

      const separadas = planificarFotos(
        [pagina(1, [l('Tono 1', 51, 674), l('CÓD. 6232', 51, 684), l('Tono 2', 119, 674), l('CÓD. 6233', 119, 684)])],
        [
          borrador('t1', 0, '6232', null, ['SIN_PRECIO']),
          borrador('t2', 1, '6233', null, ['SIN_PRECIO']),
        ],
      );
      expect(separadas.map((p) => p.heredaDe)).toEqual([null, null]);
    });
  });

  describe('zona de la foto', () => {
    it('banda horizontal hasta la mitad del espacio con la vecina de la fila y, en vertical, hasta la ficha de abajo', () => {
      const planes = planificarFotos([PAGINA_FICHAS], BORRADORES_FICHAS);
      const zona = (id: string) => planes.find((p) => p.idBorrador === id)!.zona;

      // Crema: la vecina (perfume) empieza en 290 y la crema termina en 124 → 207.
      expect(zona('crema')).toEqual({ x0: 0, x1: 207, y0: 0, y1: 512 });
      // Perfume: a la izquierda la crema; abajo nada en su banda → 40 % de la página bajo el centro del texto.
      expect(zona('perfume')).toEqual({ x0: 207, x1: 510, y0: 0, y1: 308 + 0.4 * 708 });
      // Esmaltes: sin vecinas en su fila; arriba, el texto de las fichas de la fila anterior.
      expect(zona('rosa')).toEqual({ x0: 0, x1: 510, y0: 324, y1: 708 });
    });

    it('sin vecinas, la zona no pasa del 55 % del alto de la página por encima del centro del texto', () => {
      const [plan] = planificarFotos(
        [pagina(1, [l('Labial Rojo', 200, 640), l('CÓD. 1234', 200, 650)])],
        [borrador('labial', 0, '1234', '9.00')],
      );
      expect(plan.zona.x0).toBe(0);
      expect(plan.zona.x1).toBe(510);
      // Texto de 632 a 650: centro 641.
      expect(plan.zona.y0).toBeCloseTo(641 - 0.55 * 708);
      expect(plan.zona.y1).toBe(708);
    });
  });

  it('sin ancla no hay plan (no se propone foto); solo se planifican las páginas leídas', () => {
    const planes = planificarFotos(
      [PAGINA_FICHAS],
      [
        borrador('sin-ancla', 0, '00000', null, ['SIN_PRECIO']),
        borrador('crema', 1, '43873', '35.00'),
        borrador('otra-pagina', 0, '43873', '35.00', [], 2),
      ],
    );
    expect(planes.map((p) => p.idBorrador)).toEqual(['crema']);
    expect(planificarFotos([], BORRADORES_FICHAS)).toEqual([]);
  });
});
