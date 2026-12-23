import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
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
import type { RespuestaPedido } from '../../../pedidos/index.js';
import { type ActorAutenticado, Roles, UsuarioActual } from '../../../usuarios/index.js';
import { CuentasBancariasCasoUso } from '../../aplicacion/casos-uso/cuentas-bancarias.caso-uso.js';
import { PagosCasoUso, type RevisionComprobante } from '../../aplicacion/casos-uso/pagos.caso-uso.js';
import { EXTENSION_COMPROBANTE, TAMANIO_MAXIMO_COMPROBANTE_BYTES } from '../../dominio/pago.js';
import {
  ConfirmarPagoDto,
  ElegirMetodoDto,
  GuardarCuentasDto,
  RechazarPagoDto,
  RegistrarPagoDto,
  ResolverDevolucionDto,
} from './pagos.dto.js';
import {
  aRespuestaCuentas,
  aRespuestaDevolucion,
  aRespuestaPago,
  aRespuestaPedidoConCuentas,
  aRespuestaPedidoConPago,
  aRespuestaTransferencia,
  type RespuestaCuenta,
  type RespuestaDevolucion,
  type RespuestaPago,
} from './respuestas.js';

interface ArchivoSubido {
  buffer?: Uint8Array;
}

const SUBIDA = { limits: { fileSize: TAMANIO_MAXIMO_COMPROBANTE_BYTES, files: 1, fields: 5 } };

function contenidoDe(archivo: ArchivoSubido | undefined): Uint8Array {
  if (archivo?.buffer === undefined) {
    throw new DatosInvalidosError('Falta el comprobante.', {
      errores: [{ campo: 'comprobante', errores: ['Adjunta la foto o el PDF del comprobante.'] }],
    });
  }
  return archivo.buffer;
}

/**
 * Pagos por transferencia o en efectivo (D-191) y cuentas del Vendedor (F7; contrato pagos.md). El Cliente elige
 * transferencia y registra su pago con el comprobante; el Vendedor lo confirma o lo rechaza.
 */
@Controller()
export class PagosController {
  constructor(
    @Inject(CuentasBancariasCasoUso) private readonly cuentas: CuentasBancariasCasoUso,
    @Inject(PagosCasoUso) private readonly pagos: PagosCasoUso,
  ) {}

  /** D-120: las cuentas del Vendedor, en el orden guardado. */
  @Get('vendedor/cuentas-bancarias')
  @Roles('VENDEDOR')
  async listarCuentas(@UsuarioActual() actor: ActorAutenticado): Promise<{ elementos: RespuestaCuenta[] }> {
    return aRespuestaCuentas(await this.cuentas.listar(actor.id));
  }

  /** D-120: reemplaza la lista completa (0 a 3 cuentas). */
  @Put('vendedor/cuentas-bancarias')
  @Roles('VENDEDOR')
  async guardarCuentas(
    @UsuarioActual() actor: ActorAutenticado,
    @Body() cuerpo: GuardarCuentasDto,
  ): Promise<{ elementos: RespuestaCuenta[] }> {
    return aRespuestaCuentas(await this.cuentas.guardar(actor.id, cuerpo.cuentas));
  }

  /** RF-PAG-01 / CA-24: Recibido o Pago rechazado → Pendiente de pago, con las cuentas. */
  @Post('pedidos/:id/metodo-pago')
  @Roles('CLIENTE')
  @HttpCode(HttpStatus.OK)
  async elegirMetodo(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Body() cuerpo: ElegirMetodoDto,
  ): Promise<{ pedido: RespuestaPedido; cuentas: RespuestaCuenta[] }> {
    const { pedido, cuentas } = await this.pagos.elegirMetodo(actor, id, cuerpo.idCambio, cuerpo.metodo);
    return aRespuestaPedidoConCuentas(pedido, cuentas);
  }

  /** RF-PAG-02: total y cuentas mientras el pago está pendiente, en revisión o rechazado. */
  @Get('pedidos/:id/transferencia')
  async transferencia(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
  ): Promise<{ total: string; cuentas: RespuestaCuenta[] }> {
    const { total, cuentas } = await this.pagos.transferencia(actor, id);
    return aRespuestaTransferencia(total, cuentas);
  }

  /**
   * RF-PAG-03 / RF-PAG-04 / CA-25: `multipart/form-data` con el comprobante (JPG, PNG o PDF de
   * hasta 5 MB, PA-13). 201 al crear; 200 si el `idCambio` ya se procesó (RNF-07).
   */
  @Post('pedidos/:id/pagos')
  @Roles('CLIENTE')
  @LimiteIntentos('SUBIDA_COMPROBANTES')
  @UseInterceptors(FileInterceptor('comprobante', SUBIDA))
  async registrar(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Body() cuerpo: RegistrarPagoDto,
    @UploadedFile() archivo: ArchivoSubido | undefined,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<{ pedido: RespuestaPedido; pago: RespuestaPago }> {
    const contenido = contenidoDe(archivo);
    const resultado = await this.pagos.registrar(actor, id, {
      idCambio: cuerpo.idCambio,
      metodo: cuerpo.metodo,
      monto: cuerpo.monto,
      fecha: cuerpo.fecha,
      referencia: cuerpo.referencia,
      contenido,
    });
    respuesta.status(resultado.creado ? HttpStatus.CREATED : HttpStatus.OK);
    return aRespuestaPedidoConPago(resultado.pedido, resultado.pago, false);
  }

  /** D-194: la app pregunta si la imagen parece un comprobante antes de enviarla. Solo avisa; no guarda nada. */
  @Post('pedidos/:id/comprobante/revision')
  @Roles('CLIENTE')
  @LimiteIntentos('REVISION_COMPROBANTES')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('comprobante', SUBIDA))
  async revisarComprobante(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ): Promise<RevisionComprobante> {
    return this.pagos.revisarComprobante(actor, id, contenidoDe(archivo));
  }

  /** RF-PAG-05: historial de pagos del pedido (PA-05). */
  @Get('pedidos/:id/pagos')
  async historial(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
  ): Promise<{ elementos: RespuestaPago[] }> {
    return { elementos: (await this.pagos.historial(actor, id)).map((p) => aRespuestaPago(p, actor.rol === 'VENDEDOR')) };
  }

  /** RNF-04: solo el Cliente dueño y el Vendedor; nunca en caché compartida. */
  @Get('pagos/:id/comprobante')
  async comprobante(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile> {
    const archivo = await this.pagos.comprobante(actor, id);
    respuesta.set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(archivo.contenido, {
      type: archivo.tipo,
      length: archivo.tamanioBytes,
      disposition: `inline; filename="comprobante-${archivo.idPago}.${EXTENSION_COMPROBANTE[archivo.tipo]}"`,
    });
  }

  /** RN-02 / CA-26 / CA-03: el Vendedor verificó los fondos en su cuenta. */
  @Post('pagos/:id/confirmar')
  @Roles('VENDEDOR')
  @HttpCode(HttpStatus.OK)
  async confirmar(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Body() cuerpo: ConfirmarPagoDto,
  ): Promise<{ pedido: RespuestaPedido; pago: RespuestaPago }> {
    const { pedido, pago } = await this.pagos.confirmar(actor, id, cuerpo.verificado);
    return aRespuestaPedidoConPago(pedido, pago, true);
  }

  /** D-191 / RN-17: el Vendedor acepta cobrar en efectivo al entregar → Confirmado. */
  @Post('pagos/:id/aceptar-efectivo')
  @Roles('VENDEDOR')
  @HttpCode(HttpStatus.OK)
  async aceptarEfectivo(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
  ): Promise<{ pedido: RespuestaPedido; pago: RespuestaPago }> {
    const { pedido, pago } = await this.pagos.aceptarEfectivo(actor, id);
    return aRespuestaPedidoConPago(pedido, pago, true);
  }

  /** D-191: el Vendedor recibió el efectivo; sin esto no se puede marcar Entregado. */
  @Post('pagos/:id/cobrar-efectivo')
  @Roles('VENDEDOR')
  @HttpCode(HttpStatus.OK)
  async cobrarEfectivo(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
  ): Promise<{ pedido: RespuestaPedido; pago: RespuestaPago }> {
    const { pedido, pago } = await this.pagos.cobrarEfectivo(actor, id);
    return aRespuestaPedidoConPago(pedido, pago, true);
  }

  /** D-189: pedidos cancelados con dinero por resolver (hasta 50). */
  @Get('vendedor/devoluciones')
  @Roles('VENDEDOR')
  async devoluciones(@UsuarioActual() actor: ActorAutenticado): Promise<{ elementos: RespuestaDevolucion[] }> {
    const pendientes = await this.pagos.devolucionesPendientes(actor);
    return { elementos: pendientes.map(({ pedido, pago }) => aRespuestaDevolucion(pedido, pago)) };
  }

  /** D-189 / PA-04: el Vendedor devolvió el dinero fuera de la app, o nunca llegó. */
  @Post('pagos/:id/devolucion')
  @Roles('VENDEDOR')
  @HttpCode(HttpStatus.OK)
  async resolverDevolucion(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Body() cuerpo: ResolverDevolucionDto,
  ): Promise<{ pedido: RespuestaPedido; pago: RespuestaPago }> {
    const { pedido, pago } = await this.pagos.resolverDevolucion(actor, id, cuerpo.resultado);
    return aRespuestaPedidoConPago(pedido, pago, true);
  }

  /** CA-26: sin evidencia o con inconsistencias; el Cliente puede reintentar (PA-05). */
  @Post('pagos/:id/rechazar')
  @Roles('VENDEDOR')
  @HttpCode(HttpStatus.OK)
  async rechazar(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Body() cuerpo: RechazarPagoDto,
  ): Promise<{ pedido: RespuestaPedido; pago: RespuestaPago }> {
    const { pedido, pago } = await this.pagos.rechazar(actor, id, cuerpo.motivo);
    return aRespuestaPedidoConPago(pedido, pago, true);
  }
}
