import { Dinero } from '../../../compartido/dominio/dinero.js';
import type { PagoRepositorio } from './puertos/pagos.puertos.js';

export interface CobroPedido {
  readonly transferencia: Dinero;
  readonly efectivo: Dinero;
}

/** Servicio público de `pagos` (D-200). Nadie más lee la tabla `pagos`. */
export class PagosServicio {
  constructor(private readonly pagos: Pick<PagoRepositorio, 'confirmadosDe'>) {}

  /** Lo cobrado en esos pedidos según sus pagos confirmados; el pago mixto se reparte entre los dos (D-196). */
  async cobradoEn(idsPedido: readonly string[]): Promise<CobroPedido> {
    let transferencia = Dinero.CERO;
    let efectivo = Dinero.CERO;
    for (const pago of await this.pagos.confirmadosDe(idsPedido)) {
      if (pago.metodo === 'EFECTIVO') {
        efectivo = efectivo.sumar(pago.monto);
        continue;
      }
      transferencia = transferencia.sumar(pago.monto);
      efectivo = efectivo.sumar(pago.montoEfectivo ?? Dinero.CERO);
    }
    return { transferencia, efectivo };
  }
}
