import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';
import {
  ArchivoDemasiadoGrandeError,
  TipoNoAdmitidoError,
} from './errores-catalogo.js';

/**
 * Catálogo en PDF de una campaña de una marca (RF-CAT-01, D-65; contrato de
 * catálogos). TypeScript puro: sin NestJS, TypeORM ni acceso a disco.
 *
 * Al publicarlo solo se comprueban su tamaño y su firma real. Después, en
 * segundo plano, se lee su texto para armar el índice de códigos del pedido por
 * encargo (D-91): `estadoLectura` dice cómo va. El archivo vive en el
 * almacenamiento de archivos (`catalogos/<uuid>.pdf`) y la ficha en la tabla
 * `catalogos`; el PDF nunca se guarda dentro de la base.
 */

/** Tamaño máximo del PDF (60 MB, contrato de catálogos). */
export const TAMANIO_MAXIMO_CATALOGO_BYTES = 60 * 1024 * 1024;

/** Subcarpeta de `RUTA_ALMACENAMIENTO` donde viven los PDF (D-65). */
export const CARPETA_CATALOGOS = 'catalogos';

/** Único nombre de archivo admitido: `<uuid>.pdf` en minúsculas (sin rutas). */
export const FORMATO_NOMBRE_ARCHIVO_CATALOGO =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;

export const ESTADOS_CATALOGO = ['VIGENTE', 'ARCHIVADO'] as const;
export type EstadoCatalogo = (typeof ESTADOS_CATALOGO)[number];

/**
 * Lectura del PDF para el índice de códigos (D-91): `PENDIENTE` al publicar,
 * `PROCESANDO` mientras se lee, `LISTA` con el índice guardado y `FALLIDA` si
 * no se pudo leer o no tenía códigos.
 */
export const ESTADOS_LECTURA = ['PENDIENTE', 'PROCESANDO', 'LISTA', 'FALLIDA'] as const;
export type EstadoLectura = (typeof ESTADOS_LECTURA)[number];

/** D-119: las páginas del PDF como imágenes para la revista; mismos estados que la lectura. */
export type EstadoPaginas = EstadoLectura;

/** D-119: tamaños de cada página. La grande es para el visor; la miniatura, para la lista de páginas. */
export const TAMANIOS_PAGINA = ['grande', 'miniatura'] as const;
export type TamanioPagina = (typeof TAMANIOS_PAGINA)[number];
export const ANCHO_PAGINA: Readonly<Record<TamanioPagina, number>> = { grande: 1400, miniatura: 320 };
export const CALIDAD_PAGINA: Readonly<Record<TamanioPagina, number>> = { grande: 80, miniatura: 70 };

/** Nombre del archivo de una página dentro de la carpeta del catálogo: `12.webp` o `12-m.webp`. */
export function nombreArchivoPagina(numero: number, tamanio: TamanioPagina): string {
  return `${numero}${tamanio === 'miniatura' ? '-m' : ''}.webp`;
}

export function esTamanioPagina(valor: unknown): valor is TamanioPagina {
  return typeof valor === 'string' && (TAMANIOS_PAGINA as readonly string[]).includes(valor);
}

export const LONGITUD_MINIMA_NOMBRE_CATALOGO = 2;
export const LONGITUD_MAXIMA_NOMBRE_CATALOGO = 80;
export const MENSAJE_NOMBRE_CATALOGO_INVALIDO =
  'Ingrese el nombre del catálogo (2 a 80 caracteres), por ejemplo «Campaña 12 · 2026».';
export const MENSAJE_MARCA_ID_INVALIDO =
  'La marca debe indicarse con su identificador (UUID).';

const FORMATO_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Firma real de un PDF: `%PDF-`. */
const FIRMA_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];

/** Nombre de 2 a 80 caracteres tras recortar y unir espacios repetidos. */
export function validarNombreCatalogo(entrada: unknown): string {
  if (typeof entrada !== 'string') {
    throw errorDeCampo('nombre', MENSAJE_NOMBRE_CATALOGO_INVALIDO);
  }
  const recortado = entrada.trim().replace(/\s+/g, ' ');
  // Se cuentan puntos de código, no unidades UTF-16.
  const longitud = [...recortado].length;
  if (
    longitud < LONGITUD_MINIMA_NOMBRE_CATALOGO ||
    longitud > LONGITUD_MAXIMA_NOMBRE_CATALOGO
  ) {
    throw errorDeCampo('nombre', MENSAJE_NOMBRE_CATALOGO_INVALIDO);
  }
  return recortado;
}

/** Identificador de la marca (UUID), en minúsculas. */
export function validarMarcaIdCatalogo(entrada: unknown): string {
  if (typeof entrada !== 'string' || !FORMATO_UUID.test(entrada)) {
    throw errorDeCampo('marcaId', MENSAJE_MARCA_ID_INVALIDO);
  }
  return entrada.toLowerCase();
}

/** `true` si los primeros bytes son la firma real `%PDF-` (no la extensión ni el `Content-Type`). */
export function tieneFirmaPdf(contenido: Uint8Array): boolean {
  return (
    contenido.length >= FIRMA_PDF.length &&
    FIRMA_PDF.every((byte, indice) => contenido[indice] === byte)
  );
}

/**
 * Valida el archivo subido: no mayor de 60 MB (413) y con la firma real
 * `%PDF-` (415; un archivo vacío no tiene firma). Nunca se confía en el
 * nombre ni en el tipo declarados.
 */
export function validarArchivoCatalogo(contenido: Uint8Array): void {
  if (contenido.length > TAMANIO_MAXIMO_CATALOGO_BYTES) {
    throw new ArchivoDemasiadoGrandeError();
  }
  if (!tieneFirmaPdf(contenido)) {
    throw new TipoNoAdmitidoError();
  }
}

/** `true` si el nombre es exactamente `<uuid>.pdf` (evita path traversal). */
export function esNombreArchivoCatalogo(nombre: string): boolean {
  return FORMATO_NOMBRE_ARCHIVO_CATALOGO.test(nombre);
}

/** Vista pública de un catálogo (sin el Vendedor ni rutas de disco). */
export interface CatalogoPublico {
  id: string;
  nombre: string;
  marcaId: string;
  tamanioBytes: number;
  estado: EstadoCatalogo;
  estadoLectura: EstadoLectura;
  estadoPaginas: EstadoPaginas;
  /** Cantidad de páginas dibujadas; `null` mientras no estén listas. */
  totalPaginas: number | null;
  creadoEn: Date;
  archivadoEn: Date | null;
}

export interface DatosCatalogo {
  id: string;
  /** Vendedor dueño (D-60); nunca se expone en la API. */
  idVendedor: string;
  marcaId: string;
  nombre: string;
  tamanioBytes: number;
  estado: EstadoCatalogo;
  estadoLectura: EstadoLectura;
  estadoPaginas: EstadoPaginas;
  totalPaginas: number | null;
  creadoEn: Date;
  archivadoEn: Date | null;
}

export interface DatosCrearCatalogo {
  id: string;
  idVendedor: string;
  marcaId: unknown;
  nombre: unknown;
  tamanioBytes: number;
  ahora: Date;
}

/**
 * Ficha de un catálogo (D-65). Inmutable: `archivar` devuelve una instancia
 * nueva. Como máximo hay un VIGENTE por Vendedor y marca (índice único
 * parcial en la base); el caso de uso archiva el anterior al publicar.
 */
export class Catalogo {
  private constructor(private readonly datos: DatosCatalogo) {}

  /** Catálogo nuevo, siempre `VIGENTE`. */
  static crear(datos: DatosCrearCatalogo): Catalogo {
    if (!Number.isInteger(datos.tamanioBytes) || datos.tamanioBytes <= 0) {
      throw new TipoNoAdmitidoError();
    }
    if (datos.tamanioBytes > TAMANIO_MAXIMO_CATALOGO_BYTES) {
      throw new ArchivoDemasiadoGrandeError();
    }
    return new Catalogo({
      id: datos.id.toLowerCase(),
      idVendedor: datos.idVendedor,
      marcaId: validarMarcaIdCatalogo(datos.marcaId),
      nombre: validarNombreCatalogo(datos.nombre),
      tamanioBytes: datos.tamanioBytes,
      estado: 'VIGENTE',
      estadoLectura: 'PENDIENTE',
      estadoPaginas: 'PENDIENTE',
      totalPaginas: null,
      creadoEn: datos.ahora,
      archivadoEn: null,
    });
  }

  static reconstituir(datos: DatosCatalogo): Catalogo {
    return new Catalogo({ ...datos });
  }

  get id(): string {
    return this.datos.id;
  }
  get idVendedor(): string {
    return this.datos.idVendedor;
  }
  get marcaId(): string {
    return this.datos.marcaId;
  }
  get nombre(): string {
    return this.datos.nombre;
  }
  get tamanioBytes(): number {
    return this.datos.tamanioBytes;
  }
  get estado(): EstadoCatalogo {
    return this.datos.estado;
  }
  get estadoLectura(): EstadoLectura {
    return this.datos.estadoLectura;
  }
  get estadoPaginas(): EstadoPaginas {
    return this.datos.estadoPaginas;
  }
  get totalPaginas(): number | null {
    return this.datos.totalPaginas;
  }
  get creadoEn(): Date {
    return this.datos.creadoEn;
  }
  get archivadoEn(): Date | null {
    return this.datos.archivadoEn;
  }
  get vigente(): boolean {
    return this.datos.estado === 'VIGENTE';
  }

  /** Nombre del archivo en el almacenamiento: `<uuid>.pdf`. */
  get nombreArchivo(): string {
    return `${this.datos.id}.pdf`;
  }

  /** Ruta relativa a `RUTA_ALMACENAMIENTO` (columna `ruta_archivo`). */
  get rutaArchivo(): string {
    return `${CARPETA_CATALOGOS}/${this.nombreArchivo}`;
  }

  /** D-60: el catálogo es del Vendedor indicado. */
  perteneceA(idVendedor: string): boolean {
    return this.datos.idVendedor === idVendedor;
  }

  /**
   * El catálogo pasa a `ARCHIVADO` con la fecha dada. Uno ya archivado no
   * cambia (conserva su fecha original).
   */
  archivar(ahora: Date): Catalogo {
    if (!this.vigente) {
      return this;
    }
    return new Catalogo({
      ...this.datos,
      estado: 'ARCHIVADO',
      archivadoEn: ahora,
    });
  }

  /** D-91: el catálogo con otro estado de lectura (instancia nueva). */
  conLectura(estadoLectura: EstadoLectura): Catalogo {
    return new Catalogo({ ...this.datos, estadoLectura });
  }

  /** D-119: el catálogo con otro estado de las páginas (y su total cuando quedan listas). */
  conPaginas(estadoPaginas: EstadoPaginas, totalPaginas: number | null = null): Catalogo {
    return new Catalogo({
      ...this.datos,
      estadoPaginas,
      totalPaginas: estadoPaginas === 'LISTA' ? totalPaginas : null,
    });
  }

  /** D-119: la página existe (está dibujada y dentro del total). */
  tienePagina(numero: number): boolean {
    return (
      this.datos.estadoPaginas === 'LISTA' &&
      this.datos.totalPaginas !== null &&
      Number.isInteger(numero) &&
      numero >= 1 &&
      numero <= this.datos.totalPaginas
    );
  }

  /** Carpeta de las páginas del catálogo en el almacenamiento: `<uuid>`. */
  get carpetaPaginas(): string {
    return this.datos.id;
  }

  /**
   * D-65: el Cliente solo ve (y descarga) los catálogos VIGENTE de marcas
   * activas.
   */
  visibleParaCliente(marcaActiva: boolean): boolean {
    return this.vigente && marcaActiva;
  }

  aPublico(): CatalogoPublico {
    return {
      id: this.datos.id,
      nombre: this.datos.nombre,
      marcaId: this.datos.marcaId,
      tamanioBytes: this.datos.tamanioBytes,
      estado: this.datos.estado,
      estadoLectura: this.datos.estadoLectura,
      estadoPaginas: this.datos.estadoPaginas,
      totalPaginas: this.datos.totalPaginas,
      creadoEn: this.datos.creadoEn,
      archivadoEn: this.datos.archivadoEn,
    };
  }
}
