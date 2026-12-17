import { Logger } from '@nestjs/common';
import type { AlmacenObjetos } from '../../../../compartido/infraestructura/almacenamiento/almacen-objetos.js';
import { tipoContenidoDe } from '../../../../compartido/infraestructura/almacenamiento/almacen-objetos.js';
import type {
  AlmacenCatalogos,
  ArchivoCatalogo,
} from '../../aplicacion/puertos/almacen-catalogos.puerto.js';
import {
  CARPETA_CATALOGOS,
  esNombreArchivoCatalogo,
} from '../../dominio/catalogo.js';
import {
  CARPETA_PAGINAS,
  FORMATO_CARPETA_PAGINAS,
  FORMATO_NOMBRE_PAGINA,
} from './nombres-paginas.js';

/**
 * PDF y páginas de los catálogos en Cloudflare R2 (D-148, D-150): `catalogos/<uuid>.pdf` y
 * `catalogos/paginas/<uuid>/<n>.webp`. Mismas reglas de nombres que el disco (D-65, D-119). La
 * lectura es por partes: un PDF grande no se carga entero en memoria.
 */
export class AlmacenCatalogosR2 implements AlmacenCatalogos {
  private readonly logger = new Logger('AlmacenCatalogos');

  constructor(private readonly objetos: AlmacenObjetos) {}

  private claveDe(nombreArchivo: string): string {
    if (!esNombreArchivoCatalogo(nombreArchivo)) {
      throw new Error('Nombre de archivo de catálogo no válido.');
    }
    return `${CARPETA_CATALOGOS}/${nombreArchivo}`;
  }

  /** Prefijo de las páginas de un catálogo (con `/` final) o la clave de una página. */
  private clavePagina(carpeta: string, nombreArchivo?: string): string {
    if (!FORMATO_CARPETA_PAGINAS.test(carpeta)) {
      throw new Error('Carpeta de páginas no válida.');
    }
    if (
      nombreArchivo !== undefined &&
      !FORMATO_NOMBRE_PAGINA.test(nombreArchivo)
    ) {
      throw new Error('Nombre de página no válido.');
    }
    return `${CARPETA_CATALOGOS}/${CARPETA_PAGINAS}/${carpeta}/${nombreArchivo ?? ''}`;
  }

  async guardar(nombreArchivo: string, contenido: Uint8Array): Promise<void> {
    await this.objetos.poner(
      this.claveDe(nombreArchivo),
      contenido,
      tipoContenidoDe(nombreArchivo),
    );
  }

  async eliminar(nombreArchivo: string): Promise<void> {
    const clave = this.claveDe(nombreArchivo);
    try {
      await this.objetos.borrar(clave);
    } catch {
      // La fila ya no existe: un archivo huérfano no debe romper la operación.
      this.logger.warn(
        `No se pudo borrar el archivo del catálogo ${nombreArchivo}.`,
      );
    }
  }

  async abrir(nombreArchivo: string): Promise<ArchivoCatalogo | null> {
    return this.objetos.obtener(this.claveDe(nombreArchivo));
  }

  async guardarPagina(
    carpeta: string,
    nombreArchivo: string,
    contenido: Uint8Array,
  ): Promise<void> {
    await this.objetos.poner(
      this.clavePagina(carpeta, nombreArchivo),
      contenido,
      tipoContenidoDe(nombreArchivo),
    );
  }

  async abrirPagina(
    carpeta: string,
    nombreArchivo: string,
  ): Promise<ArchivoCatalogo | null> {
    return this.objetos.obtener(this.clavePagina(carpeta, nombreArchivo));
  }

  async eliminarPaginas(carpeta: string): Promise<void> {
    const prefijo = this.clavePagina(carpeta);
    try {
      await this.objetos.borrarPrefijo(prefijo);
    } catch {
      this.logger.warn(
        `No se pudieron borrar las páginas del catálogo ${carpeta}.`,
      );
    }
  }
}
