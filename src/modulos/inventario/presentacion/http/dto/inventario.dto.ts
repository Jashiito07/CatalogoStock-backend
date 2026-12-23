import { IsIn, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { PaginacionDto } from '../../../../../compartido/presentacion/paginacion.dto.js';
import { CumpleReglaDominio } from '../../../../../compartido/presentacion/regla-dominio.js';
import {
  MENSAJE_BUSQUEDA_INVALIDA,
  validarBusqueda,
} from '../../../../productos/validaciones.js';
import {
  ESTADOS_INVENTARIO,
  MENSAJE_CANTIDAD_INVALIDA,
  MENSAJE_MOTIVO_INVALIDO,
  MENSAJE_PENDIENTE_INVALIDO,
  validarCantidad,
  validarCantidadVista,
  validarMotivo,
} from '../../../dominio/existencia.js';

const presente = (_objeto: unknown, valor: unknown): boolean =>
  valor !== undefined;

export const MENSAJE_ESTADO_INVALIDO =
  'El estado debe ser SIN_REGISTRAR, DISPONIBLE, AGOTADO o PENDIENTE_REPOSICION.';
export const MENSAJE_MARCA_INVALIDA =
  'La marca debe indicarse con su identificador (UUID).';

/** Parámetros de `GET /api/v1/inventario` (contrato de inventario). */
export class ConsultaInventarioDto extends PaginacionDto {
  @ValidateIf(presente)
  @CumpleReglaDominio(validarBusqueda, MENSAJE_BUSQUEDA_INVALIDA)
  busqueda?: string;

  @IsOptional()
  @IsUUID(undefined, { message: MENSAJE_MARCA_INVALIDA })
  marcaId?: string;

  @IsOptional()
  @IsIn(ESTADOS_INVENTARIO, { message: MENSAJE_ESTADO_INVALIDO })
  estado?: string;
}

/**
 * Cuerpo de `PUT /api/v1/inventario/{idProducto}`. La nota (obligatoria con
 * `OTRO`, D-76) se valida en el dominio, que conoce el motivo.
 */
export class AjustarStockDto {
  @CumpleReglaDominio(validarCantidad, MENSAJE_CANTIDAD_INVALIDA)
  cantidad: number;

  /** PAN-01: la que veía el Vendedor (`null`: sin registrar). */
  @IsOptional()
  @CumpleReglaDominio(validarCantidadVista, MENSAJE_CANTIDAD_INVALIDA)
  cantidadVista?: number | null;

  @CumpleReglaDominio(validarMotivo, MENSAJE_MOTIVO_INVALIDO)
  motivo: string;

  @IsOptional()
  nota?: unknown;
}

/** Cuerpo de `PATCH /api/v1/inventario/{idProducto}/reposicion`. */
export class ProgramarReposicionDto {
  @CumpleReglaDominio((valor: unknown) => {
    if (typeof valor !== 'boolean') {
      throw new TypeError();
    }
  }, MENSAJE_PENDIENTE_INVALIDO)
  pendiente: boolean;

  @IsOptional()
  fecha?: unknown;
}

/** Parámetros de `GET /api/v1/inventario/{idProducto}/movimientos`: solo paginación. */
export class ConsultaMovimientosDto extends PaginacionDto {}
