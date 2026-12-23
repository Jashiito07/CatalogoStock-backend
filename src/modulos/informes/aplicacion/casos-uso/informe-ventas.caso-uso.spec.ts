import { describe, expect, it, vi } from 'vitest';
import { Dinero } from '../../../../compartido/dominio/dinero.js';
import type { PagosServicio } from '../../../pagos/index.js';
import { type LineaPedido, Pedido, type PedidosServicio } from '../../../pedidos/index.js';
import { aRespuestaInforme } from '../../presentacion/http/informes.controller.js';
import { InformeVentasCasoUso } from './informe-ventas.caso-uso.js';

const AHORA = new Date('2026-12-23T12:00:00Z');
const dinero = (texto: string) => Dinero.desdeTexto(texto);

const linea = (extra: Partial<LineaPedido>): LineaPedido => ({
  id: 'l', posicion: 0, tipo: 'INMEDIATA', productoId: 'p1', catalogoId: null, codigos: [], nombre: 'Labial',
  precioUnitario: dinero('10.00'), cantidad: 1, cantidadReservada: 1, senal: null, precioAnterior: null,
  porcentajePromocion: 0, marcaId: 'yanbal', ...extra,
});
const encargo = (codigo: string, nombre: string, extra: Partial<LineaPedido> = {}): LineaPedido =>
  linea({ tipo: 'ENCARGO', productoId: null, catalogoId: 'c13', codigos: [codigo], nombre, cantidadReservada: 0, ...extra });

const pedido = (id: string, lineas: LineaPedido[], extra: object = {}): Pedido =>
  Pedido.reconstituir({
    id, numero: 1, idCliente: 'c', idVendedor: 'v', estado: 'ENTREGADO', enRevision: false, nota: null,
    notaRevision: null, creadoEnDispositivo: AHORA, creadoEn: AHORA, actualizadoEn: AHORA, entregadoEn: AHORA,
    cancelacion: null, idPremioFidelidad: null, lineas, ...extra,
  });

const DELIVERY = {
  tipo: 'DELIVERY', direccion: 'Calle 1', ubicacionPorWhatsapp: false, destino: null, transporte: null,
  costo: dinero('1.50'), costoEncomienda: null,
};

function informe(deEsteMes: Pedido[], delAnterior: Pedido[] = [], primera: Date | null = new Date('2026-11-20T12:00:00Z')) {
  const entregadosEntre = vi.fn<PedidosServicio['entregadosEntre']>((_v, desde) =>
    Promise.resolve(desde.toISOString().startsWith('2026-12') ? deEsteMes : delAnterior),
  );
  const cobradoEn = vi.fn<PagosServicio['cobradoEn']>(() => Promise.resolve({ transferencia: dinero('20.00'), efectivo: dinero('5.00') }));
  const casoUso = new InformeVentasCasoUso(
    { entregadosEntre, primeraEntrega: () => Promise.resolve(primera) },
    { cobradoEn },
    { buscarPorIds: (ids) => Promise.resolve(ids.map((id) => ({ id, nombre: id.toUpperCase() })) as never) },
    { ahora: () => AHORA },
  );
  return { casoUso, entregadosEntre, cobradoEn };
}

const respuesta = async (...datos: Parameters<typeof informe>) =>
  aRespuestaInforme(await informe(...datos).casoUso.ejecutar('v', undefined));

describe('InformeVentasCasoUso (D-200)', () => {
  it('suma el mismo producto de varios pedidos, con su promoción descontada, y ordena por dinero', async () => {
    const r = await respuesta([
      pedido('a', [linea({ cantidad: 2, porcentajePromocion: 10 }), encargo('4683', 'Perfume', { precioUnitario: dinero('40.00') })]),
      pedido('b', [linea({ cantidad: 1, nombre: 'Labial Rojo' })]),
    ]);
    expect(r.productos).toEqual([
      { nombre: 'Perfume', codigos: ['4683'], marca: 'YANBAL', unidades: 1, importe: '40.00' },
      // 2 × 10 − 10 % de la segunda + 10; con el último nombre.
      { nombre: 'Labial Rojo', codigos: [], marca: 'YANBAL', unidades: 3, importe: '29.00' },
    ]);
    expect(r.resumen).toMatchObject({ pedidos: 2, unidades: 4, productos: '69.00', ventas: '69.00' });
  });

  it('el delivery va aparte y el premio de fidelidad se resta de las ventas', async () => {
    const r = await respuesta([pedido('a', [linea({})], { entrega: DELIVERY, idPremioFidelidad: 'premio' })]);
    expect(r.resumen).toEqual({ pedidos: 1, unidades: 1, productos: '10.00', premios: '3.50', ventas: '6.50', delivery: '1.50' });
    expect(r.entregas).toEqual([{ tipo: 'DELIVERY', pedidos: 1 }]);
  });

  it('lo vendido más el delivery es lo que pagó el cliente', async () => {
    const vendido = pedido('a', [linea({ cantidad: 3, porcentajePromocion: 10 })], { entrega: DELIVERY, idPremioFidelidad: 'x' });
    const r = await respuesta([vendido]);
    expect(dinero(r.resumen.ventas).sumar(dinero(r.resumen.delivery)).aTexto()).toBe(vendido.total.aTexto());
  });

  it('separa por marca; lo que no la tiene guardada sale sin marca', async () => {
    const r = await respuesta([
      pedido('a', [linea({}), encargo('1', 'Body', { marcaId: 'leonisa', cantidad: 2 }), encargo('2', 'Antiguo', { marcaId: null, precioUnitario: dinero('1.00') })]),
    ]);
    expect(r.marcas).toEqual([
      { marca: 'LEONISA', unidades: 2, importe: '20.00' },
      { marca: 'YANBAL', unidades: 1, importe: '10.00' },
      { marca: null, unidades: 1, importe: '1.00' },
    ]);
  });

  it('no mezcla un código que otra campaña usó para otro producto', async () => {
    const r = await respuesta([pedido('a', [encargo('4683', 'Perfume'), encargo('4683', 'Crema', { catalogoId: 'c14' })])]);
    expect(r.productos.map((p) => p.nombre)).toEqual(['Crema', 'Perfume']);
  });

  it('compara con el mes anterior y pregunta los pagos solo de los pedidos de este mes', async () => {
    const { casoUso, entregadosEntre, cobradoEn } = informe([pedido('a', [linea({})])], [pedido('z', [linea({ cantidad: 2 })])]);
    const r = aRespuestaInforme(await casoUso.ejecutar('v', '2026-12'));
    expect(r.anterior).toMatchObject({ mes: '2026-11', pedidos: 1, ventas: '20.00' });
    expect(entregadosEntre).toHaveBeenCalledWith('v', new Date('2026-12-01T05:00:00Z'), new Date('2027-01-01T05:00:00Z'));
    expect(cobradoEn).toHaveBeenCalledWith(['a']);
    expect(r).toMatchObject({ enCurso: true, primerMes: '2026-11', mesActual: '2026-12', cobrado: { transferencia: '20.00', efectivo: '5.00' } });
  });

  it('sin ventas todo queda en cero', async () => {
    const r = await respuesta([], [], null);
    expect(r).toMatchObject({ primerMes: '2026-12', productos: [], marcas: [], entregas: [], resumen: { pedidos: 0, ventas: '0.00' } });
  });
});
