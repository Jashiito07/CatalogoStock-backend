import {
  calcularDisponibilidad,
  estadoInventario,
  Existencia,
  type DatosAjuste,
  validarCantidad,
  validarFechaReposicion,
  validarMotivo,
  validarNota,
} from './existencia.js';

const DATOS_INVALIDOS = expect.objectContaining({ codigo: 'DATOS_INVALIDOS' });
const PRODUCTO = '00000000-0000-4000-8000-000000000001';
const USUARIO = '00000000-0000-4000-8000-0000000000aa';
/** 03-12-2026 a las 20:00 en Ecuador (04-12 01:00 UTC). */
const AHORA = new Date('2026-12-04T01:00:00.000Z');

function ajuste(parcial: Partial<DatosAjuste> = {}): DatosAjuste {
  return {
    idMovimiento: '00000000-0000-4000-8000-0000000000f1',
    idProducto: PRODUCTO,
    idUsuario: USUARIO,
    cantidad: 5,
    motivo: 'REPOSICION',
    ahora: AHORA,
    ...parcial,
  };
}

function existencia(
  cantidad: number,
  pendienteReposicion = false,
  fechaReposicion: string | null = null,
): Existencia {
  return Existencia.reconstituir({
    idProducto: PRODUCTO,
    cantidad,
    pendienteReposicion,
    fechaReposicion,
    actualizadoEn: new Date('2026-12-01T00:00:00.000Z'),
  });
}

describe('D-47 / D-74: disponibilidad calculada', () => {
  it.each([
    [1, false, 'DISPONIBLE'],
    [1, true, 'DISPONIBLE'],
    [0, true, 'PENDIENTE_REPOSICION'],
    [0, false, 'AGOTADO'],
  ] as const)(
    'stock %i y pendiente %s → %s',
    (cantidad, pendiente, esperado) => {
      expect(calcularDisponibilidad(cantidad, pendiente)).toBe(esperado);
    },
  );

  it('sin existencia el estado es SIN_REGISTRAR; con existencia, su disponibilidad', () => {
    expect(estadoInventario(null)).toBe('SIN_REGISTRAR');
    expect(estadoInventario(existencia(0, true))).toBe('PENDIENTE_REPOSICION');
  });
});

describe('RF-INV-01 / RF-INV-02 / CA-07 / CA-08: ajustar el stock', () => {
  it('primer registro: cantidad anterior null y movimiento completo', () => {
    const resultado = Existencia.ajustar(null, ajuste({ cantidad: 12 }));
    expect(resultado?.existencia.cantidad).toBe(12);
    expect(resultado?.existencia.disponibilidad).toBe('DISPONIBLE');
    expect(resultado?.movimiento).toEqual({
      id: '00000000-0000-4000-8000-0000000000f1',
      idProducto: PRODUCTO,
      cantidadAnterior: null,
      cantidadNueva: 12,
      motivo: 'REPOSICION',
      nota: null,
      idUsuario: USUARIO,
      creadoEn: AHORA,
    });
  });

  it('CA-07: de 5 a 0 sin pendiente → AGOTADO; con pendiente → PENDIENTE_REPOSICION', () => {
    const agotado = Existencia.ajustar(
      existencia(5),
      ajuste({ cantidad: 0, motivo: 'CORRECCION_CONTEO' }),
    );
    expect(agotado?.existencia.disponibilidad).toBe('AGOTADO');
    expect(agotado?.movimiento.cantidadAnterior).toBe(5);

    const pendiente = Existencia.ajustar(
      existencia(5, true, '2026-12-20'),
      ajuste({ cantidad: 0, motivo: 'DANADO_VENCIDO' }),
    );
    expect(pendiente?.existencia.disponibilidad).toBe('PENDIENTE_REPOSICION');
    expect(pendiente?.existencia.fechaReposicion).toBe('2026-12-20');
  });

  it('RN-10: una REPOSICION que deja stock desmarca el pendiente y borra la fecha', () => {
    const resultado = Existencia.ajustar(
      existencia(0, true, '2026-12-20'),
      ajuste({ cantidad: 10, motivo: 'REPOSICION' }),
    );
    expect(resultado?.existencia.pendienteReposicion).toBe(false);
    expect(resultado?.existencia.fechaReposicion).toBeNull();
  });

  it('otro motivo que deja stock conserva el pendiente y su fecha', () => {
    const resultado = Existencia.ajustar(
      existencia(0, true, '2026-12-20'),
      ajuste({ cantidad: 2, motivo: 'CORRECCION_CONTEO' }),
    );
    expect(resultado?.existencia.pendienteReposicion).toBe(true);
    expect(resultado?.existencia.fechaReposicion).toBe('2026-12-20');
    expect(resultado?.existencia.disponibilidad).toBe('DISPONIBLE');
  });

  it('la misma cantidad no deja movimiento', () => {
    expect(
      Existencia.ajustar(existencia(5), ajuste({ cantidad: 5 })),
    ).toBeNull();
  });

  it('registrar 0 por primera vez sí deja movimiento (pasa a automático)', () => {
    const resultado = Existencia.ajustar(null, ajuste({ cantidad: 0 }));
    expect(resultado?.existencia.disponibilidad).toBe('AGOTADO');
  });

  it('D-76: OTRO exige nota; se guarda recortada', () => {
    expect(() =>
      Existencia.ajustar(null, ajuste({ motivo: 'OTRO' })),
    ).toThrowError(DATOS_INVALIDOS);
    const resultado = Existencia.ajustar(
      null,
      ajuste({ motivo: 'OTRO', nota: '  Regalo   a una clienta ' }),
    );
    expect(resultado?.movimiento.nota).toBe('Regalo a una clienta');
  });
});

describe('Validaciones de entrada', () => {
  it.each([-1, 1.5, 100_000, '5', null, Number.NaN])(
    'cantidad %s → 400',
    (valor) => {
      expect(() => validarCantidad(valor)).toThrowError(DATOS_INVALIDOS);
    },
  );

  it('cantidad 0 y 99 999 son válidas', () => {
    expect(validarCantidad(0)).toBe(0);
    expect(validarCantidad(99_999)).toBe(99_999);
  });

  it.each(['VENTA', 'reposicion', '', 5])('motivo %s → 400', (valor) => {
    expect(() => validarMotivo(valor)).toThrowError(DATOS_INVALIDOS);
  });

  it('nota: opcional fuera de OTRO; de 3 a 200 caracteres', () => {
    expect(validarNota(undefined, 'REPOSICION')).toBeNull();
    expect(validarNota('   ', 'REPOSICION')).toBeNull();
    expect(() => validarNota('ab', 'REPOSICION')).toThrowError(DATOS_INVALIDOS);
    expect(() => validarNota('x'.repeat(201), 'OTRO')).toThrowError(
      DATOS_INVALIDOS,
    );
    expect(() => validarNota('   ', 'OTRO')).toThrowError(DATOS_INVALIDOS);
    expect(() => validarNota(7, 'OTRO')).toThrowError(DATOS_INVALIDOS);
    expect(validarNota('x'.repeat(200), 'OTRO')).toHaveLength(200);
  });

  it('RF-INV-04: fecha desde hoy (Ecuador) y hasta un año', () => {
    // En Ecuador aún es 03-12: hoy es válido; ayer no.
    expect(validarFechaReposicion('2026-12-03', AHORA)).toBe('2026-12-03');
    expect(() => validarFechaReposicion('2026-12-02', AHORA)).toThrowError(
      DATOS_INVALIDOS,
    );
    expect(validarFechaReposicion('2027-12-04', AHORA)).toBe('2027-12-04');
    expect(() => validarFechaReposicion('2027-12-05', AHORA)).toThrowError(
      DATOS_INVALIDOS,
    );
  });

  it.each(['2026-02-30', '20/12/2026', '2026-1-5', 20261220])(
    'fecha %s → 400',
    (valor) => {
      expect(() => validarFechaReposicion(valor, AHORA)).toThrowError(
        DATOS_INVALIDOS,
      );
    },
  );
});

describe('RF-INV-04 / RN-10: programar la reposición', () => {
  it('marca pendiente con fecha', () => {
    const { existencia: nueva, cambio } = existencia(0).programarReposicion(
      true,
      '2026-12-20',
      AHORA,
    );
    expect(cambio).toBe(true);
    expect(nueva.disponibilidad).toBe('PENDIENTE_REPOSICION');
    expect(nueva.fechaReposicion).toBe('2026-12-20');
    expect(nueva.actualizadoEn).toEqual(AHORA);
  });

  it('pendiente sin fecha también es válido', () => {
    const { existencia: nueva } = existencia(0).programarReposicion(
      true,
      null,
      AHORA,
    );
    expect(nueva.pendienteReposicion).toBe(true);
    expect(nueva.fechaReposicion).toBeNull();
  });

  it('desmarcar borra la fecha y vuelve a AGOTADO', () => {
    const { existencia: nueva } = existencia(
      0,
      true,
      '2026-12-20',
    ).programarReposicion(false, undefined, AHORA);
    expect(nueva.fechaReposicion).toBeNull();
    expect(nueva.disponibilidad).toBe('AGOTADO');
  });

  it('una fecha sin pendiente → 400', () => {
    expect(() =>
      existencia(0).programarReposicion(false, '2026-12-20', AHORA),
    ).toThrowError(DATOS_INVALIDOS);
  });

  it('pendiente que no es booleano → 400', () => {
    expect(() =>
      existencia(0).programarReposicion('true', null, AHORA),
    ).toThrowError(DATOS_INVALIDOS);
  });

  it('sin cambios devuelve la misma existencia', () => {
    const actual = existencia(0, true, '2026-12-20');
    const { existencia: nueva, cambio } = actual.programarReposicion(
      true,
      '2026-12-20',
      AHORA,
    );
    expect(cambio).toBe(false);
    expect(nueva).toBe(actual);
  });
});

describe('Reservas de pedidos (F6, PA-02, D-113, CA-22)', () => {
  const ahora = new Date('2026-12-07T15:00:00.000Z');
  const base = (cantidad: number) =>
    Existencia.reconstituir({
      idProducto: 'p1',
      cantidad,
      pendienteReposicion: false,
      fechaReposicion: null,
      actualizadoEn: ahora,
    });
  const datos = { idMovimiento: 'm1', idUsuario: 'u1', nota: 'Pedido P-000001', ahora };

  it('reserva hasta lo que hay y deja el movimiento RESERVA_PEDIDO; la última unidad deja Agotado', () => {
    const resultado = base(1).reservar(3, datos);
    expect(resultado?.reservada).toBe(1);
    expect(resultado?.existencia.cantidad).toBe(0);
    expect(resultado?.existencia.disponibilidad).toBe('AGOTADO');
    expect(resultado?.movimiento).toMatchObject({
      motivo: 'RESERVA_PEDIDO',
      cantidadAnterior: 1,
      cantidadNueva: 0,
      nota: 'Pedido P-000001',
    });
    expect(base(0).reservar(1, datos)).toBeNull();
  });

  it('liberar devuelve las unidades con LIBERACION_PEDIDO', () => {
    const resultado = base(0).liberar(2, datos);
    expect(resultado?.existencia.cantidad).toBe(2);
    expect(resultado?.movimiento).toMatchObject({ motivo: 'LIBERACION_PEDIDO', cantidadAnterior: 0, cantidadNueva: 2 });
    expect(base(5).liberar(0, datos)).toBeNull();
  });
});
