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
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { idUuid } from '../../../../compartido/presentacion/id-uuid.js';
import { paginacionDe } from '../../../../compartido/presentacion/paginacion.dto.js';
import { type ActorAutenticado, Roles, UsuarioActual } from '../../../usuarios/index.js';
import { CambiarPedidoCasoUso } from '../../aplicacion/casos-uso/cambiar-pedido.caso-uso.js';
import {
  ConsultarPedidosCasoUso,
  ListarConflictosCasoUso,
} from '../../aplicacion/casos-uso/consultar-pedidos.caso-uso.js';
import { CrearPedidoCasoUso } from '../../aplicacion/casos-uso/crear-pedido.caso-uso.js';
import { ResolverLineaSinPrecioCasoUso } from '../../aplicacion/casos-uso/resolver-linea-sin-precio.caso-uso.js';
import {
  AvanzarPedidoDto,
  CambiarCodigosDto,
  CancelarPedidoDto,
  CostoEncomiendaDto,
  CrearPedidoDto,
  ListarConflictosDto,
  ListarPedidosDto,
  ModificarPedidoDto,
  ResolverRevisionDto,
} from './pedidos.dto.js';
import {
  aLinea,
  aRespuestaConCliente,
  aRespuestaConflictos,
  aRespuestaLista,
  aRespuestaPedido,
  type RespuestaLinea,
  type RespuestaListaPedidos,
  type RespuestaPedido,
} from './respuestas.js';

/**
 * Pedidos (F6; contrato pedidos.md). Crear y modificar son del Cliente; resolver la revisión y
 * ver los conflictos, del Vendedor; consultar y cancelar, de los dos (cada uno lo suyo, CA-19).
 */
@Controller('pedidos')
export class PedidosController {
  constructor(
    @Inject(CrearPedidoCasoUso) private readonly crearPedido: CrearPedidoCasoUso,
    @Inject(ConsultarPedidosCasoUso) private readonly consultar: ConsultarPedidosCasoUso,
    @Inject(CambiarPedidoCasoUso) private readonly cambiar: CambiarPedidoCasoUso,
    @Inject(ResolverLineaSinPrecioCasoUso) private readonly lineaSinPrecio: ResolverLineaSinPrecioCasoUso,
    @Inject(ListarConflictosCasoUso) private readonly listarConflictos: ListarConflictosCasoUso,
  ) {}

  /** RF-PED-01: 201 al crear; 200 con el mismo pedido si el `idCambio` ya se procesó (RNF-07). */
  @Post()
  @Roles('CLIENTE')
  async crear(
    @UsuarioActual() actor: ActorAutenticado,
    @Body() cuerpo: CrearPedidoDto,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaPedido> {
    const { pedido, creado } = await this.crearPedido.ejecutar({
      idCliente: actor.id,
      idCambio: cuerpo.idCambio,
      creadoEnDispositivo: cuerpo.creadoEnDispositivo,
      nota: cuerpo.nota,
      destinatario: cuerpo.destinatario,
      entrega: cuerpo.entrega,
      lineas: cuerpo.lineas,
      usarPremio: cuerpo.usarPremio,
    });
    respuesta.status(creado ? HttpStatus.CREATED : HttpStatus.OK);
    return aRespuestaPedido(pedido);
  }

  @Get()
  async listar(
    @UsuarioActual() actor: ActorAutenticado,
    @Query() consulta: ListarPedidosDto,
  ): Promise<RespuestaListaPedidos> {
    const pagina = await this.consultar.listar(
      actor,
      {
        estado: consulta.estado,
        enRevision: consulta.enRevision === undefined ? undefined : consulta.enRevision === 'true',
      },
      paginacionDe(consulta),
    );
    return aRespuestaLista(pagina, actor.rol === 'VENDEDOR');
  }

  /** RF-SIN-06: conflictos de los pedidos del Vendedor. */
  @Get('conflictos')
  @Roles('VENDEDOR')
  async conflictos(@UsuarioActual() actor: ActorAutenticado, @Query() consulta: ListarConflictosDto) {
    return aRespuestaConflictos(
      await this.listarConflictos.ejecutar(actor.id, consulta.resueltos === 'true', paginacionDe(consulta)),
    );
  }

  @Get(':id')
  async obtener(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
  ): Promise<RespuestaPedido> {
    return aRespuestaConCliente(await this.consultar.obtener(actor, id), actor.rol === 'VENDEDOR');
  }

  /** RF-PED-03 / D-116. */
  @Patch(':id')
  @Roles('CLIENTE')
  async modificar(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Body() cuerpo: ModificarPedidoDto,
  ): Promise<RespuestaPedido> {
    return aRespuestaPedido(await this.cambiar.modificar(actor, id, cuerpo.idCambio, cuerpo.lineas));
  }

  /** RF-PED-07 / D-115. */
  @Post(':id/cancelar')
  @HttpCode(HttpStatus.OK)
  async cancelar(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Body() cuerpo: CancelarPedidoDto,
  ): Promise<RespuestaPedido> {
    return aRespuestaPedido(await this.cambiar.cancelar(actor, id, cuerpo.idCambio, cuerpo.motivo));
  }

  /** RF-PED-06 / CA-21: Pago confirmado → Confirmado → Preparado → Entregado (contrato pagos.md). */
  @Post(':id/avanzar')
  @Roles('VENDEDOR')
  @HttpCode(HttpStatus.OK)
  async avanzar(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Body() cuerpo: AvanzarPedidoDto,
  ): Promise<RespuestaPedido> {
    return aRespuestaPedido(await this.cambiar.avanzar(actor, id, cuerpo.estado));
  }

  /** RF-PED-08. */
  @Post(':id/revision')
  @Roles('VENDEDOR')
  @HttpCode(HttpStatus.OK)
  async resolverRevision(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Body() cuerpo: ResolverRevisionDto,
  ): Promise<RespuestaPedido> {
    return aRespuestaPedido(await this.cambiar.resolverRevision(actor, id, cuerpo.nota));
  }

  /** D-197: lo que cuesta la encomienda, aparte del total. */
  @Put(':id/costo-encomienda')
  @Roles('VENDEDOR')
  async costoEncomienda(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Body() cuerpo: CostoEncomiendaDto,
  ): Promise<RespuestaPedido> {
    return aRespuestaPedido(await this.cambiar.anotarCostoEncomienda(actor, id, cuerpo.costo));
  }

  /** D-185: cómo quedaría un producto sin precio con otros códigos; no guarda nada. */
  @Post(':id/lineas/:idLinea/consulta')
  @Roles('VENDEDOR')
  @HttpCode(HttpStatus.OK)
  async consultarCambio(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Param('idLinea', idUuid) idLinea: string,
    @Body() cuerpo: CambiarCodigosDto,
  ): Promise<RespuestaLinea> {
    return aLinea(await this.lineaSinPrecio.consultar(actor, id, idLinea, cuerpo.codigos));
  }

  /** D-185: cambia un producto sin precio por otro del catálogo vigente. */
  @Put(':id/lineas/:idLinea')
  @Roles('VENDEDOR')
  async cambiarLinea(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Param('idLinea', idUuid) idLinea: string,
    @Body() cuerpo: CambiarCodigosDto,
  ): Promise<RespuestaPedido> {
    return aRespuestaPedido(await this.lineaSinPrecio.cambiar(actor, id, idLinea, cuerpo.codigos));
  }

  /** D-185: quita un producto sin precio. */
  @Delete(':id/lineas/:idLinea')
  @Roles('VENDEDOR')
  async quitarLinea(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('id', idUuid) id: string,
    @Param('idLinea', idUuid) idLinea: string,
  ): Promise<RespuestaPedido> {
    return aRespuestaPedido(await this.lineaSinPrecio.quitar(actor, id, idLinea));
  }
}
