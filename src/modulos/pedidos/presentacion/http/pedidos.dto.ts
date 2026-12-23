import { Allow, IsIn, IsOptional } from 'class-validator';
import { PaginacionDto } from '../../../../compartido/presentacion/paginacion.dto.js';
import { ESTADOS_PEDIDO, type EstadoPedido } from '../../dominio/estado-pedido.js';

/**
 * Cuerpos de pedidos (contrato pedidos.md). Las reglas de cada campo las valida el dominio
 * (`validarLineas`, `validarIdCambio`…) y responden 400 `DATOS_INVALIDOS`; aquí solo se
 * declaran los campos permitidos.
 */
export class CrearPedidoDto {
  @Allow()
  idCambio: unknown;

  @Allow()
  creadoEnDispositivo: unknown;

  @Allow()
  nota?: unknown;

  /** D-184: `{ nombre, telefono, ciudad }` de quien recibe (opcional). */
  @Allow()
  destinatario?: unknown;

  /** D-195: `{ tipo, direccion, ubicacionPorWhatsapp, destino, transporte }` (opcional para apps anteriores). */
  @Allow()
  entrega?: unknown;

  @Allow()
  lineas: unknown;

  /** FID (D-99): usar el premio de fidelidad (opcional). */
  @Allow()
  usarPremio?: unknown;
}

export class ModificarPedidoDto {
  @Allow()
  idCambio: unknown;

  @Allow()
  lineas: unknown;
}

export class CancelarPedidoDto {
  @Allow()
  idCambio: unknown;

  @Allow()
  motivo?: unknown;
}

/** RF-PED-06: el estado lo valida el caso de uso (CONFIRMADO, PREPARADO o ENTREGADO). */
export class AvanzarPedidoDto {
  @Allow()
  estado: unknown;
}

export class ResolverRevisionDto {
  @Allow()
  nota: unknown;
}

/** D-197: `"4.50"`, o `null` para borrarlo. */
export class CostoEncomiendaDto {
  @Allow()
  costo: unknown;
}

/** D-185: uno o dos códigos (los valida el dominio). */
export class CambiarCodigosDto {
  @Allow()
  codigos: unknown;
}

export const MENSAJE_ESTADO = `El estado debe ser uno de: ${ESTADOS_PEDIDO.join(', ')}.`;
export const MENSAJE_BOOLEANO = 'Usa true o false.';

/** `GET /pedidos`: paginación y, para el Vendedor, filtros de estado y revisión. */
export class ListarPedidosDto extends PaginacionDto {
  @IsOptional()
  @IsIn([...ESTADOS_PEDIDO], { message: MENSAJE_ESTADO })
  estado?: EstadoPedido;

  @IsOptional()
  @IsIn(['true', 'false'], { message: MENSAJE_BOOLEANO })
  enRevision?: 'true' | 'false';
}

/** `GET /pedidos/conflictos`: por defecto, los no resueltos. */
export class ListarConflictosDto extends PaginacionDto {
  @IsOptional()
  @IsIn(['true', 'false'], { message: MENSAJE_BOOLEANO })
  resueltos?: 'true' | 'false';
}
