/**
 * API interna de privacidad de la bitácora (D-67, D-68). La usan los demás
 * módulos del backend; no es HTTP.
 */
export interface MantenimientoBitacora {
  /**
   * D-67: al eliminar una cuenta, reemplaza su correo en el detalle de los
   * registros (p. ej. ingresos fallidos) por `reemplazo`. Se llama **dentro de
   * la misma transacción** que la eliminación. Devuelve cuántos registros cambió.
   */
  anonimizarCorreo(correo: string, reemplazo: string): Promise<number>;

  /**
   * D-68: borra los registros que guardan un correo intentado (ingresos y
   * solicitudes de código) con fecha anterior a `antesDe`. Devuelve cuántos borró.
   */
  purgarCorreosIntentados(antesDe: Date): Promise<number>;
}

export const MANTENIMIENTO_BITACORA = Symbol('MANTENIMIENTO_BITACORA');
