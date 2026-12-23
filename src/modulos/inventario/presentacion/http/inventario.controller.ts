import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Put,
  Query,
} from '@nestjs/common';
import { idUuid } from '../../../../compartido/presentacion/id-uuid.js';
import { paginacionDe } from '../../../../compartido/presentacion/paginacion.dto.js';
import { validarBusqueda } from '../../../productos/validaciones.js';
import {
  type ActorAutenticado,
  Roles,
  UsuarioActual,
} from '../../../usuarios/index.js';
import { AjustarStockCasoUso } from '../../aplicacion/casos-uso/ajustar-stock.caso-uso.js';
import {
  ConsultarDisponibilidadCasoUso,
  type EstadoProductoPublico,
  validarIdsDisponibilidad,
} from '../../aplicacion/casos-uso/consultar-disponibilidad.caso-uso.js';
import { ListarInventarioCasoUso } from '../../aplicacion/casos-uso/listar-inventario.caso-uso.js';
import { ListarMovimientosCasoUso } from '../../aplicacion/casos-uso/listar-movimientos.caso-uso.js';
import { ProgramarReposicionCasoUso } from '../../aplicacion/casos-uso/programar-reposicion.caso-uso.js';
import type { EstadoInventario } from '../../dominio/existencia.js';
import {
  AjustarStockDto,
  ConsultaInventarioDto,
  ConsultaMovimientosDto,
  ProgramarReposicionDto,
} from './dto/inventario.dto.js';
import {
  aRespuestaExistencia,
  aRespuestaListaInventario,
  aRespuestaListaMovimientos,
  type RespuestaExistencia,
  type RespuestaListaInventario,
  type RespuestaListaMovimientos,
} from './respuestas.js';

/**
 * Rutas del inventario (RF-INV-01 a RF-INV-05; contrato de inventario). Todas
 * son solo del Vendedor (`@Roles('VENDEDOR')`: un Cliente recibe 403 y queda
 * `ACCESO_DENEGADO`, CA-02), salvo `GET /inventario/disponibilidad` (D-88).
 */
@Controller('inventario')
export class InventarioController {
  constructor(
    @Inject(ListarInventarioCasoUso)
    private readonly listarInventario: ListarInventarioCasoUso,
    @Inject(AjustarStockCasoUso)
    private readonly ajustarStock: AjustarStockCasoUso,
    @Inject(ProgramarReposicionCasoUso)
    private readonly programarReposicion: ProgramarReposicionCasoUso,
    @Inject(ListarMovimientosCasoUso)
    private readonly listarMovimientos: ListarMovimientosCasoUso,
    @Inject(ConsultarDisponibilidadCasoUso)
    private readonly consultarDisponibilidad: ConsultarDisponibilidadCasoUso,
  ) {}

  /**
   * GET /api/v1/inventario/disponibilidad?ids=… — Cliente o Vendedor (D-88;
   * contrato carrito.md). Estado y fecha de reposición de los productos del
   * carrito; nunca el stock ni el precio. Va antes de las rutas `:idProducto`.
   */
  @Get('disponibilidad')
  async disponibilidad(
    @Query('ids') ids: unknown,
  ): Promise<{ elementos: EstadoProductoPublico[] }> {
    return {
      elementos: await this.consultarDisponibilidad.ejecutar(
        validarIdsDisponibilidad(ids),
      ),
    };
  }

  /** GET /api/v1/inventario — Vendedor (RF-INV-01, RF-INV-03). */
  @Get()
  @Roles('VENDEDOR')
  async listar(
    @UsuarioActual() actor: ActorAutenticado,
    @Query() consulta: ConsultaInventarioDto,
  ): Promise<RespuestaListaInventario> {
    const resultado = await this.listarInventario.ejecutar({
      idVendedor: actor.id,
      marcaId: consulta.marcaId,
      clave:
        consulta.busqueda === undefined
          ? undefined
          : validarBusqueda(consulta.busqueda),
      estado: consulta.estado as EstadoInventario | undefined,
      paginacion: paginacionDe(consulta),
    });
    return aRespuestaListaInventario(resultado);
  }

  /** PUT /api/v1/inventario/{idProducto} — Vendedor (RF-INV-01, RF-INV-02, CA-07, CA-08). */
  @Put(':idProducto')
  @Roles('VENDEDOR')
  async ajustar(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('idProducto', idUuid) idProducto: string,
    @Body() cuerpo: AjustarStockDto,
  ): Promise<RespuestaExistencia> {
    const vista = await this.ajustarStock.ejecutar({
      idVendedor: actor.id,
      idProducto,
      cantidad: cuerpo.cantidad,
      cantidadVista: cuerpo.cantidadVista,
      motivo: cuerpo.motivo,
      nota: cuerpo.nota,
    });
    return aRespuestaExistencia(vista);
  }

  /** PATCH /api/v1/inventario/{idProducto}/reposicion — Vendedor (RF-INV-04). */
  @Patch(':idProducto/reposicion')
  @Roles('VENDEDOR')
  async reposicion(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('idProducto', idUuid) idProducto: string,
    @Body() cuerpo: ProgramarReposicionDto,
  ): Promise<RespuestaExistencia> {
    const vista = await this.programarReposicion.ejecutar({
      idVendedor: actor.id,
      idProducto,
      pendiente: cuerpo.pendiente,
      fecha: cuerpo.fecha,
    });
    return aRespuestaExistencia(vista);
  }

  /** GET /api/v1/inventario/{idProducto}/movimientos — Vendedor (RF-INV-05, CA-08). */
  @Get(':idProducto/movimientos')
  @Roles('VENDEDOR')
  async movimientos(
    @UsuarioActual() actor: ActorAutenticado,
    @Param('idProducto', idUuid) idProducto: string,
    @Query() consulta: ConsultaMovimientosDto,
  ): Promise<RespuestaListaMovimientos> {
    const pagina = await this.listarMovimientos.ejecutar({
      idVendedor: actor.id,
      idProducto,
      paginacion: paginacionDe(consulta),
    });
    return aRespuestaListaMovimientos(pagina);
  }
}
