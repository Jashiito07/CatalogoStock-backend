import type { BloqueTexto, PaginaTexto } from '../../dominio/texto-pagina.js';
import { AsignadorFotos } from '../asignador-fotos.js';
import { CalculadorTotalesImportacion } from '../calculador-totales.js';
import type { TrabajoFotos } from '../procesador-fotos.js';
import { AprobarBorradoresCasoUso } from './aprobar-borradores.caso-uso.js';
import { AsignarFotosCasoUso } from './asignar-fotos.caso-uso.js';
import { CrearImportacionCasoUso } from './crear-importacion.caso-uso.js';
import {
  AlmacenFotosEnMemoria,
  AuditoriaFalsa,
  BorradorRepositorioEnMemoria,
  CalculadorHuellaFalso,
  CreadorProductosFalso,
  DirectorioMarcasEnMemoria,
  FotosProductosFalso,
  generadorIdSecuencial,
  ID_MARCA_ACTIVA,
  ID_VENDEDOR,
  ImportacionRepositorioEnMemoria,
  LectorPdfFalso,
  ProductosExistentesFalso,
  ProgramadorFotosFalso,
  RegistroTecnicoFalso,
  RelojFalso,
  UnidadDeTrabajoFalsa,
} from './dobles.prueba-spec.js';
import { EditarBorradorCasoUso } from './editar-borrador.caso-uso.js';
import { EliminarImportacionCasoUso } from './eliminar-importacion.caso-uso.js';
import { EliminarImportacionesVencidasCasoUso } from './eliminar-importaciones-vencidas.caso-uso.js';
import { ObtenerFotoPropuestaCasoUso } from './obtener-foto-propuesta.caso-uso.js';
import { RecortarFotosCasoUso } from './recortar-fotos.caso-uso.js';

const OTRO_VENDEDOR = '00000000-0000-4000-8000-0000000000ab';
const PDF = Buffer.from('%PDF-1.4 contenido de prueba');
const OTRO_PDF = Buffer.from('%PDF-1.4 otro catalogo distinto');
const FOTO_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg';
const FOTO_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg';

function l(texto: string, x0: number, base: number, altura = 8): BloqueTexto {
  return { texto, x0, x1: x0 + texto.length * altura * 0.5, y0: base - altura, y1: base, altura };
}

/** Yanbal: con oferta (43873), sin precio (5054) y sin código (Jabón, 5.50). */
const PAGINA_YANBAL: PaginaTexto = {
  numero: 12,
  ancho: 510,
  alto: 708,
  bloques: [
    l('Crema Hidratante Mani', 50, 100),
    l('OFERTA US$ 35.00', 50, 112),
    l('P. Normal US$ 44.00', 50, 122),
    l('CÓD. 43873', 50, 134),
    l('Pág. 12', 50, 144),
    l('Esmalte Color Rosa', 50, 200),
    l('CÓD. 5054', 50, 212),
    l('Jabón Líquido Avena', 50, 300),
    l('OFERTA US$ 5.50', 50, 312),
    l('Pág. 54', 50, 322),
  ],
};

const PAGINA_LEONISA: PaginaTexto = {
  numero: 10,
  ancho: 510,
  alto: 708,
  bloques: [
    l('A. Cover Bra', 309, 555, 10),
    l('$48.99', 309, 571, 16),
    l('Ref. 011970 / Copa B.', 309, 616),
  ],
};

describe('D-64: fotos propuestas en los casos de uso de la importación', () => {
  let importaciones: ImportacionRepositorioEnMemoria;
  let borradores: BorradorRepositorioEnMemoria;
  let lector: LectorPdfFalso;
  let existentes: ProductosExistentesFalso;
  let unidad: UnidadDeTrabajoFalsa;
  let reloj: RelojFalso;
  let almacen: AlmacenFotosEnMemoria;
  let fotosProductos: FotosProductosFalso;
  let registro: RegistroTecnicoFalso;
  let programador: ProgramadorFotosFalso;
  /** `unidad.activa` en cada `programar`: debe ser siempre `false` (después de confirmar). */
  let programadoEnTransaccion: boolean[];
  /** `unidad.activa` en cada borrado de archivo: debe ser `false` (después de confirmar). */
  let borradoEnTransaccion: boolean[];
  let crear: CrearImportacionCasoUso;
  let recortar: RecortarFotosCasoUso;
  let aprobar: AprobarBorradoresCasoUso;
  let asignar: AsignarFotosCasoUso;
  let editar: EditarBorradorCasoUso;
  let eliminar: EliminarImportacionCasoUso;
  let retencion: EliminarImportacionesVencidasCasoUso;
  let obtenerFoto: ObtenerFotoPropuestaCasoUso;

  beforeEach(() => {
    importaciones = new ImportacionRepositorioEnMemoria();
    borradores = new BorradorRepositorioEnMemoria();
    const marcas = new DirectorioMarcasEnMemoria();
    lector = new LectorPdfFalso([PAGINA_YANBAL]);
    existentes = new ProductosExistentesFalso();
    const creador = new CreadorProductosFalso(existentes);
    unidad = new UnidadDeTrabajoFalsa();
    const auditoria = new AuditoriaFalsa(unidad);
    reloj = new RelojFalso(new Date('2026-05-20T10:00:00.000Z'));
    almacen = new AlmacenFotosEnMemoria();
    const eliminarOriginal = almacen.eliminar.bind(almacen);
    borradoEnTransaccion = [];
    almacen.eliminar = (nombre: string) => {
      borradoEnTransaccion.push(unidad.activa);
      return eliminarOriginal(nombre);
    };
    fotosProductos = new FotosProductosFalso();
    registro = new RegistroTecnicoFalso();
    programadoEnTransaccion = [];
    programador = new ProgramadorFotosFalso();
    const programarOriginal = programador.programar.bind(programador);
    programador.programar = (trabajo: TrabajoFotos) => {
      programadoEnTransaccion.push(unidad.activa);
      programarOriginal(trabajo);
    };
    const totales = new CalculadorTotalesImportacion(borradores, existentes);
    const asignador = new AsignadorFotos(almacen, fotosProductos, registro);
    crear = new CrearImportacionCasoUso(
      importaciones,
      borradores,
      marcas,
      lector,
      new CalculadorHuellaFalso(),
      generadorIdSecuencial(),
      reloj,
      unidad,
      auditoria,
      totales,
      programador,
    );
    recortar = new RecortarFotosCasoUso(
      importaciones,
      marcas,
      lector,
      new CalculadorHuellaFalso(),
      unidad,
      totales,
      programador,
    );
    aprobar = new AprobarBorradoresCasoUso(
      borradores,
      creador,
      existentes,
      marcas,
      reloj,
      unidad,
      auditoria,
      asignador,
    );
    asignar = new AsignarFotosCasoUso(importaciones, borradores, asignador);
    editar = new EditarBorradorCasoUso(borradores, marcas, existentes, reloj, unidad, almacen);
    eliminar = new EliminarImportacionCasoUso(importaciones, borradores, unidad, auditoria, almacen);
    retencion = new EliminarImportacionesVencidasCasoUso(
      importaciones,
      borradores,
      reloj,
      unidad,
      auditoria,
      almacen,
    );
    obtenerFoto = new ObtenerFotoPropuestaCasoUso(almacen);
  });

  const importar = (idVendedor = ID_VENDEDOR, contenido: Buffer = PDF) =>
    crear.ejecutar({ idVendedor, marcaId: ID_MARCA_ACTIVA, nombreArchivo: 'c.pdf', contenido });
  const porCodigo = (codigo: string | null) =>
    borradores.borradores.find((b) => b.codigo === codigo)!;
  /** Simula el recorte terminado: el borrador tiene la foto y su archivo existe. */
  const conFoto = async (codigo: string | null, nombreArchivo: string, heredada = false) => {
    almacen.archivos.set(nombreArchivo, new TextEncoder().encode(`bytes-${nombreArchivo}`));
    await borradores.guardarFoto(porCodigo(codigo).id, { nombreArchivo, heredada });
  };
  const estadoFotos = (id: string) =>
    importaciones.importaciones.find((i) => i.id === id)?.estadoFotos;

  describe('crear la importación', () => {
    it('Yanbal: nace en PROCESANDO y, ya confirmada la transacción, programa el recorte con el mismo PDF y sus páginas', async () => {
      const vista = await importar();

      expect(vista.importacion.estadoFotos).toBe('PROCESANDO');
      expect(vista.importacion.fotosPropuestas).toBeNull();
      expect(estadoFotos(vista.importacion.id)).toBe('PROCESANDO');
      expect(programador.trabajos).toHaveLength(1);
      expect(programador.trabajos[0]).toEqual({
        idImportacion: vista.importacion.id,
        contenido: PDF,
        paginas: [PAGINA_YANBAL],
      });
      expect(programadoEnTransaccion).toEqual([false]);
    });

    it('Leonisa: sin fotos (estadoFotos null) y no programa nada', async () => {
      lector.paginas = [PAGINA_LEONISA];
      const vista = await importar();
      expect(vista.importacion.estadoFotos).toBeNull();
      expect(programador.trabajos).toEqual([]);
    });

    it('si la importación no se crea (PDF repetido), no programa nada', async () => {
      await importar();
      await expect(importar()).rejects.toMatchObject({ codigo: 'IMPORTACION_DUPLICADA' });
      expect(programador.trabajos).toHaveLength(1);
    });
  });

  describe('POST …/{id}/fotos (volver a recortar)', () => {
    it('con el mismo PDF: marca PROCESANDO con la fila bloqueada, programa el recorte y responde la importación; también en una archivada', async () => {
      const { importacion } = await importar();
      await importaciones.marcarFotos(importacion.id, 'LISTA', 2);
      await importaciones.archivarVigentesDeMarca(ID_VENDEDOR, ID_MARCA_ACTIVA, reloj.ahora());

      const vista = await recortar.ejecutar({
        idVendedor: ID_VENDEDOR,
        idImportacion: importacion.id,
        contenido: PDF,
      });

      expect(vista.importacion).toMatchObject({
        id: importacion.id,
        estado: 'ARCHIVADA',
        estadoFotos: 'PROCESANDO',
        fotosPropuestas: null,
      });
      expect(vista.marca.id).toBe(ID_MARCA_ACTIVA);
      expect(estadoFotos(importacion.id)).toBe('PROCESANDO');
      expect(programador.trabajos.at(-1)).toEqual({
        idImportacion: importacion.id,
        contenido: PDF,
        paginas: [PAGINA_YANBAL],
      });
      expect(programadoEnTransaccion).toEqual([false, false]);
    });

    it('D-60: la de otro Vendedor o una inexistente → 404, sin leer el PDF', async () => {
      const { importacion } = await importar(OTRO_VENDEDOR);
      const llamadas = lector.llamadas;
      for (const idImportacion of [importacion.id, '00000000-0000-4000-8000-000000000999']) {
        await expect(
          recortar.ejecutar({ idVendedor: ID_VENDEDOR, idImportacion, contenido: PDF }),
        ).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
      }
      expect(lector.llamadas).toBe(llamadas);
    });

    it('otro PDF → 422 PDF_DISTINTO; un archivo que no es PDF → 415; recorte en curso → 409 FOTOS_EN_PROCESO', async () => {
      const { importacion } = await importar();
      const base = { idVendedor: ID_VENDEDOR, idImportacion: importacion.id };

      await expect(recortar.ejecutar({ ...base, contenido: OTRO_PDF })).rejects.toMatchObject({
        codigo: 'PDF_DISTINTO',
        categoria: 'REGLA_NEGOCIO',
      });
      await expect(
        recortar.ejecutar({ ...base, contenido: Buffer.from('no soy un pdf') }),
      ).rejects.toMatchObject({ codigo: 'FORMATO_NO_PERMITIDO' });
      // Sigue en PROCESANDO desde la creación.
      await expect(recortar.ejecutar({ ...base, contenido: PDF })).rejects.toMatchObject({
        codigo: 'FOTOS_EN_PROCESO',
        categoria: 'CONFLICTO',
      });
      expect(programador.trabajos).toHaveLength(1);
    });

    it('un catálogo de Leonisa → 422 SIN_FOTOS_PARA_PERFIL', async () => {
      lector.paginas = [PAGINA_LEONISA];
      const { importacion } = await importar();
      await expect(
        recortar.ejecutar({ idVendedor: ID_VENDEDOR, idImportacion: importacion.id, contenido: PDF }),
      ).rejects.toMatchObject({ codigo: 'SIN_FOTOS_PARA_PERFIL', categoria: 'REGLA_NEGOCIO' });
      expect(estadoFotos(importacion.id)).toBeNull();
    });
  });

  describe('aprobar', () => {
    it('la foto propuesta pasa al producto nuevo (fotosAsignadas) después de confirmar; sin foto no se llama a productos', async () => {
      await importar();
      await conFoto('43873', FOTO_A);

      const { resultados, fotosAsignadas } = await aprobar.ejecutar({
        idVendedor: ID_VENDEDOR,
        ids: [porCodigo('43873').id, porCodigo(null).id],
      });

      expect(resultados.map((r) => ('estado' in r ? r.estado : r.error))).toEqual(['APROBADO', 'APROBADO']);
      expect(fotosAsignadas).toBe(1);
      const idProducto = 'idProducto' in resultados[0] ? resultados[0].idProducto : '';
      expect(fotosProductos.llamadas).toEqual([
        { idVendedor: ID_VENDEDOR, idProducto, contenido: `bytes-${FOTO_A}` },
      ]);
      // La propuesta se conserva en el borrador aprobado.
      expect(porCodigo('43873').foto?.nombreArchivo).toBe(FOTO_A);
    });

    it('un producto que ya tiene imágenes no recibe otra; un fallo de productos no deshace la aprobación', async () => {
      const existente = existentes.agregar({ codigo: '43873', precio: undefined });
      fotosProductos.imagenes.set(existente.id, 1);
      await importar();
      await conFoto('43873', FOTO_A);
      await conFoto(null, FOTO_B);
      fotosProductos.fallos.add('00000000-0000-4000-8000-000000000901');

      const { resultados, fotosAsignadas } = await aprobar.ejecutar({
        idVendedor: ID_VENDEDOR,
        ids: [porCodigo('43873').id, porCodigo(null).id],
      });

      expect(resultados).toMatchObject([
        { estado: 'APROBADO', accion: 'ACTUALIZADO', idProducto: existente.id },
        { estado: 'APROBADO', accion: 'CREADO', idProducto: '00000000-0000-4000-8000-000000000901' },
      ]);
      expect(fotosAsignadas).toBe(0);
      expect(fotosProductos.imagenes.get(existente.id)).toBe(1);
      expect(registro.mensajes).toEqual([
        'No se pudo asignar la foto propuesta a un producto (Error).',
      ]);
      expect(porCodigo(null).estado).toBe('APROBADO');
    });

    it('si el archivo de la foto ya no existe, se aprueba igual y no cuenta', async () => {
      await importar();
      await borradores.guardarFoto(porCodigo('43873').id, { nombreArchivo: FOTO_A, heredada: false });

      const { resultados, fotosAsignadas } = await aprobar.ejecutar({
        idVendedor: ID_VENDEDOR,
        ids: [porCodigo('43873').id],
      });
      expect(resultados[0]).toMatchObject({ estado: 'APROBADO' });
      expect(fotosAsignadas).toBe(0);
      expect(fotosProductos.llamadas).toEqual([]);
    });
  });

  describe('POST …/{id}/fotos/asignar', () => {
    it('asigna la foto a los productos de los aprobados que no tienen imágenes; repetirlo no agrega nada', async () => {
      const { importacion } = await importar();
      await aprobar.ejecutar({
        idVendedor: ID_VENDEDOR,
        ids: [porCodigo('43873').id, porCodigo(null).id],
      });
      // Las fotos llegaron después de aprobar (recorte lento o importación anterior a D-64).
      await conFoto('43873', FOTO_A);
      await conFoto(null, FOTO_B, true);
      // Un pendiente con foto no cuenta.
      await conFoto('5054', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg');

      expect(await asignar.ejecutar(importacion.id, ID_VENDEDOR)).toEqual({ asignadas: 2, omitidas: 0 });
      expect(await asignar.ejecutar(importacion.id, ID_VENDEDOR)).toEqual({ asignadas: 0, omitidas: 2 });
      expect(fotosProductos.llamadas.map((c) => c.contenido).toSorted()).toEqual(
        [`bytes-${FOTO_A}`, `bytes-${FOTO_A}`, `bytes-${FOTO_B}`, `bytes-${FOTO_B}`].toSorted(),
      );
    });

    it('D-60: la importación de otro Vendedor → 404', async () => {
      const { importacion } = await importar(OTRO_VENDEDOR);
      await expect(asignar.ejecutar(importacion.id, ID_VENDEDOR)).rejects.toMatchObject({
        codigo: 'NO_ENCONTRADO',
      });
    });
  });

  describe('PATCH quitarFoto', () => {
    it('quita la foto del borrador pendiente y borra su archivo después de confirmar', async () => {
      await importar();
      await conFoto('43873', FOTO_A);

      const publico = await editar.ejecutar({
        idVendedor: ID_VENDEDOR,
        idBorrador: porCodigo('43873').id,
        cambios: { quitarFoto: true },
      });

      expect(publico.foto).toBeNull();
      expect(porCodigo('43873').foto).toBeNull();
      expect(almacen.archivos.has(FOTO_A)).toBe(false);
      expect(borradoEnTransaccion).toEqual([false]);
    });

    it('un borrador aprobado no se edita (422) y su foto se conserva', async () => {
      await importar();
      await conFoto('43873', FOTO_A);
      await aprobar.ejecutar({ idVendedor: ID_VENDEDOR, ids: [porCodigo('43873').id] });

      await expect(
        editar.ejecutar({
          idVendedor: ID_VENDEDOR,
          idBorrador: porCodigo('43873').id,
          cambios: { quitarFoto: true },
        }),
      ).rejects.toMatchObject({ codigo: 'BORRADOR_NO_EDITABLE' });
      expect(almacen.archivos.has(FOTO_A)).toBe(true);
    });
  });

  describe('eliminar la importación', () => {
    it('manual: borra los archivos de sus fotos después de confirmar; los de otra importación quedan', async () => {
      const { importacion } = await importar();
      await conFoto('43873', FOTO_A);
      await conFoto(null, FOTO_B, true);
      await importar(ID_VENDEDOR, OTRO_PDF);
      const deLaOtra = borradores.borradores.find(
        (b) => b.idImportacion !== importacion.id && b.codigo === '43873',
      )!;
      almacen.archivos.set('dddddddd-dddd-4ddd-8ddd-dddddddddddd.jpg', new Uint8Array([1]));
      await borradores.guardarFoto(deLaOtra.id, {
        nombreArchivo: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd.jpg',
        heredada: false,
      });

      await eliminar.ejecutar({ idVendedor: ID_VENDEDOR, idImportacion: importacion.id });

      expect([...almacen.archivos.keys()]).toEqual(['dddddddd-dddd-4ddd-8ddd-dddddddddddd.jpg']);
      expect(borradoEnTransaccion).toEqual([false, false]);
    });

    it('retención (D-57): al eliminar una archivada vencida también borra sus fotos', async () => {
      const { importacion } = await importar();
      await conFoto('43873', FOTO_A);
      await importaciones.archivarVigentesDeMarca(ID_VENDEDOR, ID_MARCA_ACTIVA, reloj.ahora());
      reloj.actual = new Date('2026-11-21T10:00:00.000Z');

      expect(await retencion.ejecutar()).toEqual({ eliminadas: 1, fallidas: 0 });
      expect(importaciones.importaciones.some((i) => i.id === importacion.id)).toBe(false);
      expect(almacen.archivos.size).toBe(0);
    });
  });

  describe('GET /importaciones/fotos/{archivo} (público)', () => {
    it('devuelve el JPEG de un nombre `<uuid>.jpg` existente; otro nombre o un archivo que no existe → 404', async () => {
      almacen.archivos.set(FOTO_A, new Uint8Array([0xff, 0xd8]));
      expect([...(await obtenerFoto.ejecutar(FOTO_A))]).toEqual([0xff, 0xd8]);
      for (const nombre of [FOTO_B, '../secreto.jpg', FOTO_A.replace('.jpg', '.png'), 'x']) {
        await expect(obtenerFoto.ejecutar(nombre)).rejects.toMatchObject({
          codigo: 'NO_ENCONTRADO',
          categoria: 'NO_ENCONTRADO',
        });
      }
    });
  });
});
