import {
  ACCIONES_CON_CORREO_INTENTADO,
  normalizarCorreoIntentado,
} from '../../dominio/detalle-auditoria.js';
import type { MantenimientoBitacora } from '../mantenimiento-bitacora.js';
import type { RegistroActividadRepositorio } from '../puertos/registro-actividad.repositorio.js';

/**
 * Privacidad de la bitácora (D-67, D-68). El correo se normaliza igual que al
 * registrarlo (D-20), para que coincida con lo guardado.
 */
export class MantenerBitacoraCasoUso implements MantenimientoBitacora {
  constructor(private readonly registros: RegistroActividadRepositorio) {}

  anonimizarCorreo(correo: string, reemplazo: string): Promise<number> {
    const normalizado = normalizarCorreoIntentado(correo);
    if (normalizado.length === 0) {
      return Promise.resolve(0);
    }
    return this.registros.reemplazarCorreo(normalizado, reemplazo);
  }

  purgarCorreosIntentados(antesDe: Date): Promise<number> {
    return this.registros.eliminarAnteriores(
      ACCIONES_CON_CORREO_INTENTADO,
      antesDe,
    );
  }
}
