import {
  FechaNacimiento,
  MENSAJE_FECHA_NACIMIENTO_INVALIDA,
  MENSAJE_FECHA_NACIMIENTO_OBLIGATORIA,
  MENSAJE_MENOR_DE_EDAD,
} from './fecha-nacimiento.js';

/** 2 de diciembre de 2026, 10:00 en Ecuador. */
const AHORA = new Date('2026-12-02T15:00:00.000Z');

function mensajeDe(accion: () => unknown): string | undefined {
  try {
    accion();
  } catch (error) {
    const detalles = (error as { detalles?: { errores?: { errores: string[] }[] } })
      .detalles;
    return detalles?.errores?.[0]?.errores[0];
  }
  return undefined;
}

describe('D-72: FechaNacimiento (mayor de 18 años, fecha de Ecuador)', () => {
  it('acepta a quien cumple 18 años hoy y guarda el texto AAAA-MM-DD', () => {
    expect(FechaNacimiento.crear('2008-12-02', AHORA).valor).toBe('2008-12-02');
    expect(FechaNacimiento.crear(' 1990-05-10 ', AHORA).valor).toBe(
      '1990-05-10',
    );
  });

  it('rechaza a quien cumple 18 mañana', () => {
    expect(mensajeDe(() => FechaNacimiento.crear('2008-12-03', AHORA))).toBe(
      MENSAJE_MENOR_DE_EDAD,
    );
  });

  it('usa la fecha de Ecuador: a las 23:00 del 1 de diciembre aún no es 2 de diciembre', () => {
    const nocheDel1 = new Date('2026-12-02T04:00:00.000Z');
    expect(
      mensajeDe(() => FechaNacimiento.crear('2008-12-02', nocheDel1)),
    ).toBe(MENSAJE_MENOR_DE_EDAD);
  });

  it('un 29 de febrero cumple el 1 de marzo en un año no bisiesto', () => {
    const primeroDeMarzo = new Date('2026-03-01T15:00:00.000Z');
    const ultimoDeFebrero = new Date('2026-02-28T15:00:00.000Z');
    expect(FechaNacimiento.crear('2008-02-29', primeroDeMarzo).valor).toBe(
      '2008-02-29',
    );
    expect(
      mensajeDe(() => FechaNacimiento.crear('2008-02-29', ultimoDeFebrero)),
    ).toBe(MENSAJE_MENOR_DE_EDAD);
  });

  it.each([undefined, null, '', '10/05/1990', '1990-5-10', '2001-02-30', 19900510])(
    'sin fecha o con formato inválido (%j) → «Ingresa tu fecha de nacimiento.»',
    (entrada) => {
      expect(mensajeDe(() => FechaNacimiento.crear(entrada, AHORA))).toBe(
        MENSAJE_FECHA_NACIMIENTO_OBLIGATORIA,
      );
    },
  );

  it.each(['2027-01-01', '1900-01-01'])(
    'fecha futura o de más de 120 años (%s) → inválida',
    (entrada) => {
      expect(mensajeDe(() => FechaNacimiento.crear(entrada, AHORA))).toBe(
        MENSAJE_FECHA_NACIMIENTO_INVALIDA,
      );
    },
  );

  it('el error es del campo fechaNacimiento', () => {
    expect(() => FechaNacimiento.crear('2015-01-01', AHORA)).toThrow(
      expect.objectContaining({
        codigo: 'DATOS_INVALIDOS',
        detalles: {
          errores: [{ campo: 'fechaNacimiento', errores: [MENSAJE_MENOR_DE_EDAD] }],
        },
      }),
    );
  });
});
