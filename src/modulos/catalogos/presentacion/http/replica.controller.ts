import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { errorDeCampo } from '../../../../compartido/dominio/error-campo.js';
import { NoAutenticadoError, ServicioNoDisponibleError } from '../../../../compartido/dominio/errores.js';
import { LimiteIntentos } from '../../../../compartido/presentacion/limite-intentos.js';
import { Publico } from '../../../../compartido/presentacion/publico.js';
import type { VariablesEntorno } from '../../../../configuracion/variables-entorno.js';
import { TAMANIO_MAXIMO_IMAGEN_BYTES } from '../../../productos/index.js';
import { FotosCodigosCasoUso } from '../../aplicacion/casos-uso/fotos-codigos.caso-uso.js';
import { FotoReplicaDto } from './dto/foto-codigo.dto.js';
import { Roles } from '../../../usuarios/index.js';
import { RecibirReplicaCasoUso, type ResultadoReplica } from '../../aplicacion/casos-uso/recibir-replica.caso-uso.js';
import {
  type EstadoReplica,
  REPLICA_CATALOGOS,
  type ReplicaCatalogos,
} from '../../aplicacion/puertos/replica-catalogos.puerto.js';
import { CABECERA_REPLICA } from '../../infraestructura/replica/replica-catalogos.http.js';
import { ReplicaDto } from './dto/replica.dto.js';

const huella = (texto: string): Buffer => createHash('sha256').update(texto).digest();

/** D-174: los ajustes de la revista de Pruebas a producción. */
@Controller('catalogos/replica')
export class ReplicaController {
  constructor(
    @Inject(RecibirReplicaCasoUso) private readonly recibir: RecibirReplicaCasoUso,
    @Inject(REPLICA_CATALOGOS) private readonly replica: ReplicaCatalogos,
    @Inject(ConfigService) private readonly configuracion: ConfigService<VariablesEntorno, true>,
    @Inject(FotosCodigosCasoUso) private readonly fotos: FotosCodigosCasoUso,
  ) {}

  /** GET /api/v1/catalogos/replica — solo el Vendedor: si producción está al día (para el panel de Pruebas). */
  @Get()
  @Roles('VENDEDOR')
  estado(): EstadoReplica {
    return this.replica.estado();
  }

  /**
   * POST /api/v1/catalogos/replica — de servidor a servidor, con la cabecera `X-Clave-Replica`. Sin la
   * clave configurada no recibe nada (503).
   */
  @Post()
  @Publico()
  @LimiteIntentos('REPLICA_REVISTA')
  @HttpCode(HttpStatus.OK)
  async aplicar(
    @Headers(CABECERA_REPLICA) recibida: string | undefined,
    @Body() cuerpo: ReplicaDto,
  ): Promise<ResultadoReplica> {
    this.exigirClave(recibida);
    return this.recibir.ejecutar({ tamanioBytes: cuerpo.tamanioBytes, ajustes: cuerpo.ajustes });
  }

  /** POST /api/v1/catalogos/replica/foto — D-187: la foto de un producto subida en Pruebas. Misma clave. */
  @Post('foto')
  @Publico()
  @LimiteIntentos('REPLICA_REVISTA')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: TAMANIO_MAXIMO_IMAGEN_BYTES, files: 1, fields: 3 } }),
  )
  async recibirFoto(
    @Headers(CABECERA_REPLICA) recibida: string | undefined,
    @Body() cuerpo: FotoReplicaDto,
    @UploadedFile() archivo: { buffer?: Uint8Array } | undefined,
  ): Promise<{ cambiados: number }> {
    this.exigirClave(recibida);
    if (archivo?.buffer === undefined) throw errorDeCampo('archivo', 'Falta la foto.');
    return this.fotos.recibir({
      tamanioBytes: cuerpo.tamanioBytes,
      foto: cuerpo.foto,
      codigos: cuerpo.codigos,
      contenido: archivo.buffer,
    });
  }

  private exigirClave(recibida: string | undefined): void {
    const clave = this.configuracion.get('REPLICA_CLAVE', { infer: true });
    if (clave === undefined) {
      throw new ServicioNoDisponibleError('REPLICA_NO_CONFIGURADA', 'Este servidor no recibe ajustes.');
    }
    if (typeof recibida !== 'string' || !timingSafeEqual(huella(recibida), huella(clave))) {
      throw new NoAutenticadoError('NO_AUTENTICADO', 'La clave no es válida.');
    }
  }
}
