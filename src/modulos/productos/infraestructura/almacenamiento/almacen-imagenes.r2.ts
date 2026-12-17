import { Logger } from '@nestjs/common';
import type { AlmacenObjetos } from '../../../../compartido/infraestructura/almacenamiento/almacen-objetos.js';
import {
  leerCompleto,
  tipoContenidoDe,
} from '../../../../compartido/infraestructura/almacenamiento/almacen-objetos.js';
import type { AlmacenImagenes } from '../../aplicacion/puertos/almacen-imagenes.puerto.js';
import {
  CARPETA_IMAGENES,
  FORMATO_NOMBRE_ARCHIVO,
} from '../../dominio/imagen.js';

/**
 * Fotos de productos en Cloudflare R2 (D-148, D-150), bajo `productos/<uuid>.<ext>`. Mismas reglas
 * que el disco (D-46): solo se aceptan nombres `<uuid>.<ext>`, validados antes de armar la clave.
 */
export class AlmacenImagenesR2 implements AlmacenImagenes {
  private readonly logger = new Logger('AlmacenImagenes');

  constructor(private readonly objetos: AlmacenObjetos) {}

  private claveDe(nombreArchivo: string): string {
    if (!FORMATO_NOMBRE_ARCHIVO.test(nombreArchivo)) {
      throw new Error('Nombre de archivo de imagen no válido.');
    }
    return `${CARPETA_IMAGENES}/${nombreArchivo}`;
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
        `No se pudo borrar el archivo de la imagen ${nombreArchivo}.`,
      );
    }
  }

  async leer(nombreArchivo: string): Promise<Uint8Array | null> {
    const objeto = await this.objetos.obtener(this.claveDe(nombreArchivo));
    return objeto === null ? null : leerCompleto(objeto);
  }
}
