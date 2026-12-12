/**
 * Dobles en memoria para las pruebas unitarias de los casos de uso de
 * catálogos. El nombre termina en `spec.ts` para que no se compile en
 * `dist/`, pero no en `.spec.ts`, para que Vitest no lo tome como pruebas.
 */
import { Readable } from 'node:stream';
import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type {
  RegistrarActividad,
  ServicioAuditoria,
} from '../../../auditoria/index.js';
import type { MarcaPublica } from '../../../marcas/index.js';
import type { Catalogo } from '../../dominio/catalogo.js';
import type { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import type { PaginaTexto } from '../../dominio/lectura/texto-pagina.js';
import type {
  AlmacenCatalogos,
  ArchivoCatalogo,
} from '../puertos/almacen-catalogos.puerto.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type {
  CodigoCatalogoRepositorio,
  ConteoCodigos,
} from '../puertos/codigo-catalogo.repositorio.js';
import type { LectorPdf } from '../puertos/lector-pdf.puerto.js';
import type { PlanificadorLecturas } from '../puertos/planificador-lecturas.puerto.js';
import type { DirectorioMarcasCatalogos } from '../puertos/directorio-marcas.puerto.js';

export const INICIO = new Date('2026-12-01T15:00:00.000Z');
export const ID_VENDEDOR = '00000000-0000-4000-8000-0000000000aa';
export const ID_OTRO_VENDEDOR = '00000000-0000-4000-8000-0000000000ab';
export const ID_YANBAL = '00000000-0000-4000-8000-0000000000b1';
export const ID_AVON = '00000000-0000-4000-8000-0000000000b2';
export const ID_INACTIVA = '00000000-0000-4000-8000-0000000000b3';
export const ID_MARCA_INEXISTENTE = '00000000-0000-4000-8000-0000000000b9';

export const VENDEDOR = { id: ID_VENDEDOR, rol: 'VENDEDOR' } as const;
export const OTRO_VENDEDOR = { id: ID_OTRO_VENDEDOR, rol: 'VENDEDOR' } as const;
export const CLIENTE = { id: 'c1', rol: 'CLIENTE' } as const;

export const pdf = (texto = 'x') =>
  new TextEncoder().encode(`%PDF-1.4\n% ${texto}\n%%EOF\n`);

/** Reloj que avanza un minuto en cada consulta (fechas distintas y ordenables). */
export class RelojFalso implements Reloj {
  private minutos = 0;
  ahora(): Date {
    return new Date(INICIO.getTime() + this.minutos++ * 60_000);
  }
}

export function generadorIdSecuencial(): GeneradorId {
  let siguiente = 1;
  return {
    generar: () =>
      `00000000-0000-4000-8000-${String(siguiente++).padStart(12, '0')}`,
  };
}

function marca(id: string, nombre: string, orden: number, activa = true): MarcaPublica {
  return {
    id,
    nombre,
    color: '#2563EB',
    colorAcento: null,
    textoSobreColor: '#FFFFFF',
    textoSobreAcento: null,
    activa,
    orden,
    creadaEn: INICIO,
  };
}

export class DirectorioMarcasEnMemoria implements DirectorioMarcasCatalogos {
  marcas: MarcaPublica[] = [
    marca(ID_YANBAL, 'Yanbal', 0),
    marca(ID_AVON, 'Avon', 0),
    marca(ID_INACTIVA, 'Cyzone', 0, false),
  ];

  buscarPorId(id: string): Promise<MarcaPublica | null> {
    return Promise.resolve(this.marcas.find((m) => m.id === id) ?? null);
  }

  buscarPorIds(ids: readonly string[]): Promise<MarcaPublica[]> {
    return Promise.resolve(this.marcas.filter((m) => ids.includes(m.id)));
  }
}

/** Repositorio en memoria con la regla de un solo VIGENTE por Vendedor y marca. */
export class CatalogoRepositorioEnMemoria implements CatalogoRepositorio {
  catalogos: Catalogo[] = [];
  bloqueos: string[] = [];

  buscarPorId(id: string): Promise<Catalogo | null> {
    return Promise.resolve(this.catalogos.find((c) => c.id === id) ?? null);
  }

  bloquearPublicacion(idVendedor: string, marcaId: string): Promise<void> {
    this.bloqueos.push(`${idVendedor}:${marcaId}`);
    return Promise.resolve();
  }

  buscarVigente(idVendedor: string, marcaId: string): Promise<Catalogo | null> {
    return Promise.resolve(
      this.catalogos.find(
        (c) => c.idVendedor === idVendedor && c.marcaId === marcaId && c.vigente,
      ) ?? null,
    );
  }

  listarPorVendedor(idVendedor: string): Promise<Catalogo[]> {
    return Promise.resolve(
      this.catalogos.filter((c) => c.idVendedor === idVendedor),
    );
  }

  listarVigentes(): Promise<Catalogo[]> {
    return Promise.resolve(this.catalogos.filter((c) => c.vigente));
  }

  insertar(catalogo: Catalogo): Promise<void> {
    const repetido = this.catalogos.some(
      (c) =>
        c.vigente &&
        catalogo.vigente &&
        c.idVendedor === catalogo.idVendedor &&
        c.marcaId === catalogo.marcaId,
    );
    if (repetido) {
      return Promise.reject(new Error('uq_catalogos_vigente_marca'));
    }
    this.catalogos.push(catalogo);
    return Promise.resolve();
  }

  actualizarEstado(catalogo: Catalogo): Promise<void> {
    this.catalogos = this.catalogos.map((c) =>
      c.id === catalogo.id ? catalogo : c,
    );
    return Promise.resolve();
  }

  actualizarLectura(catalogo: Catalogo): Promise<void> {
    this.catalogos = this.catalogos.map((c) =>
      c.id === catalogo.id ? c.conLectura(catalogo.estadoLectura) : c,
    );
    return Promise.resolve();
  }

  actualizarPaginas(catalogo: Catalogo): Promise<void> {
    this.catalogos = this.catalogos.map((c) =>
      c.id === catalogo.id ? c.conPaginas(catalogo.estadoPaginas, catalogo.totalPaginas) : c,
    );
    return Promise.resolve();
  }

  listarConPaginasPendientes(): Promise<Catalogo[]> {
    return Promise.resolve(
      this.catalogos.filter(
        (c) => c.vigente && (c.estadoPaginas === 'PENDIENTE' || c.estadoPaginas === 'PROCESANDO'),
      ),
    );
  }

  listarConLecturaPendiente(): Promise<Catalogo[]> {
    return Promise.resolve(
      this.catalogos.filter(
        (c) => c.estadoLectura === 'PENDIENTE' || c.estadoLectura === 'PROCESANDO',
      ),
    );
  }

  eliminar(id: string): Promise<boolean> {
    const antes = this.catalogos.length;
    this.catalogos = this.catalogos.filter((c) => c.id !== id);
    return Promise.resolve(this.catalogos.length < antes);
  }
}

/** Almacén en memoria; con `falloAlGuardar`, `guardar` falla. */
export class AlmacenEnMemoria implements AlmacenCatalogos {
  readonly archivos = new Map<string, Uint8Array>();
  falloAlGuardar: Error | undefined;

  guardar(nombreArchivo: string, contenido: Uint8Array): Promise<void> {
    if (this.falloAlGuardar) {
      return Promise.reject(this.falloAlGuardar);
    }
    if (this.archivos.has(nombreArchivo)) {
      return Promise.reject(new Error('EEXIST'));
    }
    this.archivos.set(nombreArchivo, contenido);
    return Promise.resolve();
  }

  eliminar(nombreArchivo: string): Promise<void> {
    this.archivos.delete(nombreArchivo);
    return Promise.resolve();
  }

  /** D-119: páginas por carpeta (`<uuid>/<n>.webp`). */
  readonly paginas = new Map<string, Uint8Array>();

  guardarPagina(carpeta: string, nombreArchivo: string, contenido: Uint8Array): Promise<void> {
    this.paginas.set(`${carpeta}/${nombreArchivo}`, contenido);
    return Promise.resolve();
  }

  abrirPagina(carpeta: string, nombreArchivo: string): Promise<ArchivoCatalogo | null> {
    const contenido = this.paginas.get(`${carpeta}/${nombreArchivo}`);
    return Promise.resolve(
      contenido === undefined ? null : { contenido: Readable.from([contenido]), tamanioBytes: contenido.length },
    );
  }

  eliminarPaginas(carpeta: string): Promise<void> {
    for (const clave of this.paginas.keys()) {
      if (clave.startsWith(`${carpeta}/`)) {
        this.paginas.delete(clave);
      }
    }
    return Promise.resolve();
  }

  abrir(nombreArchivo: string): Promise<ArchivoCatalogo | null> {
    const contenido = this.archivos.get(nombreArchivo);
    return Promise.resolve(
      contenido === undefined
        ? null
        : { contenido: Readable.from([contenido]), tamanioBytes: contenido.length },
    );
  }
}

export class UnidadDeTrabajoFalsa implements UnidadDeTrabajo {
  activa = false;

  async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    this.activa = true;
    try {
      return await trabajo();
    } finally {
      this.activa = false;
    }
  }
}

export interface ActividadRegistrada {
  actividad: RegistrarActividad;
  enTransaccion: boolean;
}

export class AuditoriaFalsa implements ServicioAuditoria {
  readonly registradas: ActividadRegistrada[] = [];

  constructor(private readonly unidad: UnidadDeTrabajoFalsa) {}

  registrar(actividad: RegistrarActividad): Promise<void> {
    this.registradas.push({
      actividad: structuredClone(actividad),
      enTransaccion: this.unidad.activa,
    });
    return Promise.resolve();
  }

  registrarSinInterrumpir(): Promise<void> {
    return Promise.resolve();
  }
}

/** Índice de códigos en memoria, con la regla de un código por catálogo. */
export class CodigoRepositorioEnMemoria implements CodigoCatalogoRepositorio {
  codigos: CodigoCatalogo[] = [];

  reemplazar(idCatalogo: string, codigos: readonly CodigoCatalogo[]): Promise<void> {
    const claves = new Set(codigos.map((c) => c.codigo));
    if (claves.size !== codigos.length) {
      return Promise.reject(new Error('uq_catalogo_codigos_codigo'));
    }
    this.codigos = [...this.codigos.filter((c) => c.idCatalogo !== idCatalogo), ...codigos];
    return Promise.resolve();
  }

  listar(idCatalogo: string): Promise<CodigoCatalogo[]> {
    return Promise.resolve(this.codigos.filter((c) => c.idCatalogo === idCatalogo));
  }

  buscarPorCodigo(idCatalogo: string, codigo: string): Promise<CodigoCatalogo | null> {
    return Promise.resolve(
      this.codigos.find((c) => c.idCatalogo === idCatalogo && c.codigo === codigo) ?? null,
    );
  }

  buscarPorId(idCatalogo: string, id: string): Promise<CodigoCatalogo | null> {
    return Promise.resolve(
      this.codigos.find((c) => c.idCatalogo === idCatalogo && c.id === id) ?? null,
    );
  }

  actualizar(codigo: CodigoCatalogo): Promise<void> {
    this.codigos = this.codigos.map((c) => (c.id === codigo.id ? codigo : c));
    return Promise.resolve();
  }

  contar(idsCatalogo: readonly string[]): Promise<Map<string, ConteoCodigos>> {
    const conteos = new Map<string, ConteoCodigos>();
    for (const c of this.codigos.filter((x) => idsCatalogo.includes(x.idCatalogo))) {
      const actual = conteos.get(c.idCatalogo) ?? { codigos: 0, sinPrecio: 0 };
      conteos.set(c.idCatalogo, {
        codigos: actual.codigos + 1,
        sinPrecio: actual.sinPrecio + (c.precio === null ? 1 : 0),
      });
    }
    return Promise.resolve(conteos);
  }
}

/** Planificador que solo anota lo programado. */
export class PlanificadorFalso implements PlanificadorLecturas {
  readonly programados: string[] = [];

  programar(idCatalogo: string): void {
    this.programados.push(idCatalogo);
  }
}

/** Lector que devuelve las páginas indicadas (o falla con `error`). */
export class LectorPdfFalso implements LectorPdf {
  paginas: PaginaTexto[] = [];
  error: Error | undefined;

  leer(): Promise<PaginaTexto[]> {
    return this.error ? Promise.reject(this.error) : Promise.resolve(this.paginas);
  }
}

/** Página con un producto por bloque de líneas al estilo Yanbal (nombre, precios y CÓD.). */
export function paginaYanbal(
  numero: number,
  productos: readonly { nombre: string; precio?: string; normal?: string; codigo: string }[],
): PaginaTexto {
  const bloques: PaginaTexto['bloques'][number][] = [];
  productos.forEach((p, i) => {
    const x = 20 + (i % 2) * 260;
    let y = 40 + Math.floor(i / 2) * 200;
    const linea = (texto: string, altura = 10) => {
      bloques.push({ texto, x0: x, y0: y, x1: x + 200, y1: y + altura, altura });
      y += altura + 6;
    };
    linea(p.nombre, 12);
    if (p.precio !== undefined) {
      linea(`OFERTA US$ ${p.precio}`);
    }
    if (p.normal !== undefined) {
      linea(`P. Normal US$ ${p.normal}`);
    }
    linea(`CÓD. ${p.codigo}`);
  });
  return { numero, ancho: 540, alto: 720, bloques };
}
