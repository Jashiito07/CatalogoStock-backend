import type { BorradorExtraido } from './lectura/borrador-extraido.js';
import {
  CodigoCatalogo,
  codigosDesdeLectura,
  MENSAJE_DESCRIPCION_CODIGO_INVALIDA,
  MENSAJE_NOMBRE_CODIGO_INVALIDO,
  MENSAJE_PRECIO_CODIGO_INVALIDO,
  MENSAJE_PRECIO_NORMAL_INVALIDO,
  normalizarCodigoCatalogo,
  validarPrecioCodigo,
} from './codigo-catalogo.js';

const ID_CATALOGO = '00000000-0000-4000-8000-000000000c01';

function borrador(parcial: Partial<BorradorExtraido>): BorradorExtraido {
  return {
    pagina: 1,
    posicion: 0,
    codigo: '2037',
    nombre: 'Ohm Now Parfum',
    descripcion: null,
    precio: '39.00',
    precioNormal: '78.00',
    advertencias: [],
    ...parcial,
  };
}

function idsSecuenciales() {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

const base = () =>
  CodigoCatalogo.reconstituir({
    id: '00000000-0000-4000-8000-000000000001',
    idCatalogo: ID_CATALOGO,
    codigo: '2037',
    nombre: 'Ohm Now Parfum',
    precio: '39.00',
    precioNormal: '78.00',
    pagina: 127,
    advertencias: ['NOMBRE_DUDOSO'],
    corregido: false,
  });

describe('Código del PDF para el pedido por encargo (D-91, D-93)', () => {
  it('normaliza el código como lo escribe el Cliente: sin espacios y en mayúsculas', () => {
    expect(normalizarCodigoCatalogo(' 20 37 ')).toBe('2037');
    expect(normalizarCodigoCatalogo('ab12')).toBe('AB12');
    expect(normalizarCodigoCatalogo('CÓD.2037')).toBeNull();
    expect(normalizarCodigoCatalogo('')).toBeNull();
    expect(normalizarCodigoCatalogo('1'.repeat(21))).toBeNull();
    expect(normalizarCodigoCatalogo(2037)).toBeNull();
  });

  it('valida precios como texto decimal exacto, mayores que cero', () => {
    expect(validarPrecioCodigo('39')).toBe('39.00');
    expect(validarPrecioCodigo('12.5')).toBe('12.50');
    expect(() => validarPrecioCodigo('0')).toThrow(MENSAJE_PRECIO_CODIGO_INVALIDO);
    expect(() => validarPrecioCodigo('12.505')).toThrow(MENSAJE_PRECIO_CODIGO_INVALIDO);
    expect(() => validarPrecioCodigo(39)).toThrow(MENSAJE_PRECIO_CODIGO_INVALIDO);
    expect(() => validarPrecioCodigo('100000')).toThrow(MENSAJE_PRECIO_CODIGO_INVALIDO);
  });

  describe('índice desde la lectura del PDF', () => {
    it('D-153: guarda la descripción que propone el lector', () => {
      const [codigo] = codigosDesdeLectura(
        ID_CATALOGO,
        [borrador({ descripcion: 'Perfume (Parfum). Cont. 50 ml.' })],
        idsSecuenciales(),
      );
      expect(codigo.descripcion).toBe('Perfume (Parfum). Cont. 50 ml.');
      expect(codigosDesdeLectura(ID_CATALOGO, [borrador({})], idsSecuenciales())[0].descripcion).toBeNull();
    });

    it('guarda código, nombre, precio de oferta y precio normal, en el orden del PDF', () => {
      const indice = codigosDesdeLectura(
        ID_CATALOGO,
        [
          borrador({ pagina: 3, codigo: '43873', nombre: 'Collar Gilda Doré', precio: '35.00', precioNormal: '44.00' }),
          borrador({ pagina: 1 }),
        ],
        idsSecuenciales(),
      );
      expect(indice.map((c) => c.aPublico())).toEqual([
        expect.objectContaining({ codigo: '2037', nombre: 'Ohm Now Parfum', precio: '39.00', precioNormal: '78.00', pagina: 1 }),
        expect.objectContaining({ codigo: '43873', precio: '35.00', precioNormal: '44.00', pagina: 3 }),
      ]);
      expect(indice.every((c) => c.idCatalogo === ID_CATALOGO && !c.corregido)).toBe(true);
    });

    it('D-119: conserva la zona de la página de la lectura elegida; sin zona queda null', () => {
      const zona = { x: 10, y: 20, ancho: 30, alto: 4.5 };
      const [conZona, sinZona] = codigosDesdeLectura(
        ID_CATALOGO,
        [borrador({ zona }), borrador({ codigo: '43873', pagina: 2 })],
        idsSecuenciales(),
      );
      expect(conZona?.zona).toEqual(zona);
      expect(conZona?.aPublico().zona).toEqual(zona);
      expect(sinZona?.zona).toBeNull();
      // Corregir el precio no pierde la zona.
      expect(conZona?.corregir({ precio: '12.00' }).zona).toEqual(zona);
      expect(base().zona).toBeNull();
    });

    it('D-138: un código repetido guarda las otras páginas donde aparece, con su zona', () => {
      const [cielo] = codigosDesdeLectura(
        ID_CATALOGO,
        [
          borrador({ pagina: 3, zona: { x: 76, y: 42, ancho: 10, alto: 3 } }),
          borrador({ pagina: 7, zona: { x: 80, y: 20, ancho: 10, alto: 3 } }),
          borrador({ pagina: 7, posicion: 5, zona: { x: 1, y: 1, ancho: 5, alto: 2 } }),
        ],
        idsSecuenciales(),
      );
      expect(cielo?.pagina).toBe(3);
      expect(cielo?.ubicaciones).toEqual([{ pagina: 7, zona: { x: 80, y: 20, ancho: 10, alto: 3 }, recorte: null }]);
      expect(cielo?.aPublico().ubicaciones).toHaveLength(1);
      expect(base().ubicaciones).toEqual([]);
    });

    it('D-139: con el texto de las páginas, el recorte es el área sin texto en cada página donde aparece', () => {
      const textos = new Map([
        [3, [{ x: 0, y: 0, ancho: 100, alto: 30 }]],
        [7, [{ x: 0, y: 70, ancho: 100, alto: 30 }]],
      ]);
      const [cielo] = codigosDesdeLectura(
        ID_CATALOGO,
        [borrador({ pagina: 3, zona: { x: 76, y: 20, ancho: 10, alto: 3 } }), borrador({ pagina: 7, zona: { x: 80, y: 80, ancho: 10, alto: 3 } })],
        idsSecuenciales(),
        textos,
      );
      // Página 3: el texto ocupa arriba; la foto queda abajo. Página 7: al revés.
      expect(cielo?.recorte?.y).toBeGreaterThanOrEqual(30);
      const otra = cielo?.ubicaciones[0]?.recorte;
      expect((otra?.y ?? 100) + (otra?.alto ?? 0)).toBeLessThanOrEqual(70);
    });

    it('D-139: dos productos con la misma foto se reparten la foto de izquierda a derecha', () => {
      const textos = new Map([[1, [{ x: 0, y: 80, ancho: 100, alto: 20 }]]]);
      const [a, b] = codigosDesdeLectura(
        ID_CATALOGO,
        [
          borrador({ codigo: '2223', nombre: 'Di que Sí', zona: { x: 30, y: 85, ancho: 8, alto: 2 } }),
          borrador({ codigo: '43559', nombre: 'Aretes', precio: '19.00', zona: { x: 70, y: 85, ancho: 8, alto: 2 } }),
        ],
        idsSecuenciales(),
        textos,
      );
      expect(a?.recorte?.x).toBeLessThan(b?.recorte?.x ?? 0);
      expect((a?.recorte?.x ?? 0) + (a?.recorte?.ancho ?? 0)).toBeLessThanOrEqual(b?.recorte?.x ?? 0);
    });

    it('D-158 (C13 p. 65): las dos partes de un SET «Elige 1 + 1» comparten la foto del SET completo, sin cortarla en las marcas «1»/«2»', () => {
      const textos = new Map([
        [
          65,
          [
            { x: 15, y: 6, ancho: 35, alto: 6 }, // «Elige 1 Delineador…»
            { x: 80, y: 0, ancho: 20, alto: 31 }, // recuadro del SET
            { x: 25, y: 41, ancho: 0.8, alto: 1.1 }, // marca suelta
            { x: 25, y: 61, ancho: 8, alto: 1.1 }, // impreso en el envase
            { x: 25, y: 71, ancho: 0.9, alto: 1.5 }, // «1»
            { x: 51, y: 71, ancho: 1.3, alto: 1.5 }, // «2»
            { x: 15, y: 76, ancho: 66, alto: 6 }, // «1. Con punta fácil…», «2. Acelera…»
            { x: 15, y: 89, ancho: 70, alto: 3 }, // códigos bajo las fotos de los ojos
          ],
        ],
      ]);
      const set = { grupo: 'p65-1' };
      const codigos = codigosDesdeLectura(
        ID_CATALOGO,
        [
          borrador({ pagina: 65, codigo: '4681', nombre: 'Crece Extreme – Rímel Fácil Retirado', precio: '20.50', combinacion: { ...set, parte: 2 }, zona: { x: 80, y: 23, ancho: 7, alto: 1 } }),
          borrador({ pagina: 65, codigo: '5491', nombre: 'Delineador – Azul', precio: '20.50', combinacion: { ...set, parte: 1 }, zona: { x: 18, y: 90, ancho: 7, alto: 2 } }),
          borrador({ pagina: 65, codigo: '5489', nombre: 'Delineador – Negro Mate', precio: '20.50', combinacion: { ...set, parte: 1 }, zona: { x: 67, y: 90, ancho: 8, alto: 2 } }),
        ],
        idsSecuenciales(),
        textos,
      );
      const recortes = codigos.map((c) => c.recorte);
      expect(recortes[1]).toEqual(recortes[0]);
      expect(recortes[2]).toEqual(recortes[0]);
      const r = recortes[0];
      // Abarca la foto entera: desde la izquierda (el delineador) hasta antes del recuadro del SET.
      expect(r?.x).toBeLessThan(15);
      expect(r?.y).toBeLessThan(41);
      expect((r?.y ?? 0) + (r?.alto ?? 0)).toBeGreaterThan(70);
    });

    it('descarta lo que no tiene código válido', () => {
      const indice = codigosDesdeLectura(
        ID_CATALOGO,
        [borrador({ codigo: null }), borrador({ codigo: 'X-1' }), borrador({ codigo: 'ab 12' })],
        idsSecuenciales(),
      );
      expect(indice.map((c) => c.codigo)).toEqual(['AB12']);
    });

    it('un código repetido queda una vez: la lectura con precio, marcada CODIGO_REPETIDO', () => {
      const indice = codigosDesdeLectura(
        ID_CATALOGO,
        [
          borrador({ pagina: 5, precio: null, precioNormal: null, advertencias: ['SIN_PRECIO'] }),
          borrador({ pagina: 9, advertencias: ['PRECIO_EN_OFERTA'] }),
        ],
        idsSecuenciales(),
      );
      expect(indice).toHaveLength(1);
      expect(indice[0]?.aPublico()).toMatchObject({
        precio: '39.00',
        pagina: 9,
        advertencias: ['PRECIO_EN_OFERTA', 'CODIGO_REPETIDO'],
      });
    });

    it('sin precio no se puede pedir (RN-07) y un precio normal no mayor que la oferta se descarta', () => {
      const [sinPrecio, raro] = codigosDesdeLectura(
        ID_CATALOGO,
        [
          borrador({ codigo: 'A1', precio: null, precioNormal: '10.00' }),
          borrador({ codigo: 'A2', pagina: 2, precio: '20.00', precioNormal: '15.00' }),
        ],
        idsSecuenciales(),
      );
      expect(sinPrecio?.pedible).toBe(false);
      expect(sinPrecio?.precioNormal).toBe('10.00');
      expect(raro?.pedible).toBe(true);
      expect(raro?.precioNormal).toBeNull();
    });

    it('D-105: el precio heredado de la oferta se marca como PRECIO_COMPARTIDO y se puede pedir', () => {
      const [codigo] = codigosDesdeLectura(
        ID_CATALOGO,
        [borrador({ codigo: '230', precio: '48.10', precioNormal: '74.00', advertencias: ['PRECIO_HEREDADO', 'PRECIO_EN_OFERTA'] })],
        idsSecuenciales(),
      );
      expect(codigo?.advertencias).toEqual(['PRECIO_COMPARTIDO', 'PRECIO_EN_OFERTA']);
      expect(codigo?.pedible).toBe(true);
    });

    it('D-109: el código de una oferta «2 X 1» guarda su nota y se puede pedir al precio por unidad', () => {
      const [codigo] = codigosDesdeLectura(
        ID_CATALOGO,
        [borrador({ codigo: '4082', precio: '18.00', precioNormal: null, advertencias: ['OFERTA_DOS_POR_UNO'] })],
        idsSecuenciales(),
      );
      expect(codigo?.advertencias).toEqual(['OFERTA_DOS_POR_UNO']);
      expect(codigo?.precio).toBe('18.00');
      expect(codigo?.pedible).toBe(true);
    });

    it('D-111: guarda el grupo y la parte del SET de combinación; un código normal no tiene', () => {
      const [parte, normal] = codigosDesdeLectura(
        ID_CATALOGO,
        [
          borrador({ codigo: '5104', precio: '19.50', advertencias: ['SET_COMBINACION'], combinacion: { grupo: 'p66-1', parte: 2 } }),
          borrador({ codigo: '43873', pagina: 68 }),
        ],
        idsSecuenciales(),
      );
      expect(parte?.aPublico()).toMatchObject({
        codigo: '5104',
        precio: '19.50',
        advertencias: ['SET_COMBINACION'],
        combinacion: { grupo: 'p66-1', parte: 2 },
      });
      expect(normal?.combinacion).toBeNull();
    });

    it('quita las advertencias de la importación retirada (D-65)', () => {
      const [codigo] = codigosDesdeLectura(
        ID_CATALOGO,
        [borrador({ advertencias: ['YA_IMPORTADO', 'NOMBRE_DUDOSO'] })],
        idsSecuenciales(),
      );
      expect(codigo?.advertencias).toEqual(['NOMBRE_DUDOSO']);
    });
  });

  describe('corrección del Vendedor', () => {
    it('D-153: el Vendedor escribe, cambia o quita la descripción breve (máx. 300)', () => {
      const conDescripcion = base().corregir({ descripcion: '  Perfume   floral.  ' });
      expect(conDescripcion.descripcion).toBe('Perfume floral.');
      expect(conDescripcion.aPublico().descripcion).toBe('Perfume floral.');
      expect(conDescripcion.corregir({ nombre: 'Ohm Now' }).descripcion).toBe('Perfume floral.');
      expect(conDescripcion.corregir({ descripcion: '' }).descripcion).toBeNull();
      expect(conDescripcion.corregir({ descripcion: null }).descripcion).toBeNull();
      expect(() => base().corregir({ descripcion: 'x'.repeat(301) })).toThrow(MENSAJE_DESCRIPCION_CODIGO_INVALIDA);
      expect(() => base().corregir({ descripcion: 5 })).toThrow(MENSAJE_DESCRIPCION_CODIGO_INVALIDA);
    });

    it('cambia nombre y precios, queda corregido y sin advertencias', () => {
      const corregido = base().corregir({ nombre: '  Ohm  Now ', precio: '35', precioNormal: '70' });
      expect(corregido.aPublico()).toMatchObject({
        nombre: 'Ohm Now',
        precio: '35.00',
        precioNormal: '70.00',
        advertencias: [],
        corregido: true,
      });
    });

    it('sin cambios solo lo marca como revisado', () => {
      const revisado = base().corregir({});
      expect(revisado.aPublico()).toMatchObject({ precio: '39.00', advertencias: [], corregido: true });
    });

    it('precioNormal null quita la oferta; un precio normal menor o igual a la oferta se rechaza', () => {
      expect(base().corregir({ precioNormal: null }).precioNormal).toBeNull();
      expect(() => base().corregir({ precioNormal: '39.00' })).toThrow(MENSAJE_PRECIO_NORMAL_INVALIDO);
    });

    it('D-109 y D-111: conserva las notas de la oferta y el SET de combinación', () => {
      const parte = CodigoCatalogo.reconstituir({
        ...base().aPublico(),
        advertencias: ['NOMBRE_DUDOSO', 'SET_COMBINACION', 'OFERTA_DOS_POR_UNO'],
        combinacion: { grupo: 'p66-1', parte: 2 },
      });
      const corregido = parte.corregir({ nombre: 'Delineador Plumón Tattoo' });
      expect(corregido.advertencias).toEqual(['SET_COMBINACION', 'OFERTA_DOS_POR_UNO']);
      expect(corregido.aPublico().combinacion).toEqual({ grupo: 'p66-1', parte: 2 });
    });

    it('subir el precio por encima del normal deja de ser oferta', () => {
      expect(base().corregir({ precio: '80.00' }).precioNormal).toBeNull();
    });

    it('rechaza nombres vacíos y precios inválidos', () => {
      expect(() => base().corregir({ nombre: ' ' })).toThrow(MENSAJE_NOMBRE_CODIGO_INVALIDO);
      expect(() => base().corregir({ precio: '-1' })).toThrow(MENSAJE_PRECIO_CODIGO_INVALIDO);
    });
  });
});
