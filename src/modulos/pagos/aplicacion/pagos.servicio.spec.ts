import { expect, it } from 'vitest';
import { Dinero } from '../../../compartido/dominio/dinero.js';
import type { Pago } from '../dominio/pago.js';
import { PagosServicio } from './pagos.servicio.js';

const pago = (metodo: string, monto: string, efectivo: string | null = null): Pago =>
  ({ metodo, monto: Dinero.desdeTexto(monto), montoEfectivo: efectivo === null ? null : Dinero.desdeTexto(efectivo) }) as Pago;

it('D-200: reparte lo cobrado entre transferencia y efectivo, también el pago mixto', async () => {
  const servicio = new PagosServicio({
    confirmadosDe: () => Promise.resolve([pago('TRANSFERENCIA', '10.00'), pago('EFECTIVO', '4.00'), pago('MIXTO', '6.00', '2.50')]),
  });
  const { transferencia, efectivo } = await servicio.cobradoEn(['a']);
  expect([transferencia.aTexto(), efectivo.aTexto()]).toEqual(['16.00', '6.50']);
});
