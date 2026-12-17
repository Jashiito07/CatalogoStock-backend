import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { MantenimientoBitacora } from '../../../auditoria/index.js';
import { limitesRetencion } from '../../dominio/retencion.js';
import type { EliminadorCuenta } from '../eliminador-cuenta.js';
import type { CodigoRecuperacionRepositorio } from '../puertos/codigo-recuperacion.repositorio.js';
import type { UsuarioRepositorio } from '../puertos/usuario.repositorio.js';
import type { SesionRepositorio } from '../puertos/sesion.repositorio.js';

export interface ResultadoPurga {
  /** D-73: cuentas eliminadas porque no verificaron el correo a tiempo. */
  cuentasSinVerificar: number;
  sesiones: number;
  codigos: number;
  correosIntentados: number;
}

/**
 * Purga diaria (D-68, S-12): borra lo que ya cumplió su plazo de retención.
 * Antes, elimina (anonimiza) las cuentas de Cliente que no verificaron su
 * correo dentro de su plazo (D-73), una por una y con su propia transacción.
 * Solo cantidades en el resultado: nunca datos personales.
 */
export class PurgarDatosVencidosCasoUso {
  constructor(
    private readonly sesiones: SesionRepositorio,
    private readonly codigos: CodigoRecuperacionRepositorio,
    private readonly bitacora: MantenimientoBitacora,
    private readonly reloj: Reloj,
    private readonly usuarios: UsuarioRepositorio,
    private readonly eliminador: EliminadorCuenta,
  ) {}

  async ejecutar(): Promise<ResultadoPurga> {
    const ahora = this.reloj.ahora();
    let cuentasSinVerificar = 0;
    for (const usuario of await this.usuarios.buscarConVerificacionVencida(
      ahora,
    )) {
      if (await this.eliminador.eliminar(usuario, 'VENCIMIENTO')) {
        cuentasSinVerificar += 1;
      }
    }
    const limites = limitesRetencion(ahora);
    const sesiones = await this.sesiones.eliminarAntiguas(limites.sesiones);
    const codigos = await this.codigos.eliminarAntiguos(limites.codigos);
    const correosIntentados = await this.bitacora.purgarCorreosIntentados(
      limites.correosIntentados,
    );
    return { cuentasSinVerificar, sesiones, codigos, correosIntentados };
  }
}
