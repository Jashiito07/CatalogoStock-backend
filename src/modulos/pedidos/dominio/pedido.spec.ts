import { describe, expect, it } from 'vitest';
import { Dinero } from '../../../compartido/dominio/dinero.js';
import {
  type LineaPedido,
  MENSAJE_CAMBIOS,
  MENSAJE_FECHA_DISPOSITIVO,
  MENSAJE_ID_CAMBIO,
  MENSAJE_LINEA,
  MENSAJE_LINEAS,
  MENSAJE_NOTA,
  MENSAJE_NOTA_REVISION,
  numeroLegible,
  Pedido,
  validarCambiosLineas,
  validarFechaDispositivo,
  validarIdCambio,
  validarLineas,
  validarNota,
  validarNotaRevision,
} from './pedido.js';

const UUID = '6f1c8e2a-1b2c-4d3e-8f90-0a1b2c3d4e5f';
const OTRO = '7a2d9f3b-2c3d-4e4f-9a01-1b2c3d4e5f60';
const AHORA = new Date('2026-12-07T15:00:00.000Z');

function linea(parcial: Partial<LineaPedido> = {}): LineaPedido {
  return {
    id: UUID,
    posicion: 0,
    tipo: 'INMEDIATA',
    productoId: OTRO,
    catalogoId: null,
    codigos: [],
    nombre: 'Crema hidratante',
    precioUnitario: Dinero.desdeTexto('12.50'),
    cantidad: 2,
    cantidadReservada: 2,
    senal: null,
    precioAnterior: null,
    ...parcial,
  };
}

function recibido(lineas: LineaPedido[] = [linea()]): Pedido {
  return Pedido.recibir({
    id: UUID,
    numero: 7,
    idCliente: 'cliente',
    idVendedor: 'vendedor',
    nota: null,
    creadoEnDispositivo: AHORA,
    creadoEn: AHORA,
    lineas,
  });
}

describe('Pedido (F6, contrato pedidos.md)', () => {
  describe('validación de lo que envía el celular', () => {
    it('idCambio UUID; fecha del celular (si viene del futuro se usa la del servidor)', () => {
      expect(validarIdCambio(UUID.toUpperCase())).toBe(UUID);
      expect(() => validarIdCambio('abc')).toThrow(MENSAJE_ID_CAMBIO);
      expect(validarFechaDispositivo('2026-12-07T10:00:00.000Z', AHORA).toISOString()).toBe('2026-12-07T10:00:00.000Z');
      expect(validarFechaDispositivo('2027-01-01T00:00:00.000Z', AHORA)).toBe(AHORA);
      expect(() => validarFechaDispositivo('ayer', AHORA)).toThrow(MENSAJE_FECHA_DISPOSITIVO);
    });

    it('D-117: nota opcional hasta 300; la nota de revisión exige de 3 a 300', () => {
      expect(validarNota(undefined)).toBeNull();
      expect(validarNota('  Lo   recojo el viernes ')).toBe('Lo recojo el viernes');
      expect(validarNota('   ')).toBeNull();
      expect(() => validarNota('x'.repeat(301))).toThrow(MENSAJE_NOTA);
      expect(() => validarNotaRevision('ok')).toThrow(MENSAJE_NOTA_REVISION);
      expect(validarNotaRevision('Llega el 20 de diciembre')).toBe('Llega el 20 de diciembre');
    });

    it('líneas: inmediata o por encargo (1 o 2 códigos), cantidad 1 a 99, precio visto; sin repetidas', () => {
      const lineas = validarLineas([
        { tipo: 'INMEDIATA', productoId: UUID, cantidad: 2, precioVisto: '12.50' },
        { tipo: 'ENCARGO', catalogoId: OTRO, codigos: [' 46 83', '5104'], cantidad: 1, precioVisto: '19.50' },
      ]);
      expect(lineas[1]).toMatchObject({ tipo: 'ENCARGO', codigos: ['4683', '5104'] });
      expect(() => validarLineas([])).toThrow(MENSAJE_LINEAS);
      expect(() => validarLineas([{ tipo: 'INMEDIATA', productoId: UUID, cantidad: 100, precioVisto: '1.00' }])).toThrow(MENSAJE_LINEA);
      expect(() => validarLineas([{ tipo: 'INMEDIATA', productoId: UUID, cantidad: 1, precioVisto: 1 }])).toThrow(MENSAJE_LINEA);
      expect(() =>
        validarLineas([{ tipo: 'ENCARGO', catalogoId: OTRO, codigos: ['1', '2', '3'], cantidad: 1, precioVisto: '1.00' }]),
      ).toThrow(MENSAJE_LINEA);
      expect(() =>
        validarLineas([
          { tipo: 'ENCARGO', catalogoId: OTRO, codigos: ['4683', '5104'], cantidad: 1, precioVisto: '19.50' },
          { tipo: 'ENCARGO', catalogoId: OTRO, codigos: ['5104', '4683'], cantidad: 2, precioVisto: '19.50' },
        ]),
      ).toThrow('repetido');
    });

    it('D-116: cambios de cantidad de 0 a 99, sin repetir líneas', () => {
      expect(validarCambiosLineas([{ id: UUID, cantidad: 0 }])).toEqual([{ id: UUID, cantidad: 0 }]);
      expect(() => validarCambiosLineas([{ id: UUID, cantidad: -1 }])).toThrow(MENSAJE_CAMBIOS);
      expect(() => validarCambiosLineas([{ id: UUID, cantidad: 1 }, { id: UUID, cantidad: 2 }])).toThrow(MENSAJE_CAMBIOS);
    });
  });

  it('se recibe en RECIBIDO; queda en revisión si una línea tiene señal (PA-03, D-113)', () => {
    expect(recibido()).toMatchObject({ estado: 'RECIBIDO', enRevision: false });
    expect(recibido([linea({ cantidadReservada: 1, senal: 'SIN_STOCK' })]).enRevision).toBe(true);
    expect(numeroLegible(7)).toBe('P-000007');
  });

  it('D-95: subtotal de cada sección; una línea sin precio (código no vigente) no suma', () => {
    const pedido = recibido([
      linea(),
      linea({
        id: OTRO,
        posicion: 1,
        tipo: 'ENCARGO',
        productoId: null,
        catalogoId: OTRO,
        codigos: ['2037'],
        precioUnitario: Dinero.desdeTexto('39.00'),
        cantidad: 1,
        cantidadReservada: 0,
      }),
      linea({ id: 'x', posicion: 2, tipo: 'ENCARGO', productoId: null, catalogoId: OTRO, codigos: ['9'], precioUnitario: null, cantidadReservada: 0, senal: 'CODIGO_NO_VIGENTE' }),
    ]);
    expect(pedido.subtotalInmediata.aTexto()).toBe('25.00');
    expect(pedido.subtotalEncargo.aTexto()).toBe('39.00');
    expect(pedido.total.aTexto()).toBe('64.00');
  });

  it('D-115: cancelar guarda quién y por qué; Cancelado no se vuelve a cancelar', () => {
    const cancelado = recibido().cancelar('CLIENTE', 'Ya no lo necesito', AHORA);
    expect(cancelado).toMatchObject({ estado: 'CANCELADO', cancelacion: { por: 'CLIENTE', motivo: 'Ya no lo necesito' } });
    expect(() => cancelado.cancelar('VENDEDOR', null, AHORA)).toThrow('no puede pasar');
  });

  it('PA-06: se modifica en Recibido; Cancelado no se modifica (409 PEDIDO_NO_MODIFICABLE)', () => {
    expect(() => recibido().exigirModificable()).not.toThrow();
    expect(() => recibido().cancelar('CLIENTE', null, AHORA).exigirModificable()).toThrow('ya no se puede modificar');
  });

  it('RF-PED-08: resolver la revisión quita la marca y guarda la propuesta', () => {
    const enRevision = recibido([linea({ cantidadReservada: 0, senal: 'SIN_STOCK' })]);
    const resuelto = enRevision.resolverRevision('Te ofrezco el tono 2', AHORA);
    expect(resuelto).toMatchObject({ enRevision: false, notaRevision: 'Te ofrezco el tono 2' });
    expect(() => resuelto.resolverRevision('otra', AHORA)).toThrow('no está en revisión');
  });

  it('F7 / CA-21: transiciona solo por la tabla del DERCA, sin saltar estados', () => {
    const pendiente = recibido().transicionar('PENDIENTE_PAGO', 'CLIENTE', AHORA);
    expect(pendiente.estado).toBe('PENDIENTE_PAGO');
    const enRevisionPago = pendiente.transicionar('PAGO_EN_REVISION', 'CLIENTE', AHORA);
    // RN-01 / RN-02: el Cliente nunca confirma un pago.
    expect(() => enRevisionPago.transicionar('PAGO_CONFIRMADO', 'CLIENTE', AHORA)).toThrow(
      'El pedido no puede pasar a ese estado desde su estado actual.',
    );
    const pagado = enRevisionPago.transicionar('PAGO_CONFIRMADO', 'VENDEDOR', AHORA);
    expect(() => pagado.transicionar('PREPARADO', 'VENDEDOR', AHORA)).toThrow(
      'El pedido no puede pasar a ese estado desde su estado actual.',
    );
    const entregado = pagado
      .transicionar('CONFIRMADO', 'VENDEDOR', AHORA)
      .transicionar('PREPARADO', 'VENDEDOR', AHORA)
      .transicionar('ENTREGADO', 'VENDEDOR', AHORA);
    expect(entregado.estado).toBe('ENTREGADO');
    // RN-17: Confirmado exige el pago confirmado.
    expect(() => recibido().transicionar('CONFIRMADO', 'VENDEDOR', AHORA)).toThrow(
      'El pedido no puede pasar a ese estado desde su estado actual.',
    );
  });

  it('D-124: con el pedido en revisión no se elige método de pago', () => {
    expect(() => recibido().exigirSinRevision()).not.toThrow();
    expect(() => recibido([linea({ senal: 'SIN_STOCK', cantidadReservada: 0 })]).exigirSinRevision()).toThrow(
      'podrás pagar cuando responda',
    );
  });
});
