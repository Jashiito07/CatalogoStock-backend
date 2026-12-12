import type { Readable } from 'node:stream';

/** PDF abierto para enviarlo por partes, sin cargarlo entero en memoria. */
export interface ArchivoCatalogo {
  contenido: Readable;
  tamanioBytes: number;
}

/**
 * Puerto del almacenamiento de los PDF de catálogo (D-65): carpeta del
 * servidor fuera de Git (`<RUTA_ALMACENAMIENTO>/catalogos/`) en desarrollo y
 * Cloudflare R2 en la nube (F11.2). Los nombres son siempre `<uuid>.pdf`.
 */
export interface AlmacenCatalogos {
  /** Guarda el archivo; falla si ya existe uno con ese nombre (nunca sobrescribe). */
  guardar(nombreArchivo: string, contenido: Uint8Array): Promise<void>;

  /** Borra el archivo; no falla si ya no existe. */
  eliminar(nombreArchivo: string): Promise<void>;

  /** Abre el archivo para leerlo por partes, o `null` si no existe. */
  abrir(nombreArchivo: string): Promise<ArchivoCatalogo | null>;

  /** D-119: guarda la imagen de una página en la carpeta del catálogo (la reemplaza si existe). */
  guardarPagina(carpeta: string, nombreArchivo: string, contenido: Uint8Array): Promise<void>;

  abrirPagina(carpeta: string, nombreArchivo: string): Promise<ArchivoCatalogo | null>;

  /** Borra la carpeta de páginas del catálogo (al eliminarlo o antes de volver a dibujarlas). */
  eliminarPaginas(carpeta: string): Promise<void>;
}

export const ALMACEN_CATALOGOS = Symbol('ALMACEN_CATALOGOS');
