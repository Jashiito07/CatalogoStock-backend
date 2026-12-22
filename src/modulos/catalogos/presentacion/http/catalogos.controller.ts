import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { errorDeCampo } from '../../../../compartido/dominio/error-campo.js';
import { DatosInvalidosError } from '../../../../compartido/dominio/errores.js';
import { idUuid } from '../../../../compartido/presentacion/id-uuid.js';
import { LimiteIntentos } from '../../../../compartido/presentacion/limite-intentos.js';
import {
  type ActorAutenticado,
  Roles,
  UsuarioActual,
} from '../../../usuarios/index.js';
import { BuscarCodigoCatalogoCasoUso } from '../../aplicacion/casos-uso/buscar-codigo-catalogo.caso-uso.js';
import { AjustarZonasCatalogoCasoUso } from '../../aplicacion/casos-uso/ajustar-zonas-catalogo.caso-uso.js';
import { CorregirCodigoCatalogoCasoUso } from '../../aplicacion/casos-uso/corregir-codigo-catalogo.caso-uso.js';
import { FotosCodigosCasoUso } from '../../aplicacion/casos-uso/fotos-codigos.caso-uso.js';
import { EliminarCatalogoCasoUso } from '../../aplicacion/casos-uso/eliminar-catalogo.caso-uso.js';
import { ListarCodigosCatalogoCasoUso } from '../../aplicacion/casos-uso/listar-codigos-catalogo.caso-uso.js';
import { ListarCatalogosCasoUso } from '../../aplicacion/casos-uso/listar-catalogos.caso-uso.js';
import { ObtenerArchivoCatalogoCasoUso } from '../../aplicacion/casos-uso/obtener-archivo-catalogo.caso-uso.js';
import { ObtenerPaginaCatalogoCasoUso } from '../../aplicacion/casos-uso/paginas-catalogo.caso-uso.js';
import { PublicarCatalogoCasoUso } from '../../aplicacion/casos-uso/publicar-catalogo.caso-uso.js';
import { esTamanioPagina, TAMANIO_MAXIMO_CATALOGO_BYTES } from '../../dominio/catalogo.js';
import { TAMANIO_MAXIMO_IMAGEN_BYTES } from '../../../productos/index.js';
import { FotoCodigosDto } from './dto/foto-codigo.dto.js';
import { PublicarCatalogoDto } from './dto/catalogo.dto.js';
import { AjustarZonasDto, BuscarCodigoDto, CorregirCodigoDto } from './dto/codigo-catalogo.dto.js';
import {
  aCodigoVendedor,
  aRespuestaCatalogo,
  aRespuestaPaginas,
  type RespuestaPaginas,
  aRespuestaCodigoEncontrado,
  aRespuestaIndice,
  type RespuestaCatalogo,
  type RespuestaCodigoEncontrado,
  type RespuestaCodigoVendedor,
  type RespuestaIndiceCodigos,
  type RespuestaListaCatalogos,
} from './respuestas.js';

/** Archivo que entrega Multer en memoria (solo lo que usamos; el nombre original se ignora). */
interface ArchivoSubido {
  buffer?: Uint8Array;
}

/** D-119: mensajes de las rutas de páginas. */
export const MENSAJE_NUMERO_PAGINA = 'El número de página debe ser un entero desde 1.';
export const MENSAJE_TAMANIO_PAGINA = 'El tamaño debe ser grande o miniatura.';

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
    @Inject(ObtenerPaginaCatalogoCasoUso)
    private readonly obtenerPagina: ObtenerPaginaCatalogoCasoUso,
    @Inject(EliminarCatalogoCasoUso)
    private readonly eliminarCatalogo: EliminarCatalogoCasoUso,
    @Inject(ListarCodigosCatalogoCasoUso)
    private readonly listarCodigos: ListarCodigosCatalogoCasoUso,
    @Inject(BuscarCodigoCatalogoCasoUso)
    private readonly buscarCodigo: BuscarCodigoCatalogoCasoUso,
    @Inject(CorregirCodigoCatalogoCasoUso)
    private readonly corregirCodigo: CorregirCodigoCatalogoCasoUso,
    private readonly ajustarZonas: AjustarZonasCatalogoCasoUso,
    @Inject(FotosCodigosCasoUso)
    private readonly fotosCodigos: FotosCodigosCasoUso,
  ) {}

  /**
   * GET /api/v1/catalogos/codigos/buscar?marcaId=&codigo= — autenticado (D-91). Verifica
   * el código en el catálogo vigente de la marca y devuelve nombre y precio oficiales.
   */
  @Get('codigos/buscar')
  async buscar(@Query() consulta: BuscarCodigoDto): Promise<RespuestaCodigoEncontrado> {
    return aRespuestaCodigoEncontrado(
      await this.buscarCodigo.ejecutar(consulta.marcaId, consulta.codigo),
    );
  }

  /**
   * GET /api/v1/catalogos/{id}/codigos — autenticado (D-91). El Cliente recibe solo los
   * códigos que puede pedir (para buscar sin conexión); el Vendedor, todo para revisarlo.
   */
  @Get(':id/codigos')
  async indice(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) idCatalogo: string,
  ): Promise<RespuestaIndiceCodigos> {
    return aRespuestaIndice(
      await this.listarCodigos.ejecutar(actor, idCatalogo),
      actor.rol === 'VENDEDOR',
    );
  }

  /** PATCH /api/v1/catalogos/{id}/codigos/{idCodigo} — solo el Vendedor (D-91). */
  @Patch(':id/codigos/:idCodigo')
  @Roles('VENDEDOR')
  async corregir(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) idCatalogo: string,
    @Param('idCodigo', idUuid) idCodigo: string,
    @Body() cuerpo: CorregirCodigoDto,
  ): Promise<RespuestaCodigoVendedor> {
    return aCodigoVendedor(
      await this.corregirCodigo.ejecutar({
        idVendedor: actor.id,
        idCatalogo,
        idCodigo,
        cambios: cuerpo,
      }),
    );
  }

  /**
   * PATCH /api/v1/catalogos/{id}/zonas — solo el Vendedor (D-119, parte F). Mueve o quita los
   * botones «Pedir» de la revista; todo o nada.
   */
  @Patch(':id/zonas')
  @Roles('VENDEDOR')
  async zonas(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) idCatalogo: string,
    @Body() cuerpo: AjustarZonasDto,
  ): Promise<{ elementos: RespuestaCodigoVendedor[] }> {
    const codigos = await this.ajustarZonas.ejecutar({
      idVendedor: actor.id,
      idCatalogo,
      cambios: cuerpo.cambios,
    });
    return { elementos: codigos.map(aCodigoVendedor) };
  }

  /**
   * POST /api/v1/catalogos/{id}/fotos — solo el Vendedor (D-187). `multipart/form-data` con
   * `archivo` (JPG, PNG o WebP de hasta 2 MB) y `codigos` (ids separados por comas): la foto del
   * producto que ve el Cliente al tocar «Pedir».
   */
  @Post(':id/fotos')
  @Roles('VENDEDOR')
  @LimiteIntentos('SUBIDA_IMAGENES')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: TAMANIO_MAXIMO_IMAGEN_BYTES, files: 1, fields: 1 } }),
  )
  async ponerFoto(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) idCatalogo: string,
    @Body() cuerpo: FotoCodigosDto,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ): Promise<{ elementos: RespuestaCodigoVendedor[] }> {
    if (archivo?.buffer === undefined) {
      throw errorDeCampo('archivo', 'Envíe la imagen en el campo archivo.');
    }
    const codigos = await this.fotosCodigos.poner({
      idVendedor: actor.id,
      idCatalogo,
      codigos: cuerpo.codigos,
      contenido: archivo.buffer,
    });
    return { elementos: codigos.map(aCodigoVendedor) };
  }

  /** DELETE /api/v1/catalogos/{id}/fotos?codigos= — solo el Vendedor (D-187): vuelve el recorte. */
  @Delete(':id/fotos')
  @Roles('VENDEDOR')
  async quitarFoto(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) idCatalogo: string,
    @Query() consulta: FotoCodigosDto,
  ): Promise<{ elementos: RespuestaCodigoVendedor[] }> {
    const codigos = await this.fotosCodigos.quitar({ idVendedor: actor.id, idCatalogo, codigos: consulta.codigos });
    return { elementos: codigos.map(aCodigoVendedor) };
  }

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

  /** GET /api/v1/catalogos/{id}/paginas — D-119: estado y lista de páginas de la revista. */
  @Get(':id/paginas')
  async paginas(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) idCatalogo: string,
  ): Promise<RespuestaPaginas> {
    const catalogo = await this.obtenerPagina.catalogoVisible(actor, idCatalogo);
    return aRespuestaPaginas(catalogo.id, catalogo.estadoPaginas, catalogo.totalPaginas);
  }

  /**
   * GET /api/v1/catalogos/{id}/paginas/{numero}?tamanio=grande|miniatura — D-119: la imagen
   * WebP de una página, con sesión y las mismas reglas que el PDF. No cambia mientras el catálogo
   * exista, así que se guarda en la caché privada del celular.
   */
  @Get(':id/paginas/:numero')
  async pagina(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) idCatalogo: string,
    @Param('numero') numeroTexto: string,
    @Query('tamanio') tamanioTexto: string | undefined,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile> {
    const numero = /^[1-9]\d{0,3}$/.test(numeroTexto) ? Number(numeroTexto) : NaN;
    if (Number.isNaN(numero)) {
      throw errorDeCampo('numero', MENSAJE_NUMERO_PAGINA);
    }
    const tamanio = tamanioTexto ?? 'grande';
    if (!esTamanioPagina(tamanio)) {
      throw errorDeCampo('tamanio', MENSAJE_TAMANIO_PAGINA);
    }
    const imagen = await this.obtenerPagina.ejecutar(actor, idCatalogo, numero, tamanio);
    respuesta.set({
      'Cache-Control': 'private, max-age=604800, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(imagen.contenido, {
      type: 'image/webp',
      length: imagen.tamanioBytes,
      disposition: `inline; filename="catalogo-${imagen.idCatalogo}-p${numero}.webp"`,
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
