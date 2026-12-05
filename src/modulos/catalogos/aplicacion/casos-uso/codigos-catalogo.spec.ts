import { Catalogo } from '../../dominio/catalogo.js';
import { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import { PdfIlegibleError } from '../../dominio/errores-catalogo.js';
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
        nombre: 'Ohm Now Parfum',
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
        nombre: 'Ohm Now Parfum',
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
});
