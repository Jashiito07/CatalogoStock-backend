import { ValidateIf } from 'class-validator';
import { CumpleReglaDominio } from '../../../../../compartido/presentacion/regla-dominio.js';
import {
  MENSAJE_CODIGO_INVALIDO,
  MENSAJE_DESCRIPCION_CODIGO_INVALIDA,
  validarDescripcionCodigo,
  MENSAJE_NOMBRE_CODIGO_INVALIDO,
  MENSAJE_PRECIO_CODIGO_INVALIDO,
  MENSAJE_PRECIO_NORMAL_INVALIDO,
  validarCodigoCatalogo,
  validarNombreCodigo,
  validarPrecioCodigo,
} from '../../../dominio/codigo-catalogo.js';
import {
  MENSAJE_CAMBIOS_ZONA_INVALIDOS,
  validarCambiosZona,
} from '../../../aplicacion/casos-uso/ajustar-zonas-catalogo.caso-uso.js';
import {
  MENSAJE_MARCA_ID_INVALIDO,
  validarMarcaIdCatalogo,
} from '../../../dominio/catalogo.js';

const presente = (_objeto: unknown, valor: unknown): boolean => valor !== undefined;
const conValor = (_objeto: unknown, valor: unknown): boolean =>
  valor !== undefined && valor !== null;

/** Consulta de `GET /api/v1/catalogos/codigos/buscar` (D-91). */
export class BuscarCodigoDto {
  @CumpleReglaDominio(validarMarcaIdCatalogo, MENSAJE_MARCA_ID_INVALIDO)
  marcaId: string;

  @CumpleReglaDominio(validarCodigoCatalogo, MENSAJE_CODIGO_INVALIDO)
  codigo: string;
}

/**
 * Cuerpo parcial de `PATCH /api/v1/catalogos/{id}/codigos/{idCodigo}` (D-91). Precios
 * como texto decimal («39.00»), nunca número. `precioNormal: null` quita la oferta.
 */
export class CorregirCodigoDto {
  @ValidateIf(presente)
  @CumpleReglaDominio(validarNombreCodigo, MENSAJE_NOMBRE_CODIGO_INVALIDO)
  nombre?: string;

  @ValidateIf(presente)
  @CumpleReglaDominio(validarPrecioCodigo, MENSAJE_PRECIO_CODIGO_INVALIDO)
  precio?: string;

  @ValidateIf(conValor)
  @CumpleReglaDominio(
    (valor) => validarPrecioCodigo(valor, 'precioNormal'),
    MENSAJE_PRECIO_NORMAL_INVALIDO,
  )
  precioNormal?: string | null;

  /** D-153: descripción breve; `null` o vacía la quita. */
  @ValidateIf(conValor)
  @CumpleReglaDominio(validarDescripcionCodigo, MENSAJE_DESCRIPCION_CODIGO_INVALIDA)
  descripcion?: string | null;
}

/**
 * Cuerpo de `PATCH /api/v1/catalogos/{id}/zonas` (D-119, parte F): mueve o quita (`zona: null`)
 * los botones «Pedir» de la revista. La zona la valida el dominio.
 */
export class AjustarZonasDto {
  @CumpleReglaDominio(validarCambiosZona, MENSAJE_CAMBIOS_ZONA_INVALIDOS)
  cambios: unknown[];
}
