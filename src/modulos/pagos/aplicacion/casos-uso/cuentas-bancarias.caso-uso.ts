import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import { type CuentaBancaria, validarCuentas } from '../../dominio/cuenta-bancaria.js';
import type { CuentasBancariasRepositorio } from '../puertos/pagos.puertos.js';

/** RF-PAG-02 / D-120: el Vendedor registra hasta 3 cuentas para recibir transferencias. */
export class CuentasBancariasCasoUso {
  constructor(
    private readonly cuentas: CuentasBancariasRepositorio,
    private readonly generadorId: GeneradorId,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  listar(idVendedor: string): Promise<CuentaBancaria[]> {
    return this.cuentas.listar(idVendedor);
  }

  /** Reemplaza la lista completa. La bitácora guarda solo cuántas hay (sin números ni bancos). */
  guardar(idVendedor: string, entrada: unknown): Promise<CuentaBancaria[]> {
    const datos = validarCuentas(entrada);
    const nuevas: CuentaBancaria[] = datos.map((cuenta, orden) => ({
      ...cuenta,
      id: this.generadorId.generar(),
      idVendedor,
      orden,
    }));
    return this.unidadTrabajo.ejecutar(async () => {
      await this.cuentas.reemplazar(idVendedor, nuevas);
      await this.auditoria.registrar({
        accion: 'PERFIL_VENDEDOR_ACTUALIZADO',
        idUsuario: idVendedor,
        entidad: 'USUARIO',
        idEntidad: idVendedor,
        detalle: { campos: ['cuentas'], cuentas: nuevas.length },
      });
      return nuevas;
    });
  }
}
