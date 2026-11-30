import { FotoNoEncontradaError } from '../../dominio/errores-importacion.js';
import { esNombreFotoValido } from '../../dominio/foto-propuesta.js';
import type { AlmacenFotosImportacion } from '../puertos/almacen-fotos.puerto.js';

/**
 * Lee una foto propuesta para servirla públicamente (`GET
 * /api/v1/importaciones/fotos/{archivo}`, D-46, D-64). El nombre debe ser
 * `<uuid>.jpg`: cualquier otro (rutas, separadores, otras extensiones) o un
 * archivo inexistente es 404.
 */
export class ObtenerFotoPropuestaCasoUso {
  constructor(private readonly almacen: AlmacenFotosImportacion) {}

  async ejecutar(nombreArchivo: string): Promise<Uint8Array> {
    if (!esNombreFotoValido(nombreArchivo)) {
      throw new FotoNoEncontradaError();
    }
    const contenido = await this.almacen.leer(nombreArchivo);
    if (contenido === null) {
      throw new FotoNoEncontradaError();
    }
    return contenido;
  }
}
