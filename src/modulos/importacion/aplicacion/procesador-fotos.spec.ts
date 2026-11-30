import { Borrador } from '../dominio/borrador.js';
import { Importacion } from '../dominio/importacion.js';
import type { BloqueTexto, PaginaTexto } from '../dominio/texto-pagina.js';
import {
  AlmacenFotosEnMemoria,
  BorradorRepositorioEnMemoria,
  ExtractorFotosFalso,
  generadorIdSecuencial,
  ID_MARCA_ACTIVA,
  ID_VENDEDOR,
  ImportacionRepositorioEnMemoria,
  INICIO,
  RegistroTecnicoFalso,
  UnidadDeTrabajoFalsa,
} from './casos-uso/dobles.prueba-spec.js';
import { ProcesadorFotosImportacion } from './procesador-fotos.js';

const ID_IMPORTACION = '00000000-0000-4000-8000-0000000000e1';
const OTRA_IMPORTACION = '00000000-0000-4000-8000-0000000000e2';
const CREMA = '00000000-0000-4000-8000-0000000000c1';
const PERFUME = '00000000-0000-4000-8000-0000000000c2';
const ROSA = '00000000-0000-4000-8000-0000000000c3';
const CORAL = '00000000-0000-4000-8000-0000000000c4';
const FOTO_VIEJA = 'ffffffff-ffff-4fff-8fff-ffffffffffff.jpg';

function l(texto: string, x0: number, base: number, altura = 8): BloqueTexto {
  return { texto, x0, x1: x0 + texto.length * 4, y0: base - altura, y1: base, altura };
}

/** Dos fichas en una fila y una ficha de esmaltes con dos tonos sin precio debajo. */
const PAGINAS: PaginaTexto[] = [
  {
    numero: 1,
    ancho: 510,
    alto: 708,
    bloques: [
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
    ],
  },
];

function nuevoBorrador(
  id: string,
  posicion: number,
  codigo: string,
  precio: string | null,
  idImportacion = ID_IMPORTACION,
): Borrador {
  return Borrador.desdeExtraccion({
    id,
    idImportacion,
    marcaId: ID_MARCA_ACTIVA,
    ahora: INICIO,
    extraido: {
      pagina: 1,
      posicion,
      codigo,
      nombre: `Producto ${codigo}`,
      descripcion: null,
      precio,
      precioNormal: null,
      advertencias: [],
    },
  });
}

function importacion(id = ID_IMPORTACION): Importacion {
  return Importacion.crear({
    id,
    idVendedor: ID_VENDEDOR,
    nombreArchivo: 'catalogo.pdf',
    huella: id.replace(/-/g, '').padEnd(64, '0').slice(0, 64),
    marcaId: ID_MARCA_ACTIVA,
    paginas: 1,
    creadaEn: INICIO,
    estadoFotos: 'PROCESANDO',
  });
}

const texto = (bytes: Uint8Array | null | undefined) =>
  bytes === null || bytes === undefined ? null : new TextDecoder().decode(bytes);

describe('D-64: recorte de las fotos propuestas en segundo plano (ProcesadorFotosImportacion)', () => {
  let importaciones: ImportacionRepositorioEnMemoria;
  let borradores: BorradorRepositorioEnMemoria;
  let extractor: ExtractorFotosFalso;
  let almacen: AlmacenFotosEnMemoria;
  let registro: RegistroTecnicoFalso;
  let procesador: ProcesadorFotosImportacion;

  beforeEach(async () => {
    importaciones = new ImportacionRepositorioEnMemoria();
    borradores = new BorradorRepositorioEnMemoria();
    extractor = new ExtractorFotosFalso();
    almacen = new AlmacenFotosEnMemoria();
    registro = new RegistroTecnicoFalso();
    procesador = new ProcesadorFotosImportacion(
      importaciones,
      borradores,
      extractor,
      almacen,
      generadorIdSecuencial(),
      new UnidadDeTrabajoFalsa(),
      registro,
    );
    await importaciones.insertar(importacion());
    await borradores.insertarVarios([
      nuevoBorrador(CREMA, 0, '43873', '35.00'),
      nuevoBorrador(PERFUME, 1, '11111', '20.00'),
      nuevoBorrador(ROSA, 2, '6232', null),
      nuevoBorrador(CORAL, 3, '6233', null),
    ]);
  });

  const procesar = async (idImportacion = ID_IMPORTACION) => {
    procesador.programar({ idImportacion, contenido: new Uint8Array([1]), paginas: PAGINAS });
    await procesador.esperarInactivo();
  };
  const estado = (id = ID_IMPORTACION) => importaciones.importaciones.find((i) => i.id === id);
  const foto = (id: string) => borradores.borradores.find((b) => b.id === id)?.foto ?? null;

  it('PROCESANDO → LISTA con fotosPropuestas; cada borrador tiene su propio archivo y el tono hereda una copia de la foto de su ficha', async () => {
    await procesar();

    expect(estado()).toMatchObject({ estadoFotos: 'LISTA', fotosPropuestas: 4 });
    // Solo se recortan las fichas (el tono coral reutiliza la del rosa).
    expect(extractor.llamadas[0].map((p) => [p.idBorrador, p.heredaDe])).toEqual([
      [CREMA, null],
      [PERFUME, null],
      [ROSA, null],
      [CORAL, ROSA],
    ]);
    expect(foto(CREMA)).toMatchObject({ heredada: false });
    expect(foto(ROSA)).toMatchObject({ heredada: false });
    expect(foto(CORAL)).toMatchObject({ heredada: true });
    const nombres = [CREMA, PERFUME, ROSA, CORAL].map((id) => foto(id)!.nombreArchivo);
    expect(new Set(nombres).size).toBe(4);
    expect(almacen.archivos.size).toBe(4);
    expect(texto(almacen.archivos.get(foto(CORAL)!.nombreArchivo))).toBe(`foto-${ROSA}`);
    expect(texto(almacen.archivos.get(foto(CREMA)!.nombreArchivo))).toBe(`foto-${CREMA}`);
    expect(registro.mensajes).toEqual([]);
  });

  it('volver a recortar reemplaza la propuesta: borra los archivos anteriores después de guardar los nuevos', async () => {
    almacen.archivos.set(FOTO_VIEJA, new Uint8Array([9]));
    await borradores.guardarFoto(CREMA, { nombreArchivo: FOTO_VIEJA, heredada: false });

    await procesar();

    expect(almacen.archivos.has(FOTO_VIEJA)).toBe(false);
    expect(foto(CREMA)?.nombreArchivo).not.toBe(FOTO_VIEJA);
    expect(almacen.archivos.size).toBe(4);
  });

  it('los descartados no reciben foto (y pierden la anterior), pero su ficha se recorta igual para los tonos', async () => {
    almacen.archivos.set(FOTO_VIEJA, new Uint8Array([9]));
    await borradores.guardarFoto(ROSA, { nombreArchivo: FOTO_VIEJA, heredada: false });
    const rosa = borradores.borradores.find((b) => b.id === ROSA)!;
    await borradores.guardar(rosa.descartar(INICIO));

    await procesar();

    expect(foto(ROSA)).toBeNull();
    expect(almacen.archivos.has(FOTO_VIEJA)).toBe(false);
    expect(foto(CORAL)).toMatchObject({ heredada: true });
    expect(texto(almacen.archivos.get(foto(CORAL)!.nombreArchivo))).toBe(`foto-${ROSA}`);
    expect(estado()).toMatchObject({ estadoFotos: 'LISTA', fotosPropuestas: 3 });
  });

  it('sin foto encontrada (o sin ancla) el borrador queda sin foto y no cuenta', async () => {
    extractor.sinFoto.add(ROSA);
    await borradores.insertarVarios([nuevoBorrador('00000000-0000-4000-8000-0000000000c5', 4, '99999', null)]);

    await procesar();

    expect(foto(ROSA)).toBeNull();
    expect(foto(CORAL)).toBeNull();
    expect(foto('00000000-0000-4000-8000-0000000000c5')).toBeNull();
    expect(estado()).toMatchObject({ estadoFotos: 'LISTA', fotosPropuestas: 2 });
  });

  it('un error del recorte deja FALLIDA, sin archivos nuevos, con una advertencia sin datos; nunca lanza', async () => {
    extractor.error = new TypeError('detalle interno con C:\\ruta\\catalogo.pdf');

    await procesar();

    expect(estado()).toMatchObject({ estadoFotos: 'FALLIDA', fotosPropuestas: null });
    expect(almacen.archivos.size).toBe(0);
    expect(registro.mensajes).toEqual([
      'No se pudieron recortar las fotos de una importación (TypeError).',
    ]);
  });

  it('un fallo del disco a mitad borra los archivos ya escritos y deja FALLIDA; la propuesta anterior sigue intacta', async () => {
    almacen.archivos.set(FOTO_VIEJA, new Uint8Array([9]));
    await borradores.guardarFoto(CREMA, { nombreArchivo: FOTO_VIEJA, heredada: false });
    almacen.fallarDespuesDe = 2;

    await procesar();

    expect(estado()?.estadoFotos).toBe('FALLIDA');
    expect([...almacen.archivos.keys()]).toEqual([FOTO_VIEJA]);
    expect(foto(CREMA)?.nombreArchivo).toBe(FOTO_VIEJA);
  });

  it('si la importación se elimina a mitad del recorte, se descarta en silencio y no deja archivos', async () => {
    let soltar: (() => void) | undefined;
    extractor.espera = new Promise((resolver) => {
      soltar = resolver;
    });
    procesador.programar({ idImportacion: ID_IMPORTACION, contenido: new Uint8Array([1]), paginas: PAGINAS });
    await vi.waitFor(() => {
      expect(extractor.llamadas).toHaveLength(1);
    });
    await borradores.eliminarDeImportacion(ID_IMPORTACION);
    await importaciones.eliminar(ID_IMPORTACION);
    soltar?.();
    await procesador.esperarInactivo();

    expect(almacen.archivos.size).toBe(0);
    expect(registro.mensajes).toEqual([]);
  });

  it('una importación que ya no existe no se procesa', async () => {
    await procesar(OTRA_IMPORTACION);
    expect(extractor.llamadas).toHaveLength(0);
  });

  it('la cola procesa un trabajo a la vez; al arrancar, las PROCESANDO que no están en la cola pasan a FALLIDA', async () => {
    await importaciones.insertar(importacion(OTRA_IMPORTACION));
    await importaciones.insertar(importacion('00000000-0000-4000-8000-0000000000e3'));
    let soltar: (() => void) | undefined;
    extractor.espera = new Promise((resolver) => {
      soltar = resolver;
    });
    await borradores.insertarVarios([nuevoBorrador('00000000-0000-4000-8000-0000000000d1', 0, '43873', '35.00', OTRA_IMPORTACION)]);

    procesador.programar({ idImportacion: ID_IMPORTACION, contenido: new Uint8Array([1]), paginas: PAGINAS });
    procesador.programar({ idImportacion: OTRA_IMPORTACION, contenido: new Uint8Array([1]), paginas: PAGINAS });
    await vi.waitFor(() => {
      expect(extractor.llamadas).toHaveLength(1);
    });
    expect(procesador.importacionesEnCola.toSorted()).toEqual([ID_IMPORTACION, OTRA_IMPORTACION]);

    // Recuperación al arrancar: solo la que no está en la cola de este proceso.
    expect(await procesador.recuperarInterrumpidas()).toBe(1);
    expect(estado('00000000-0000-4000-8000-0000000000e3')?.estadoFotos).toBe('FALLIDA');
    expect(estado(OTRA_IMPORTACION)?.estadoFotos).toBe('PROCESANDO');

    soltar?.();
    await procesador.esperarInactivo();
    expect(extractor.llamadas).toHaveLength(2);
    expect(estado()).toMatchObject({ estadoFotos: 'LISTA', fotosPropuestas: 4 });
    expect(estado(OTRA_IMPORTACION)).toMatchObject({ estadoFotos: 'LISTA', fotosPropuestas: 1 });
    expect(procesador.importacionesEnCola).toEqual([]);
  });

  it('al cerrar (detener) no empieza los trabajos que esperaban ni acepta nuevos', async () => {
    let soltar: (() => void) | undefined;
    extractor.espera = new Promise((resolver) => {
      soltar = resolver;
    });
    await importaciones.insertar(importacion(OTRA_IMPORTACION));
    procesador.programar({ idImportacion: ID_IMPORTACION, contenido: new Uint8Array([1]), paginas: PAGINAS });
    procesador.programar({ idImportacion: OTRA_IMPORTACION, contenido: new Uint8Array([1]), paginas: PAGINAS });
    await vi.waitFor(() => {
      expect(extractor.llamadas).toHaveLength(1);
    });

    procesador.detener();
    procesador.programar({ idImportacion: ID_IMPORTACION, contenido: new Uint8Array([1]), paginas: PAGINAS });
    soltar?.();
    await procesador.esperarInactivo();

    expect(extractor.llamadas).toHaveLength(1);
    expect(estado()?.estadoFotos).toBe('LISTA');
    // La que esperaba queda PROCESANDO: el próximo arranque la marca FALLIDA.
    expect(estado(OTRA_IMPORTACION)?.estadoFotos).toBe('PROCESANDO');
  });
});
