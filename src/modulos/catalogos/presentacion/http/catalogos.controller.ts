import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { DatosInvalidosError } from '../../../../compartido/dominio/errores.js';
import { idUuid } from '../../../../compartido/presentacion/id-uuid.js';
import { LimiteIntentos } from '../../../../compartido/presentacion/limite-intentos.js';
import {
  type ActorAutenticado,
  Roles,
  UsuarioActual,
} from '../../../usuarios/index.js';
import { EliminarCatalogoCasoUso } from '../../aplicacion/casos-uso/eliminar-catalogo.caso-uso.js';
import { ListarCatalogosCasoUso } from '../../aplicacion/casos-uso/listar-catalogos.caso-uso.js';
import { ObtenerArchivoCatalogoCasoUso } from '../../aplicacion/casos-uso/obtener-archivo-catalogo.caso-uso.js';
import { PublicarCatalogoCasoUso } from '../../aplicacion/casos-uso/publicar-catalogo.caso-uso.js';
import { TAMANIO_MAXIMO_CATALOGO_BYTES } from '../../dominio/catalogo.js';
import { PublicarCatalogoDto } from './dto/catalogo.dto.js';
import {
  aRespuestaCatalogo,
  type RespuestaCatalogo,
  type RespuestaListaCatalogos,
} from './respuestas.js';

/** Archivo que entrega Multer en memoria (solo lo que usamos; el nombre original se ignora). */
interface ArchivoSubido {
  buffer?: Uint8Array;
}

/**
 * Rutas de los catálogos en PDF (RF-CAT-01, D-65; contrato `catalogos`). Listar
 * y descargar son de cualquier usuario autenticado; publicar y eliminar, solo
 * del Vendedor (`@Roles('VENDEDOR')`: un Cliente recibe 403 y queda
 * `ACCESO_DENEGADO`, CA-02).
 */
@Controller('catalogos')
export class CatalogosController {
  constructor(
    @Inject(PublicarCatalogoCasoUso)
    private readonly publicarCatalogo: PublicarCatalogoCasoUso,
    @Inject(ListarCatalogosCasoUso)
    private readonly listarCatalogos: ListarCatalogosCasoUso,
    @Inject(ObtenerArchivoCatalogoCasoUso)
    private readonly obtenerArchivo: ObtenerArchivoCatalogoCasoUso,
    @Inject(EliminarCatalogoCasoUso)
    private readonly eliminarCatalogo: EliminarCatalogoCasoUso,
  ) {}

  /** GET /api/v1/catalogos — autenticado; sin paginación (son pocos). */
  @Get()
  async listar(
    @UsuarioActual() actor: ActorAutenticado,
  ): Promise<RespuestaListaCatalogos> {
    const vistas = await this.listarCatalogos.ejecutar(actor);
    return { elementos: vistas.map(aRespuestaCatalogo) };
  }

  /**
   * POST /api/v1/catalogos — solo el Vendedor. `multipart/form-data` con
   * `archivo` (PDF), `marcaId` y `nombre`. Multer corta en 60 MB (413) y en
   * memoria; la firma `%PDF-` se valida en el caso de uso (415).
   */
  @Post()
  @Roles('VENDEDOR')
  @LimiteIntentos('SUBIDA_CATALOGOS')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('archivo', {
      limits: {
        fileSize: TAMANIO_MAXIMO_CATALOGO_BYTES,
        files: 1,
        fields: 2,
      },
    }),
  )
  async publicar(
    @UsuarioActual() actor: ActorAutenticado,
    @Body() cuerpo: PublicarCatalogoDto,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ): Promise<RespuestaCatalogo> {
    if (archivo === undefined || archivo.buffer === undefined) {
      throw new DatosInvalidosError('Falta el archivo PDF.', {
        errores: [
          {
            campo: 'archivo',
            errores: ['Envíe el PDF en el campo archivo.'],
          },
        ],
      });
    }
    return aRespuestaCatalogo(
      await this.publicarCatalogo.ejecutar({
        idVendedor: actor.id,
        marcaId: cuerpo.marcaId,
        nombre: cuerpo.nombre,
        contenido: archivo.buffer,
      }),
    );
  }

  /**
   * GET /api/v1/catalogos/{id}/archivo — autenticado. Envía el PDF por partes
   * (sin cargarlo entero en memoria) con las cabeceras del contrato.
   */
  @Get(':id/archivo')
  async descargar(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) idCatalogo: string,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile> {
    const archivo = await this.obtenerArchivo.ejecutar(actor, idCatalogo);
    respuesta.set({
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(archivo.contenido, {
      type: 'application/pdf',
      length: archivo.tamanioBytes,
      disposition: `inline; filename="catalogo-${archivo.id}.pdf"`,
    });
  }

  /** DELETE /api/v1/catalogos/{id} — solo el Vendedor; borra la fila y el archivo. */
  @Delete(':id')
  @Roles('VENDEDOR')
  @HttpCode(HttpStatus.NO_CONTENT)
  async eliminar(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) idCatalogo: string,
  ): Promise<void> {
    await this.eliminarCatalogo.ejecutar({ idVendedor: actor.id, idCatalogo });
  }
}
