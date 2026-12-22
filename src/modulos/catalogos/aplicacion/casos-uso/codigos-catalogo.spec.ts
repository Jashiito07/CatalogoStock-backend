import { Catalogo } from '../../dominio/catalogo.js';
import { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import { PdfIlegibleError } from '../../dominio/errores-catalogo.js';
import { AjustarZonasCatalogoCasoUso, MAXIMO_CAMBIOS_ZONA } from './ajustar-zonas-catalogo.caso-uso.js';
import { BuscarCodigoCatalogoCasoUso } from './buscar-codigo-catalogo.caso-uso.js';
import { CorregirCodigoCatalogoCasoUso } from './corregir-codigo-catalogo.caso-uso.js';
import {
  AlmacenEnMemoria,
  AuditoriaFalsa,
  CatalogoRepositorioEnMemoria,
  CLIENTE,
  CodigoRepositorioEnMemoria,
  DirectorioMarcasEnMemoria,
  generadorIdSecuencial,
  ID_AVON,
  ID_INACTIVA,
  ID_OTRO_VENDEDOR,
  ID_VENDEDOR,
  ID_YANBAL,
  INICIO,
  LectorPdfFalso,
  OTRO_VENDEDOR,
  paginaYanbal,
  pdf,
  UnidadDeTrabajoFalsa,
  VENDEDOR,
} from './dobles.prueba-spec.js';
import { LeerCodigosCatalogoCasoUso } from './leer-codigos-catalogo.caso-uso.js';
import { ListarCodigosCatalogoCasoUso } from './listar-codigos-catalogo.caso-uso.js';

const ID_CAT_YANBAL = '00000000-0000-4000-8000-000000000c01';
const ID_CAT_AVON = '00000000-0000-4000-8000-000000000c02';
const ID_CAT_INACTIVA = '00000000-0000-4000-8000-000000000c03';

describe('Índice de códigos del PDF: pedido por encargo (D-91, D-92)', () => {
  let catalogos: CatalogoRepositorioEnMemoria;
  let codigos: CodigoRepositorioEnMemoria;
  let marcas: DirectorioMarcasEnMemoria;
  let almacen: AlmacenEnMemoria;
  let lector: LectorPdfFalso;
  let unidad: UnidadDeTrabajoFalsa;
  let auditoria: AuditoriaFalsa;
  let leer: LeerCodigosCatalogoCasoUso;
  let listar: ListarCodigosCatalogoCasoUso;
  let buscar: BuscarCodigoCatalogoCasoUso;
  let corregir: CorregirCodigoCatalogoCasoUso;

  const actual = () => codigos.codigos.find((c) => c.codigo === '2037')!;

  function catalogo(id: string, marcaId: string, idVendedor = ID_VENDEDOR): Catalogo {
    const c = Catalogo.crear({
      id,
      idVendedor,
      marcaId,
      nombre: 'Campaña 12',
      tamanioBytes: 100,
      ahora: INICIO,
    });
    catalogos.catalogos.push(c);
    void almacen.guardar(c.nombreArchivo, pdf(id));
    return c;
  }

  const estadoDe = (id: string) => catalogos.catalogos.find((c) => c.id === id)?.estadoLectura;

  beforeEach(() => {
    catalogos = new CatalogoRepositorioEnMemoria();
    codigos = new CodigoRepositorioEnMemoria();
    marcas = new DirectorioMarcasEnMemoria();
    almacen = new AlmacenEnMemoria();
    lector = new LectorPdfFalso();
    unidad = new UnidadDeTrabajoFalsa();
    auditoria = new AuditoriaFalsa(unidad);
    leer = new LeerCodigosCatalogoCasoUso(
      catalogos,
      codigos,
      almacen,
      lector,
      generadorIdSecuencial(),
      unidad,
    );
    listar = new ListarCodigosCatalogoCasoUso(catalogos, codigos, marcas);
    buscar = new BuscarCodigoCatalogoCasoUso(catalogos, codigos, marcas);
    corregir = new CorregirCodigoCatalogoCasoUso(catalogos, codigos, unidad, auditoria);
    lector.paginas = [
      paginaYanbal(127, [
        { nombre: 'Ohm Now Parfum', precio: '39.00', normal: '78.00', codigo: '2037' },
        { nombre: 'Labial Hidra Color', codigo: '51234' },
      ]),
    ];
  });

  describe('leer', () => {
    it('guarda el índice del PDF y deja la lectura LISTA', async () => {
      catalogo(ID_CAT_YANBAL, ID_YANBAL);
      expect(await leer.ejecutar(ID_CAT_YANBAL)).toEqual({ estado: 'LISTA', codigos: 2 });
      expect(estadoDe(ID_CAT_YANBAL)).toBe('LISTA');
      const ohm = codigos.codigos.find((c) => c.codigo === '2037');
      expect(ohm?.aPublico()).toMatchObject({
        nombre: 'Ohm Now',
        precio: '39.00',
        precioNormal: '78.00',
        pagina: 127,
      });
      expect(codigos.codigos.find((c) => c.codigo === '51234')?.pedible).toBe(false);
    });

    it('releer reemplaza el índice sin dejar códigos viejos', async () => {
      catalogo(ID_CAT_YANBAL, ID_YANBAL);
      await leer.ejecutar(ID_CAT_YANBAL);
      lector.paginas = [paginaYanbal(1, [{ nombre: 'Crema Mani', precio: '10.00', codigo: '999' }])];
      await leer.ejecutar(ID_CAT_YANBAL);
      expect(codigos.codigos.map((c) => c.codigo)).toEqual(['999']);
    });

    it('PDF ilegible, sin códigos o sin archivo: FALLIDA y sin índice a medias', async () => {
      catalogo(ID_CAT_YANBAL, ID_YANBAL);
      lector.error = new PdfIlegibleError('El PDF está dañado o no se puede leer.');
      expect(await leer.ejecutar(ID_CAT_YANBAL)).toMatchObject({ estado: 'FALLIDA' });
      expect(estadoDe(ID_CAT_YANBAL)).toBe('FALLIDA');

      lector.error = undefined;
      lector.paginas = [{ numero: 1, ancho: 500, alto: 700, bloques: [] }];
      expect(await leer.ejecutar(ID_CAT_YANBAL)).toMatchObject({ estado: 'FALLIDA' });

      const sinArchivo = catalogo(ID_CAT_AVON, ID_AVON);
      await almacen.eliminar(sinArchivo.nombreArchivo);
      expect(await leer.ejecutar(ID_CAT_AVON)).toMatchObject({
        estado: 'FALLIDA',
        motivo: expect.stringContaining('Falta el archivo') as string,
      });
      expect(codigos.codigos).toEqual([]);
    });

    it('un catálogo eliminado antes de su turno se omite', async () => {
      expect(await leer.ejecutar(ID_CAT_YANBAL)).toEqual({ estado: 'OMITIDA' });
    });
  });

  describe('listar el índice', () => {
    beforeEach(async () => {
      catalogo(ID_CAT_YANBAL, ID_YANBAL);
      await leer.ejecutar(ID_CAT_YANBAL);
    });

    it('el Vendedor ve todo su índice, también lo que no tiene precio', async () => {
      const { codigos: lista } = await listar.ejecutar(VENDEDOR, ID_CAT_YANBAL);
      expect(lista.map((c) => c.codigo).toSorted()).toEqual(['2037', '51234']);
    });

    it('el Cliente solo recibe lo que puede pedir (con precio)', async () => {
      const { codigos: lista } = await listar.ejecutar(CLIENTE, ID_CAT_YANBAL);
      expect(lista.map((c) => c.codigo)).toEqual(['2037']);
    });

    it('catálogo de otro Vendedor, archivado o de marca inactiva: 404 sin revelar nada', async () => {
      await expect(listar.ejecutar(OTRO_VENDEDOR, ID_CAT_YANBAL)).rejects.toMatchObject({
        codigo: 'CATALOGO_NO_ENCONTRADO',
      });
      catalogo(ID_CAT_INACTIVA, ID_INACTIVA);
      await expect(listar.ejecutar(CLIENTE, ID_CAT_INACTIVA)).rejects.toMatchObject({
        codigo: 'CATALOGO_NO_ENCONTRADO',
      });
      await catalogos.actualizarEstado(catalogos.catalogos[0]!.archivar(INICIO));
      await expect(listar.ejecutar(CLIENTE, ID_CAT_YANBAL)).rejects.toMatchObject({
        codigo: 'CATALOGO_NO_ENCONTRADO',
      });
    });
  });

  describe('buscar (verificación del servidor, RN-07)', () => {
    beforeEach(async () => {
      catalogo(ID_CAT_YANBAL, ID_YANBAL);
      await leer.ejecutar(ID_CAT_YANBAL);
    });

    it('2037 en Yanbal devuelve nombre y precio oficiales del PDF', async () => {
      const { codigo, catalogo: cat } = await buscar.ejecutar(ID_YANBAL, ' 2037 ');
      expect(cat.id).toBe(ID_CAT_YANBAL);
      expect(codigo.aPublico()).toMatchObject({
        codigo: '2037',
        nombre: 'Ohm Now',
        precio: '39.00',
        precioNormal: '78.00',
      });
    });

    it('código inexistente, de otra marca o sin precio: CODIGO_NO_ENCONTRADO', async () => {
      await expect(buscar.ejecutar(ID_YANBAL, '1111')).rejects.toMatchObject({
        codigo: 'CODIGO_NO_ENCONTRADO',
      });
      await expect(buscar.ejecutar(ID_AVON, '2037')).rejects.toMatchObject({
        codigo: 'CODIGO_NO_ENCONTRADO',
      });
      await expect(buscar.ejecutar(ID_YANBAL, '51234')).rejects.toMatchObject({
        codigo: 'CODIGO_NO_ENCONTRADO',
      });
      await expect(buscar.ejecutar(ID_YANBAL, 'CÓD 2037')).rejects.toMatchObject({
        codigo: 'CODIGO_NO_ENCONTRADO',
      });
    });

    it('un catálogo archivado ya no vale; una marca inactiva responde MARCA_NO_ENCONTRADA', async () => {
      await catalogos.actualizarEstado(catalogos.catalogos[0]!.archivar(INICIO));
      await expect(buscar.ejecutar(ID_YANBAL, '2037')).rejects.toMatchObject({
        codigo: 'CODIGO_NO_ENCONTRADO',
      });
      await expect(buscar.ejecutar(ID_INACTIVA, '2037')).rejects.toMatchObject({
        codigo: 'MARCA_NO_ENCONTRADA',
      });
    });

    it('mientras la lectura no está LISTA no encuentra nada', async () => {
      await catalogos.actualizarLectura(catalogos.catalogos[0]!.conLectura('PROCESANDO'));
      await expect(buscar.ejecutar(ID_YANBAL, '2037')).rejects.toMatchObject({
        codigo: 'CODIGO_NO_ENCONTRADO',
      });
    });
  });

  describe('corregir', () => {
    let sinPrecio: CodigoCatalogo;

    beforeEach(async () => {
      catalogo(ID_CAT_YANBAL, ID_YANBAL);
      await leer.ejecutar(ID_CAT_YANBAL);
      sinPrecio = codigos.codigos.find((c) => c.codigo === '51234')!;
    });

    it('el Vendedor completa el precio: ya se puede pedir y queda en la bitácora', async () => {
      const corregido = await corregir.ejecutar({
        idVendedor: ID_VENDEDOR,
        idCatalogo: ID_CAT_YANBAL,
        idCodigo: sinPrecio.id,
        cambios: { precio: '12.90' },
      });
      expect(corregido.aPublico()).toMatchObject({ precio: '12.90', corregido: true, advertencias: [] });
      expect((await buscar.ejecutar(ID_YANBAL, '51234')).codigo.precio).toBe('12.90');
      expect(auditoria.registradas).toEqual([
        {
          actividad: {
            accion: 'CODIGO_CATALOGO_CORREGIDO',
            idUsuario: ID_VENDEDOR,
            entidad: 'CATALOGO',
            idEntidad: ID_CAT_YANBAL,
            detalle: {
              codigo: '51234',
              nombreAnterior: 'Labial Hidra Color',
              nombreNuevo: 'Labial Hidra Color',
              precioAnterior: null,
              precioNuevo: '12.90',
              precioNormalAnterior: null,
              precioNormalNuevo: null,
            },
          },
          enTransaccion: true,
        },
      ]);
    });

    it('otro Vendedor o un código de otro catálogo: 404', async () => {
      await expect(
        corregir.ejecutar({
          idVendedor: ID_OTRO_VENDEDOR,
          idCatalogo: ID_CAT_YANBAL,
          idCodigo: sinPrecio.id,
          cambios: { precio: '1.00' },
        }),
      ).rejects.toMatchObject({ codigo: 'CATALOGO_NO_ENCONTRADO' });
      catalogo(ID_CAT_AVON, ID_AVON);
      await expect(
        corregir.ejecutar({
          idVendedor: ID_VENDEDOR,
          idCatalogo: ID_CAT_AVON,
          idCodigo: sinPrecio.id,
          cambios: { precio: '1.00' },
        }),
      ).rejects.toMatchObject({ codigo: 'CODIGO_NO_ENCONTRADO' });
      expect(auditoria.registradas).toEqual([]);
    });
  });
  describe('ajustar zonas de la revista (D-119, parte F)', () => {
    let ajustar: AjustarZonasCatalogoCasoUso;
    let perfume: CodigoCatalogo;
    let labial: CodigoCatalogo;
    const intentar = (cambios: unknown) =>
      ajustar.ejecutar({ idVendedor: ID_VENDEDOR, idCatalogo: ID_CAT_YANBAL, cambios });

    beforeEach(async () => {
      ajustar = new AjustarZonasCatalogoCasoUso(catalogos, codigos, unidad, auditoria);
      catalogo(ID_CAT_YANBAL, ID_YANBAL);
      await leer.ejecutar(ID_CAT_YANBAL);
      perfume = codigos.codigos.find((c) => c.codigo === '2037')!;
      labial = codigos.codigos.find((c) => c.codigo === '51234')!;
    });

    it('mueve un botón y quita otro, sin marcarlos como revisados, con un solo registro', async () => {
      const ajustados = await ajustar.ejecutar({
        idVendedor: ID_VENDEDOR,
        idCatalogo: ID_CAT_YANBAL,
        cambios: [
          { idCodigo: perfume.id, zona: { x: 12.345, y: 40, ancho: 20, alto: 5 } },
          { idCodigo: labial.id, zona: null },
        ],
      });

      expect(ajustados.map((c) => c.zona)).toEqual([{ x: 12.35, y: 40, ancho: 20, alto: 5 }, null]);
      const guardado = codigos.codigos.find((c) => c.id === perfume.id)!;
      expect(guardado.zona).toEqual({ x: 12.35, y: 40, ancho: 20, alto: 5 });
      expect(guardado.corregido).toBe(false);
      expect(guardado.advertencias).toEqual(perfume.advertencias);
      expect(guardado.nombre).toBe(perfume.nombre);
      expect(auditoria.registradas).toHaveLength(1);
      expect(auditoria.registradas[0]).toMatchObject({
        actividad: {
          accion: 'CODIGO_CATALOGO_CORREGIDO',
          entidad: 'CATALOGO',
          idEntidad: ID_CAT_YANBAL,
          detalle: {
            ajuste: 'ZONA',
            codigos: ['2037', '51234'],
            zonasNuevas: ['12.35,40,20,5', 'sin zona'],
          },
        },
        enTransaccion: true,
      });
    });

    it('D-167: el botón movido o quitado queda fijo; cambiar solo el color no lo fija', async () => {
      await intentar([
        { idCodigo: perfume.id, recorte: { x: 10, y: 10, ancho: 30, alto: 30 } },
        { idCodigo: labial.id, color: '#aa0000' },
      ]);
      expect(codigos.codigos.find((c) => c.id === perfume.id)?.botonFijo).toBe(true);
      expect(codigos.codigos.find((c) => c.id === labial.id)?.botonFijo).toBe(false);
      await intentar([{ idCodigo: labial.id, zona: null }]);
      expect(codigos.codigos.find((c) => c.id === labial.id)?.aPublico().botonFijo).toBe(true);
    });

    it('D-167: al releer el PDF, el botón fijo y las correcciones se conservan; lo demás se lee de nuevo', async () => {
      await intentar([{ idCodigo: perfume.id, zona: { x: 70, y: 80, ancho: 10, alto: 5 }, recorte: { x: 60, y: 60, ancho: 25, alto: 25 } }]);
      const corregir2 = new CorregirCodigoCatalogoCasoUso(catalogos, codigos, unidad, auditoria);
      await corregir2.ejecutar({
        idVendedor: ID_VENDEDOR,
        idCatalogo: ID_CAT_YANBAL,
        idCodigo: labial.id,
        cambios: { nombre: 'Labial Hidra Color Rojo', precio: '12.00' },
      });
      await leer.ejecutar(ID_CAT_YANBAL);
      const ohm = codigos.codigos.find((c) => c.codigo === '2037')!;
      expect(ohm.id).not.toBe(perfume.id);
      expect(ohm.botonFijo).toBe(true);
      expect(ohm.zona).toEqual({ x: 70, y: 80, ancho: 10, alto: 5 });
      expect(ohm.recorte).toEqual({ x: 60, y: 60, ancho: 25, alto: 25 });
      expect(ohm.nombre).toBe('Ohm Now');
      const rojo = codigos.codigos.find((c) => c.codigo === '51234')!;
      expect(rojo).toMatchObject({ nombre: 'Labial Hidra Color Rojo', precio: '12.00', corregido: true, botonFijo: false });
    });

    describe('D-169: botón en otra página donde se repite el código', () => {
      let ohm: CodigoCatalogo;
      let otra: number;

      beforeEach(async () => {
        // El mismo perfume sale también en la página 9 (como la bolsa de regalo en varias páginas).
        lector.paginas = [
          ...lector.paginas,
          paginaYanbal(9, [{ nombre: 'Ohm Now Parfum', precio: '39.00', normal: '78.00', codigo: '2037' }]),
        ];
        await leer.ejecutar(ID_CAT_YANBAL);
        ohm = codigos.codigos.find((c) => c.codigo === '2037')!;
        otra = ohm.ubicaciones[0].pagina;
      });

      it('se mueve solo en esa página y queda fijo allí; la página principal no cambia', async () => {
        expect(ohm.ubicaciones).toHaveLength(1);
        const recorte = { x: 40, y: 50, ancho: 20, alto: 20 };
        await intentar([{ idCodigo: ohm.id, pagina: otra, recorte }]);
        const guardado = codigos.codigos.find((c) => c.id === ohm.id)!;
        expect(guardado.ubicaciones[0]).toMatchObject({ pagina: otra, recorte, botonFijo: true });
        expect(guardado.recorte).toEqual(ohm.recorte);
        expect(guardado.zona).toEqual(ohm.zona);
        expect(guardado.botonFijo).toBe(false);
        expect(auditoria.registradas[0]).toMatchObject({ actividad: { detalle: { paginas: [String(otra)] } } });
      });

      it('la página principal enviada como `pagina` se ajusta como antes', async () => {
        await intentar([{ idCodigo: ohm.id, pagina: ohm.pagina, zona: { x: 5, y: 5, ancho: 10, alto: 3 } }]);
        const guardado = codigos.codigos.find((c) => c.id === ohm.id)!;
        expect(guardado).toMatchObject({ zona: { x: 5, y: 5, ancho: 10, alto: 3 }, botonFijo: true });
        expect(guardado.ubicaciones[0].botonFijo).toBeUndefined();
      });

      it('quitar el botón en esa página lo deja sin zona solo allí', async () => {
        await intentar([{ idCodigo: ohm.id, pagina: otra, zona: null }]);
        const guardado = codigos.codigos.find((c) => c.id === ohm.id)!;
        expect(guardado.ubicaciones[0]).toMatchObject({ zona: null, botonFijo: true });
        expect(guardado.zona).not.toBeNull();
      });

      it('al releer el PDF, el botón fijado en esa página se conserva', async () => {
        const recorte = { x: 41, y: 51, ancho: 21, alto: 21 };
        await intentar([{ idCodigo: ohm.id, pagina: otra, recorte }]);
        await leer.ejecutar(ID_CAT_YANBAL);
        const releido = codigos.codigos.find((c) => c.codigo === '2037')!;
        expect(releido.ubicaciones[0]).toMatchObject({ pagina: otra, recorte, botonFijo: true });
        expect(releido.aPublico().ubicaciones[0].botonFijo).toBe(true);
      });

      it('rechaza una página donde no está el código o mal escrita, sin guardar nada', async () => {
        const recorte = { x: 1, y: 1, ancho: 5, alto: 5 };
        for (const pagina of [55, 0, 1.5, '9']) {
          await expect(intentar([{ idCodigo: ohm.id, pagina, recorte }])).rejects.toMatchObject({
            codigo: 'DATOS_INVALIDOS',
          });
        }
        expect(auditoria.registradas).toEqual([]);
      });
    });

    const deEnfrente = () => (perfume.pagina % 2 === 0 ? perfume.pagina + 1 : perfume.pagina - 1);

    describe('D-181: botón en la página de enfrente, donde está la foto', () => {
      const lugar = { x: 40, y: 50, ancho: 20, alto: 20 };

      it('se agrega allí, fijo, y la página del código no cambia', async () => {
        await intentar([{ idCodigo: perfume.id, pagina: deEnfrente(), zona: lugar, recorte: lugar }]);
        expect(actual().ubicaciones).toEqual([{ pagina: deEnfrente(), zona: lugar, recorte: lugar, botonFijo: true }]);
        expect(actual()).toMatchObject({ pagina: perfume.pagina, zona: perfume.zona, botonFijo: false });
      });

      it('al releer el PDF se conserva, aunque allí no esté impreso el código', async () => {
        await intentar([{ idCodigo: perfume.id, pagina: deEnfrente(), zona: lugar, recorte: lugar }]);
        await intentar([{ idCodigo: perfume.id, pagina: perfume.pagina, zona: null }]);
        await leer.ejecutar(ID_CAT_YANBAL);
        expect(actual().zona).toBeNull();
        expect(actual().ubicaciones).toEqual([{ pagina: deEnfrente(), zona: lugar, recorte: lugar, botonFijo: true }]);
      });

      it('llega a producción con la réplica (D-174)', async () => {
        await intentar([{ idCodigo: perfume.id, pagina: deEnfrente(), zona: lugar, recorte: lugar }]);
        const enProduccion = perfume.conReplica(actual().aReplica());
        expect(enProduccion.ubicaciones).toEqual(actual().ubicaciones);
      });

      it('no se acepta en otro pliego', async () => {
        await expect(
          intentar([{ idCodigo: perfume.id, pagina: Math.max(perfume.pagina, deEnfrente()) + 1, zona: lugar }]),
        ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
        expect(actual().ubicaciones).toEqual([]);
      });
    });

    it('todo o nada: una zona fuera de la página no guarda ningún cambio', async () => {
      const antes = codigos.codigos.find((c) => c.id === perfume.id)!.zona;
      await expect(
        ajustar.ejecutar({
          idVendedor: ID_VENDEDOR,
          idCatalogo: ID_CAT_YANBAL,
          cambios: [
            { idCodigo: perfume.id, zona: { x: 1, y: 1, ancho: 5, alto: 5 } },
            { idCodigo: labial.id, zona: { x: 90, y: 10, ancho: 20, alto: 5 } },
          ],
        }),
      ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
      expect(codigos.codigos.find((c) => c.id === perfume.id)!.zona).toEqual(antes);
      expect(auditoria.registradas).toEqual([]);
    });

    it('rechaza listas vacías, repetidas, demasiado largas o con zonas mal formadas', async () => {
      const zona = { x: 1, y: 1, ancho: 5, alto: 5 };
      await expect(intentar([])).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
      await expect(intentar('x')).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
      await expect(
        intentar([
          { idCodigo: perfume.id, zona },
          { idCodigo: perfume.id.toUpperCase(), zona },
        ]),
      ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
      await expect(
        intentar(Array.from({ length: MAXIMO_CAMBIOS_ZONA + 1 }, () => ({ idCodigo: perfume.id, zona }))),
      ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
      await expect(intentar([{ idCodigo: 'no-uuid', zona }])).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
      await expect(intentar([{ idCodigo: perfume.id }])).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
      for (const mala of [{ x: '1', y: 1, ancho: 5, alto: 5 }, { x: 1, y: 1, ancho: 0, alto: 5 }, { x: -1, y: 1, ancho: 5, alto: 5 }, [1, 2, 3, 4]]) {
        await expect(intentar([{ idCodigo: perfume.id, zona: mala }])).rejects.toMatchObject({
          codigo: 'DATOS_INVALIDOS',
        });
      }
      expect(auditoria.registradas).toEqual([]);
    });

    it('otro Vendedor o un código de otro catálogo: 404', async () => {
      const cambios = [{ idCodigo: perfume.id, zona: null }];
      await expect(
        ajustar.ejecutar({ idVendedor: ID_OTRO_VENDEDOR, idCatalogo: ID_CAT_YANBAL, cambios }),
      ).rejects.toMatchObject({ codigo: 'CATALOGO_NO_ENCONTRADO' });
      catalogo(ID_CAT_AVON, ID_AVON);
      await expect(
        ajustar.ejecutar({ idVendedor: ID_VENDEDOR, idCatalogo: ID_CAT_AVON, cambios }),
      ).rejects.toMatchObject({ codigo: 'CODIGO_NO_ENCONTRADO' });
      expect(auditoria.registradas).toEqual([]);
    });

    it('corregir el nombre después conserva la zona ajustada', async () => {
      await ajustar.ejecutar({
        idVendedor: ID_VENDEDOR,
        idCatalogo: ID_CAT_YANBAL,
        cambios: [{ idCodigo: perfume.id, zona: { x: 5, y: 5, ancho: 10, alto: 3 } }],
      });
      const corregido = await corregir.ejecutar({
        idVendedor: ID_VENDEDOR,
        idCatalogo: ID_CAT_YANBAL,
        idCodigo: perfume.id,
        cambios: { nombre: 'Ohm Now' },
      });
      expect(corregido.zona).toEqual({ x: 5, y: 5, ancho: 10, alto: 3 });
    });
  });

  describe('color y recorte de la revista (REV2, D-130, D-131, D-134)', () => {
    it('el Vendedor corrige el color del tono y el recorte de la foto sin tocar la zona', async () => {
      const ajustar = new AjustarZonasCatalogoCasoUso(catalogos, codigos, unidad, auditoria);
      catalogo(ID_CAT_YANBAL, ID_YANBAL);
      await leer.ejecutar(ID_CAT_YANBAL);
      const perfume = codigos.codigos.find((c) => c.codigo === '2037')!;
      const [ajustado] = await ajustar.ejecutar({
        idVendedor: ID_VENDEDOR,
        idCatalogo: ID_CAT_YANBAL,
        cambios: [{ idCodigo: perfume.id, color: '#C0392B', recorte: { x: 10, y: 20, ancho: 30, alto: 25 } }],
      });
      expect(ajustado?.color).toBe('#c0392b');
      expect(ajustado?.recorte).toEqual({ x: 10, y: 20, ancho: 30, alto: 25 });
      expect(ajustado?.zona).toEqual(perfume.zona);
      expect(auditoria.registradas.at(-1)?.actividad.detalle).toMatchObject({ colores: ['#c0392b'] });

      await expect(
        ajustar.ejecutar({ idVendedor: ID_VENDEDOR, idCatalogo: ID_CAT_YANBAL, cambios: [{ idCodigo: perfume.id, color: 'rojo' }] }),
      ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
      const [sinColor] = await ajustar.ejecutar({
        idVendedor: ID_VENDEDOR,
        idCatalogo: ID_CAT_YANBAL,
        cambios: [{ idCodigo: perfume.id, color: null }],
      });
      expect(sinColor?.color).toBeNull();
      expect(sinColor?.recorte).toEqual({ x: 10, y: 20, ancho: 30, alto: 25 });
    });
  });
});
