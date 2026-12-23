import { Readable } from 'node:stream';
import {
  AlmacenEnMemoria,
  AuditoriaFalsa,
  CatalogoRepositorioEnMemoria,
  CodigoRepositorioEnMemoria,
  CLIENTE,
  DirectorioMarcasEnMemoria,
  generadorIdSecuencial,
  ID_AVON,
  ID_INACTIVA,
  ID_MARCA_INEXISTENTE,
  ID_OTRO_VENDEDOR,
  ID_VENDEDOR,
  ID_YANBAL,
  OTRO_VENDEDOR,
  pdf,
  PlanificadorFalso,
  RelojFalso,
  UnidadDeTrabajoFalsa,
  VENDEDOR,
} from './dobles.prueba-spec.js';
import { EliminarCatalogoCasoUso } from './eliminar-catalogo.caso-uso.js';
import { ListarCatalogosCasoUso } from './listar-catalogos.caso-uso.js';
import { ObtenerArchivoCatalogoCasoUso } from './obtener-archivo-catalogo.caso-uso.js';
import { GenerarPaginasCatalogoCasoUso, ObtenerPaginaCatalogoCasoUso } from './paginas-catalogo.caso-uso.js';
import type { ImagenesPagina, RenderizadorPaginas } from '../puertos/renderizador-paginas.puerto.js';
import { PublicarCatalogoCasoUso } from './publicar-catalogo.caso-uso.js';

/** D-119: imágenes falsas de una página (grande y miniatura). */
const imagenes = (n: number): ImagenesPagina => ({ grande: new Uint8Array([n, 1]), miniatura: new Uint8Array([n]) });

/** D-119: dibuja `total` páginas falsas; con `falloEn`, esa página falla. */
const renderizador = (total: number, falloEn?: number): RenderizadorPaginas => ({
  async dibujar(_pdf, alDibujar) {
    for (let n = 1; n <= total; n++) {
      if (n === falloEn) throw new Error('Página dañada');
      await alDibujar(n, imagenes(n));
    }
    return total;
  },
});

describe('Casos de uso de catálogos (D-65, RF-CAT-01)', () => {
  let catalogos: CatalogoRepositorioEnMemoria;
  let marcas: DirectorioMarcasEnMemoria;
  let almacen: AlmacenEnMemoria;
  let unidad: UnidadDeTrabajoFalsa;
  let auditoria: AuditoriaFalsa;
  let planificador: PlanificadorFalso;
  let publicar: PublicarCatalogoCasoUso;
  let listar: ListarCatalogosCasoUso;
  let obtener: ObtenerArchivoCatalogoCasoUso;
  let eliminar: EliminarCatalogoCasoUso;

  beforeEach(() => {
    catalogos = new CatalogoRepositorioEnMemoria();
    marcas = new DirectorioMarcasEnMemoria();
    almacen = new AlmacenEnMemoria();
    unidad = new UnidadDeTrabajoFalsa();
    auditoria = new AuditoriaFalsa(unidad);
    planificador = new PlanificadorFalso();
    publicar = new PublicarCatalogoCasoUso(
      catalogos,
      marcas,
      almacen,
      generadorIdSecuencial(),
      new RelojFalso(),
      unidad,
      auditoria,
      planificador,
    );
    listar = new ListarCatalogosCasoUso(catalogos, marcas, new CodigoRepositorioEnMemoria());
    obtener = new ObtenerArchivoCatalogoCasoUso(catalogos, marcas, almacen);
    eliminar = new EliminarCatalogoCasoUso(catalogos, almacen, unidad, auditoria);
  });

  const nuevo = (
    marcaId: string,
    nombre: string,
    idVendedor: string = ID_VENDEDOR,
  ) =>
    publicar.ejecutar({ idVendedor, marcaId, nombre, contenido: pdf(nombre) });

  describe('publicar', () => {
    it('guarda la ficha VIGENTE y el archivo <uuid>.pdf, y registra CATALOGO_PUBLICADO en la transacción', async () => {
      const contenido = pdf('Campaña 12');
      const { catalogo, marca } = await publicar.ejecutar({
        idVendedor: ID_VENDEDOR,
        marcaId: ID_YANBAL,
        nombre: 'Campaña 12 · 2026',
        contenido,
      });
      expect(catalogo).toMatchObject({
        nombre: 'Campaña 12 · 2026',
        marcaId: ID_YANBAL,
        estado: 'VIGENTE',
        estadoLectura: 'PENDIENTE',
        tamanioBytes: contenido.length,
        archivadoEn: null,
      });
      // D-91: la lectura del PDF queda en cola; la respuesta no la espera.
      expect(planificador.programados).toEqual([catalogo.id]);
      expect(marca.nombre).toBe('Yanbal');
      expect([...almacen.archivos.keys()]).toEqual([`${catalogo.id}.pdf`]);
      expect(catalogos.bloqueos).toEqual([`${ID_VENDEDOR}:${ID_YANBAL}`]);
      expect(auditoria.registradas).toEqual([
        {
          actividad: {
            accion: 'CATALOGO_PUBLICADO',
            idUsuario: ID_VENDEDOR,
            entidad: 'CATALOGO',
            idEntidad: catalogo.id,
            detalle: { marcaId: ID_YANBAL, tamanioBytes: contenido.length },
          },
          enTransaccion: true,
        },
      ]);
    });

    it('archiva el VIGENTE anterior de la misma marca (con archivadoEn); otra marca y otro Vendedor no se tocan', async () => {
      const primero = await nuevo(ID_YANBAL, 'Campaña 11');
      const deAvon = await nuevo(ID_AVON, 'Avon 11');
      const delOtro = await nuevo(ID_YANBAL, 'Del otro', ID_OTRO_VENDEDOR);
      const segundo = await nuevo(ID_YANBAL, 'Campaña 12');

      const porId = new Map(catalogos.catalogos.map((c) => [c.id, c]));
      const archivado = porId.get(primero.catalogo.id);
      expect(archivado?.estado).toBe('ARCHIVADO');
      expect(archivado?.archivadoEn).toBeInstanceOf(Date);
      expect(porId.get(segundo.catalogo.id)?.estado).toBe('VIGENTE');
      expect(porId.get(deAvon.catalogo.id)?.estado).toBe('VIGENTE');
      expect(porId.get(delOtro.catalogo.id)?.estado).toBe('VIGENTE');
      // El archivo del anterior se conserva (sigue disponible para el Vendedor).
      expect(almacen.archivos.size).toBe(4);
    });

    it('firma PDF inválida → 415 TIPO_NO_ADMITIDO sin tocar la base ni el disco', async () => {
      await expect(
        publicar.ejecutar({
          idVendedor: ID_VENDEDOR,
          marcaId: ID_YANBAL,
          nombre: 'Falso',
          contenido: new TextEncoder().encode('<html>'),
        }),
      ).rejects.toMatchObject({
        codigo: 'TIPO_NO_ADMITIDO',
        categoria: 'CONTENIDO_NO_ADMITIDO',
      });
      expect(catalogos.catalogos).toEqual([]);
      expect(almacen.archivos.size).toBe(0);
      expect(auditoria.registradas).toEqual([]);
    });

    it('marca inexistente → 404 MARCA_NO_ENCONTRADA; nombre inválido → 400', async () => {
      await expect(nuevo(ID_MARCA_INEXISTENTE, 'Campaña')).rejects.toMatchObject(
        { codigo: 'MARCA_NO_ENCONTRADA', categoria: 'NO_ENCONTRADO' },
      );
      await expect(nuevo(ID_YANBAL, 'A')).rejects.toMatchObject({
        codigo: 'DATOS_INVALIDOS',
      });
      expect(catalogos.catalogos).toEqual([]);
    });

    it('si falla el guardado del archivo, propaga el error y no deja el archivo', async () => {
      almacen.falloAlGuardar = new Error('disco lleno');
      await expect(nuevo(ID_YANBAL, 'Campaña')).rejects.toThrow('disco lleno');
      expect(almacen.archivos.size).toBe(0);
      expect(planificador.programados).toEqual([]);
    });
  });

  describe('listar', () => {
    it('el Cliente no ve archivados ni catálogos de marcas inactivas', async () => {
      await nuevo(ID_YANBAL, 'Yanbal 11');
      const yanbal = await nuevo(ID_YANBAL, 'Yanbal 12');
      const avon = await nuevo(ID_AVON, 'Avon 12');
      await nuevo(ID_INACTIVA, 'Cyzone 12');

      const delCliente = await listar.ejecutar(CLIENTE);
      // Orden: marca (orden 0 y nombre: Avon, Yanbal).
      expect(delCliente.map((v) => v.catalogo.id)).toEqual([
        avon.catalogo.id,
        yanbal.catalogo.id,
      ]);
      expect(delCliente.every((v) => v.catalogo.estado === 'VIGENTE')).toBe(
        true,
      );
    });

    it('el Vendedor ve todos los suyos (VIGENTE y ARCHIVADO, el más reciente primero) y nunca los de otro', async () => {
      const viejo = await nuevo(ID_YANBAL, 'Yanbal 11');
      const reciente = await nuevo(ID_YANBAL, 'Yanbal 12');
      await nuevo(ID_YANBAL, 'Del otro', ID_OTRO_VENDEDOR);
      const inactiva = await nuevo(ID_INACTIVA, 'Cyzone 12');

      expect((await listar.ejecutar(VENDEDOR)).map((v) => v.catalogo.id)).toEqual(
        [inactiva.catalogo.id, reciente.catalogo.id, viejo.catalogo.id],
      );
      expect(
        (await listar.ejecutar(OTRO_VENDEDOR)).map((v) => v.catalogo.nombre),
      ).toEqual(['Del otro']);
    });
  });

  describe('descargar el archivo', () => {
    it('el Cliente descarga un VIGENTE de marca activa', async () => {
      const { catalogo } = await nuevo(ID_YANBAL, 'Campaña 12');
      const archivo = await obtener.ejecutar(CLIENTE, catalogo.id);
      expect(archivo.id).toBe(catalogo.id);
      expect(archivo.tamanioBytes).toBe(catalogo.tamanioBytes);
    });

    it('el Cliente recibe 404 CATALOGO_NO_ENCONTRADO en un archivado o de marca inactiva; el Vendedor dueño sí lo descarga', async () => {
      const archivado = await nuevo(ID_YANBAL, 'Campaña 11');
      await nuevo(ID_YANBAL, 'Campaña 12');
      const inactiva = await nuevo(ID_INACTIVA, 'Cyzone');

      for (const { catalogo } of [archivado, inactiva]) {
        await expect(
          obtener.ejecutar(CLIENTE, catalogo.id),
        ).rejects.toMatchObject({ codigo: 'CATALOGO_NO_ENCONTRADO' });
        await expect(
          obtener.ejecutar(VENDEDOR, catalogo.id),
        ).resolves.toMatchObject({ id: catalogo.id });
      }
    });

    it('otro Vendedor, un catálogo inexistente o un archivo que falta → 404', async () => {
      const { catalogo } = await nuevo(ID_YANBAL, 'Campaña 12');
      await expect(
        obtener.ejecutar(OTRO_VENDEDOR, catalogo.id),
      ).rejects.toMatchObject({ codigo: 'CATALOGO_NO_ENCONTRADO' });
      await expect(
        obtener.ejecutar(VENDEDOR, ID_MARCA_INEXISTENTE),
      ).rejects.toMatchObject({ codigo: 'CATALOGO_NO_ENCONTRADO' });
      almacen.archivos.clear();
      await expect(
        obtener.ejecutar(VENDEDOR, catalogo.id),
      ).rejects.toMatchObject({ codigo: 'CATALOGO_NO_ENCONTRADO' });
    });
  });

  describe('eliminar', () => {
    it('borra la fila y el archivo, registra CATALOGO_ELIMINADO y no reactiva el archivado', async () => {
      const archivado = await nuevo(ID_YANBAL, 'Campaña 11');
      const vigente = await nuevo(ID_YANBAL, 'Campaña 12');

      await almacen.guardarPagina(vigente.catalogo.id, '1.webp', new Uint8Array([1]));
      await eliminar.ejecutar({
        idVendedor: ID_VENDEDOR,
        idCatalogo: vigente.catalogo.id,
      });
      // D-119: también se borran las imágenes de sus páginas.
      expect(almacen.paginas.size).toBe(0);

      expect(catalogos.catalogos.map((c) => [c.id, c.estado])).toEqual([
        [archivado.catalogo.id, 'ARCHIVADO'],
      ]);
      expect([...almacen.archivos.keys()]).toEqual([
        `${archivado.catalogo.id}.pdf`,
      ]);
      expect(auditoria.registradas.at(-1)).toEqual({
        actividad: {
          accion: 'CATALOGO_ELIMINADO',
          idUsuario: ID_VENDEDOR,
          entidad: 'CATALOGO',
          idEntidad: vigente.catalogo.id,
          detalle: {},
        },
        enTransaccion: true,
      });
    });

    it('responde sin esperar a que se borren las páginas (en R2 son cientos y tardan más de 30 s)', async () => {
      const { catalogo } = await nuevo(ID_YANBAL, 'Campaña 12');
      const lento = vi
        .spyOn(almacen, 'eliminarPaginas')
        // Nunca termina: si el caso de uso la esperara, la prueba se quedaría colgada.
        .mockImplementation(() => new Promise<void>(() => undefined));

      await eliminar.ejecutar({ idVendedor: ID_VENDEDOR, idCatalogo: catalogo.id });

      expect(lento).toHaveBeenCalledOnce();
      expect(catalogos.catalogos).toEqual([]);
      expect([...almacen.archivos.keys()]).toEqual([]);
    });

    it('un error al borrar las páginas no rompe la eliminación', async () => {
      const { catalogo } = await nuevo(ID_YANBAL, 'Campaña 12');
      vi.spyOn(almacen, 'eliminarPaginas').mockRejectedValue(new Error('R2 caído'));

      await expect(
        eliminar.ejecutar({ idVendedor: ID_VENDEDOR, idCatalogo: catalogo.id }),
      ).resolves.toBeUndefined();
      expect(catalogos.catalogos).toEqual([]);
    });

    it('el de otro Vendedor o uno inexistente → 404 y nada cambia', async () => {
      const { catalogo } = await nuevo(ID_YANBAL, 'Campaña 12');
      await expect(
        eliminar.ejecutar({
          idVendedor: ID_OTRO_VENDEDOR,
          idCatalogo: catalogo.id,
        }),
      ).rejects.toMatchObject({ codigo: 'CATALOGO_NO_ENCONTRADO' });
      await expect(
        eliminar.ejecutar({
          idVendedor: ID_VENDEDOR,
          idCatalogo: ID_MARCA_INEXISTENTE,
        }),
      ).rejects.toMatchObject({ codigo: 'CATALOGO_NO_ENCONTRADO' });
      expect(catalogos.catalogos).toHaveLength(1);
      expect(almacen.archivos.size).toBe(1);
    });
  });

  describe('D-119: páginas de la revista', () => {

    it('si el PDF falla justo después de abrirlo, queda FALLIDA y el error no tumba el servidor', async () => {
      const { catalogo } = await nuevo(ID_YANBAL, 'Campaña 12');
      const flujo = new Readable({ read() {} });
      almacen.abrir = () => {
        setImmediate(() => flujo.destroy(new Error('Se cortó la lectura')));
        return Promise.resolve({ contenido: flujo, tamanioBytes: 10 });
      };
      // Borrar las páginas anteriores tarda más que la falla del archivo.
      let atendido = true;
      almacen.eliminarPaginas = async () => {
        atendido &&= flujo.destroyed || flujo.listenerCount('error') > 0;
        await new Promise((listo) => setTimeout(listo, 20));
      };
      const resultado = await new GenerarPaginasCatalogoCasoUso(catalogos, almacen, renderizador(1)).ejecutar(catalogo.id);
      expect(resultado).toEqual({ estado: 'FALLIDA', motivo: 'Se cortó la lectura' });
      expect(atendido).toBe(true);
    });

    it('dibuja y guarda cada página (grande y miniatura) y marca LISTA con el total', async () => {
      const { catalogo } = await nuevo(ID_YANBAL, 'Campaña 12');
      const resultado = await new GenerarPaginasCatalogoCasoUso(catalogos, almacen, renderizador(3)).ejecutar(catalogo.id);
      expect(resultado).toEqual({ estado: 'LISTA', paginas: 3 });
      expect([...almacen.paginas.keys()].toSorted()).toEqual(
        ['1-m.webp', '1.webp', '2-m.webp', '2.webp', '3-m.webp', '3.webp'].map((n) => `${catalogo.id}/${n}`),
      );
      expect(catalogos.catalogos.find((c) => c.id === catalogo.id)).toMatchObject({ estadoPaginas: 'LISTA', totalPaginas: 3 });
    });

    it('si falta el PDF o falla una página marca FALLIDA y no deja páginas a medias', async () => {
      const { catalogo } = await nuevo(ID_YANBAL, 'Campaña 12');
      const fallo = await new GenerarPaginasCatalogoCasoUso(catalogos, almacen, renderizador(3, 2)).ejecutar(catalogo.id);
      expect(fallo).toMatchObject({ estado: 'FALLIDA', motivo: 'Página dañada' });
      expect(almacen.paginas.size).toBe(0);
      expect(catalogos.catalogos.find((c) => c.id === catalogo.id)?.estadoPaginas).toBe('FALLIDA');

      await almacen.eliminar(`${catalogo.id}.pdf`);
      expect(await new GenerarPaginasCatalogoCasoUso(catalogos, almacen, renderizador(1)).ejecutar(catalogo.id)).toMatchObject({
        estado: 'FALLIDA',
        motivo: 'Falta el archivo PDF en el almacenamiento.',
      });
      expect(await new GenerarPaginasCatalogoCasoUso(catalogos, almacen, renderizador(1)).ejecutar('no-existe')).toEqual({
        estado: 'OMITIDA',
      });
    });

    it('entrega una página con las reglas del PDF: Cliente en VIGENTE de marca activa, Vendedor dueño', async () => {
      const archivado = await nuevo(ID_YANBAL, 'Campaña 11');
      const vigente = await nuevo(ID_YANBAL, 'Campaña 12');
      for (const { catalogo } of [archivado, vigente]) {
        await new GenerarPaginasCatalogoCasoUso(catalogos, almacen, renderizador(2)).ejecutar(catalogo.id);
      }
      const obtenerPagina = new ObtenerPaginaCatalogoCasoUso(catalogos, marcas, almacen);

      const imagen = await obtenerPagina.ejecutar(CLIENTE, vigente.catalogo.id, 2, 'miniatura');
      expect(imagen).toMatchObject({ idCatalogo: vigente.catalogo.id, numero: 2, tamanioBytes: 1 });
      await expect(obtenerPagina.ejecutar(CLIENTE, archivado.catalogo.id, 1, 'grande')).rejects.toMatchObject({
        codigo: 'CATALOGO_NO_ENCONTRADO',
      });
      await expect(obtenerPagina.ejecutar(VENDEDOR, archivado.catalogo.id, 1, 'grande')).resolves.toMatchObject({ numero: 1 });
      await expect(obtenerPagina.ejecutar(CLIENTE, vigente.catalogo.id, 3, 'grande')).rejects.toMatchObject({
        codigo: 'CATALOGO_NO_ENCONTRADO',
      });
    });
  });
});
