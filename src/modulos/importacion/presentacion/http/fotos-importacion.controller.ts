import {
  Controller,
  Get,
  Inject,
  Param,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { Publico } from '../../../../compartido/presentacion/publico.js';
import { ObtenerFotoPropuestaCasoUso } from '../../aplicacion/casos-uso/obtener-foto-propuesta.caso-uso.js';

/**
 * `GET /api/v1/importaciones/fotos/{archivo}` — público (D-46, D-64): las
 * fotos propuestas son fotos de catálogo, no datos personales, y el nombre es
 * un UUID imposible de adivinar; así el panel las muestra en un `<img>` sin
 * token, igual que las imágenes de los productos. Solo sirve archivos
 * `<uuid>.jpg` de la carpeta de fotos propuestas: no lista directorios y
 * cualquier otro nombre responde 404.
 */
@Controller('importaciones/fotos')
@Publico()
export class FotosImportacionController {
  constructor(
    @Inject(ObtenerFotoPropuestaCasoUso)
    private readonly obtenerFoto: ObtenerFotoPropuestaCasoUso,
  ) {}

  @Get(':archivo')
  async obtener(
    @Param('archivo') archivo: string,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile> {
    const contenido = await this.obtenerFoto.ejecutar(archivo);
    respuesta.set({
      // El nombre cambia si la foto cambia: se puede guardar en caché para siempre.
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      // helmet pone `same-origin`: el panel (otro origen) debe poder mostrarlas.
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    return new StreamableFile(contenido, {
      type: 'image/jpeg',
      length: contenido.length,
    });
  }
}
