import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { MantenimientoBitacora } from '../../../auditoria/index.js';
import { limitesRetencion } from '../../dominio/retencion.js';
import type { CodigoRecuperacionRepositorio } from '../puertos/codigo-recuperacion.repositorio.js';
import type { SesionRepositorio } from '../puertos/sesion.repositorio.js';

export interface ResultadoPurga {
  sesiones: number;
  codigos: number;
  correosIntentados: number;
}

/**
 * Purga diaria (D-68, S-12): borra lo que ya cumplió su plazo de retención.
 * Solo cantidades en el resultado: nunca datos personales.
 */
export class PurgarDatosVencidosCasoUso {
  constructor(
    private readonly sesiones: SesionRepositorio,
    private readonly codigos: CodigoRecuperacionRepositorio,
    private readonly bitacora: MantenimientoBitacora,
    private readonly reloj: Reloj,
  ) {}

  async ejecutar(): Promise<ResultadoPurga> {
    const limites = limitesRetencion(this.reloj.ahora());
    const sesiones = await this.sesiones.eliminarAntiguas(limites.sesiones);
    const codigos = await this.codigos.eliminarAntiguos(limites.codigos);
    const correosIntentados = await this.bitacora.purgarCorreosIntentados(
      limites.correosIntentados,
    );
    return { sesiones, codigos, correosIntentados };
  }
}
