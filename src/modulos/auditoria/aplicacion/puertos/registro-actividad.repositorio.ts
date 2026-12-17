import type { Paginacion } from '../../../../compartido/dominio/paginacion.js';
import type { AccionAuditoria } from '../../dominio/catalogo-auditoria.js';
import type { FiltrosBitacora } from '../../dominio/filtros-bitacora.js';
import type { RegistroActividad } from '../../dominio/registro-actividad.js';

export interface ResultadoConsultaBitacora {
  registros: RegistroActividad[];
  total: number;
}

/**
 * Puerto de persistencia de la bitácora (tabla `auditoria`). Inserta y
 * consulta; los registros no se editan ni se borran, con dos excepciones de
 * privacidad: anonimizar el correo de una cuenta eliminada (D-67) y la purga
 * de los registros con correo intentado (D-68).
 */
export interface RegistroActividadRepositorio {
  /** Inserta el registro dentro de la transacción en curso, si la hay. */
  guardar(registro: RegistroActividad): Promise<void>;

  /**
   * Inserta el registro **fuera** de la transacción en curso, si la hay
   * (ingresos fallidos y accesos denegados).
   */
  guardarFueraDeTransaccion(registro: RegistroActividad): Promise<void>;

  /**
   * D-67: reemplaza `detalle.correo` cuando es igual a `correo` (ya
   * normalizado), dentro de la transacción en curso. Devuelve cuántas filas cambió.
   */
  reemplazarCorreo(correo: string, reemplazo: string): Promise<number>;

  /**
   * D-68: borra los registros de esas acciones con `fecha` anterior a
   * `antesDe`. Devuelve cuántos borró.
   */
  eliminarAnteriores(
    acciones: readonly AccionAuditoria[],
    antesDe: Date,
  ): Promise<number>;

  /** Página de registros por `fecha` descendente (lo más reciente primero). */
  consultar(
    filtros: FiltrosBitacora,
    paginacion: Paginacion,
  ): Promise<ResultadoConsultaBitacora>;
}

export const REGISTRO_ACTIVIDAD_REPOSITORIO = Symbol(
  'REGISTRO_ACTIVIDAD_REPOSITORIO',
);
