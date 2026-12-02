import { limitesRetencion } from './retencion.js';

describe('D-68: plazos de retención', () => {
  it('sesiones 30 días, códigos 24 horas y correos intentados 90 días', () => {
    const ahora = new Date('2026-12-31T12:00:00.000Z');

    expect(limitesRetencion(ahora)).toEqual({
      sesiones: new Date('2026-12-01T12:00:00.000Z'),
      codigos: new Date('2026-12-30T12:00:00.000Z'),
      correosIntentados: new Date('2026-10-02T12:00:00.000Z'),
    });
  });
});
