import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { LimiteIntentos } from '../../../../compartido/presentacion/limite-intentos.js';
import { Publico } from '../../../../compartido/presentacion/publico.js';
import { CerrarSesionCasoUso } from '../../aplicacion/casos-uso/cerrar-sesion.caso-uso.js';
import { IniciarSesionCasoUso } from '../../aplicacion/casos-uso/iniciar-sesion.caso-uso.js';
import { RecuperarClaveCasoUso } from '../../aplicacion/casos-uso/recuperar-clave.caso-uso.js';
import { RenovarSesionCasoUso } from '../../aplicacion/casos-uso/renovar-sesion.caso-uso.js';
import { SolicitarRecuperacionPorCorreoCasoUso } from '../../aplicacion/casos-uso/solicitar-recuperacion-por-correo.caso-uso.js';
import type { Canal } from '../../dominio/canal.js';
import type { ActorAutenticado } from '../../dominio/propiedad.js';
import { IngresarConGoogleCasoUso } from '../../aplicacion/casos-uso/ingresar-con-google.caso-uso.js';
import { IngresoDto, TokenRenovacionDto } from './dto/autenticacion.dto.js';
import { IngresoGoogleDto } from './dto/google.dto.js';
import {
  ConfirmacionEliminacionDto,
  RecuperacionClaveDto,
  SolicitudRecuperacionCorreoDto,
} from './dto/clave.dto.js';
import { EliminarCuentaPorCodigoCasoUso } from '../../aplicacion/casos-uso/eliminar-cuenta-por-codigo.caso-uso.js';
import { SolicitarEliminacionCuentaCasoUso } from '../../aplicacion/casos-uso/solicitar-eliminacion-cuenta.caso-uso.js';
import { aRespuestaSesion, type RespuestaSesion } from './respuestas.js';
import { UsuarioActual } from './usuario-actual.js';
import { PermitidoSinVerificar } from './permitido-sin-verificar.js';

/**
 * Sesión: ingreso por canal, renovación y salida (RF-USU-01, CA-01, D-09, D-19).
 * Las rutas de ingreso comparten el límite de 5 intentos por minuto y por IP (D-17).
 */
@Controller('autenticacion')
export class AutenticacionController {
  constructor(
    @Inject(IniciarSesionCasoUso)
    private readonly iniciarSesion: IniciarSesionCasoUso,
    @Inject(RenovarSesionCasoUso)
    private readonly renovarSesion: RenovarSesionCasoUso,
    @Inject(CerrarSesionCasoUso)
    private readonly cerrarSesion: CerrarSesionCasoUso,
    @Inject(RecuperarClaveCasoUso)
    private readonly recuperarClave: RecuperarClaveCasoUso,
    @Inject(SolicitarRecuperacionPorCorreoCasoUso)
    private readonly solicitarRecuperacion: SolicitarRecuperacionPorCorreoCasoUso,
    @Inject(SolicitarEliminacionCuentaCasoUso)
    private readonly solicitarEliminacionCuenta: SolicitarEliminacionCuentaCasoUso,
    @Inject(EliminarCuentaPorCodigoCasoUso)
    private readonly eliminarCuentaPorCodigo: EliminarCuentaPorCodigoCasoUso,
    @Inject(IngresarConGoogleCasoUso)
    private readonly ingresarConGoogle: IngresarConGoogleCasoUso,
  ) {}

  /** POST /api/v1/autenticacion/ingreso/cliente — público; app móvil, solo Clientes (D-19). */
  @Post('ingreso/cliente')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @LimiteIntentos('INGRESO')
  ingresarCliente(@Body() cuerpo: IngresoDto): Promise<RespuestaSesion> {
    return this.ingresar('APP', cuerpo);
  }

  /**
   * POST /api/v1/autenticacion/google — público; app móvil, solo Clientes
   * (D-83). 200 si la cuenta ya existía, 201 si se creó; 422
   * `REGISTRO_INCOMPLETO` si es nueva y faltan sus datos. Mismo límite que el
   * ingreso (D-17).
   */
  @Post('google')
  @Publico()
  @LimiteIntentos('INGRESO')
  async google(
    @Body() cuerpo: IngresoGoogleDto,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaSesion> {
    const resultado = await this.ingresarConGoogle.ejecutar({
      idToken: cuerpo.idToken,
      nombre: cuerpo.nombre,
      telefono: cuerpo.telefono,
      fechaNacimiento: cuerpo.fechaNacimiento,
      declaraMayorEdad: cuerpo.declaraMayorEdad,
      aceptaPrivacidad: cuerpo.aceptaPrivacidad,
      versionPrivacidad: cuerpo.versionPrivacidad,
    });
    respuesta.status(resultado.creada ? HttpStatus.CREATED : HttpStatus.OK);
    return aRespuestaSesion(resultado.sesion);
  }

  /** POST /api/v1/autenticacion/ingreso/vendedor — público; panel web, solo el Vendedor (D-19). */
  @Post('ingreso/vendedor')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @LimiteIntentos('INGRESO')
  ingresarVendedor(@Body() cuerpo: IngresoDto): Promise<RespuestaSesion> {
    return this.ingresar('PANEL', cuerpo);
  }

  /** POST /api/v1/autenticacion/renovacion — público, con el token de renovación (D-09). */
  @Post('renovacion')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @LimiteIntentos('RENOVACION')
  async renovar(@Body() cuerpo: TokenRenovacionDto): Promise<RespuestaSesion> {
    return aRespuestaSesion(
      await this.renovarSesion.ejecutar(cuerpo.tokenRenovacion),
    );
  }

  /**
   * POST /api/v1/autenticacion/recuperacion — público (RF-USU-05, D-35). El
   * Cliente cambia su clave olvidada con el código del Vendedor → 204. Ante
   * cualquier fallo, el mismo 422 `CODIGO_INVALIDO`. 5 por minuto por IP (D-17).
   */
  @Post('recuperacion')
  @Publico()
  @HttpCode(HttpStatus.NO_CONTENT)
  @LimiteIntentos('RECUPERACION')
  async recuperar(@Body() cuerpo: RecuperacionClaveDto): Promise<void> {
    await this.recuperarClave.ejecutar({
      correo: cuerpo.correo,
      codigo: cuerpo.codigo,
      claveNueva: cuerpo.claveNueva,
    });
  }

  /**
   * POST /api/v1/autenticacion/recuperacion/solicitud — público (contrato de
   * correo, RF-USU-05). **Siempre 204**, exista o no la cuenta: el código solo
   * se envía al correo registrado de una cuenta activa con el correo
   * verificado. 3 por minuto por IP (D-17) y 3 envíos por hora por cuenta.
   */
  @Post('recuperacion/solicitud')
  @Publico()
  @HttpCode(HttpStatus.NO_CONTENT)
  @LimiteIntentos('SOLICITUD_CODIGO_CORREO')
  async solicitarRecuperacionPorCorreo(
    @Body() cuerpo: SolicitudRecuperacionCorreoDto,
  ): Promise<void> {
    // El envío sigue en segundo plano: la respuesta tarda igual exista o no la cuenta.
    await this.solicitarRecuperacion.ejecutar(cuerpo.correo);
  }

  /**
   * POST /api/v1/autenticacion/eliminacion/solicitud — público (RF-USU-06,
   * PA-21). **Siempre 204**: el código de eliminación solo se envía al correo
   * registrado de un Cliente activo con el correo verificado. 3 por minuto por
   * IP y 3 envíos por hora por cuenta.
   */
  @Post('eliminacion/solicitud')
  @Publico()
  @HttpCode(HttpStatus.NO_CONTENT)
  @LimiteIntentos('SOLICITUD_ELIMINACION_CUENTA')
  async solicitarEliminacion(
    @Body() cuerpo: SolicitudRecuperacionCorreoDto,
  ): Promise<void> {
    await this.solicitarEliminacionCuenta.ejecutar(cuerpo.correo);
  }

  /**
   * POST /api/v1/autenticacion/eliminacion — público (RF-USU-06). Elimina la
   * cuenta con el código del correo → 204; ante cualquier fallo, 422
   * `CODIGO_INVALIDO`. 5 por minuto por IP.
   */
  @Post('eliminacion')
  @Publico()
  @HttpCode(HttpStatus.NO_CONTENT)
  @LimiteIntentos('ELIMINACION_CUENTA')
  async eliminarCuenta(
    @Body() cuerpo: ConfirmacionEliminacionDto,
  ): Promise<void> {
    await this.eliminarCuentaPorCodigo.ejecutar({
      correo: cuerpo.correo,
      codigo: cuerpo.codigo,
    });
  }

  /**
   * POST /api/v1/autenticacion/salida — autenticado (Cliente o Vendedor) por el
   * guard global (no es `@Publico()`). Revoca la familia del token indicado;
   * idempotente → 204 sin cuerpo.
   */
  @Post('salida')
  @PermitidoSinVerificar()
  @HttpCode(HttpStatus.NO_CONTENT)
  async salir(
    @UsuarioActual() actor: ActorAutenticado,
    @Body() cuerpo: TokenRenovacionDto,
  ): Promise<void> {
    await this.cerrarSesion.ejecutar({
      idUsuario: actor.id,
      tokenRenovacion: cuerpo.tokenRenovacion,
    });
  }

  private async ingresar(
    canal: Canal,
    cuerpo: IngresoDto,
  ): Promise<RespuestaSesion> {
    return aRespuestaSesion(
      await this.iniciarSesion.ejecutar({
        canal,
        correo: cuerpo.correo,
        clave: cuerpo.clave,
      }),
    );
  }
}
