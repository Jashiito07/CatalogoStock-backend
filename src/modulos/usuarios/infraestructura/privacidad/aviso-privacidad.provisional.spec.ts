import { AVISO_PRIVACIDAD_VIGENTE } from './aviso-privacidad.provisional.js';
import { FuenteAvisoPrivacidadEstatica } from './fuente-aviso-privacidad.estatica.js';

describe('RNF-16 / D-15: aviso de privacidad provisional', () => {
  const aviso = new FuenteAvisoPrivacidadEstatica().obtenerVigente();

  it('es el aviso vigente con versión 2026-12-5 (DOC-01, DOC-02, D-195)', () => {
    expect(aviso).toBe(AVISO_PRIVACIDAD_VIGENTE);
    expect(aviso.version).toBe('2026-12-5');
    expect(aviso.vigenteDesde.toISOString()).toBe('2026-12-22T05:00:00.000Z');
  });

  it('D-15: empieza con «PROVISIONAL – revisar antes de publicar»', () => {
    expect(
      aviso.contenido.startsWith('PROVISIONAL – revisar antes de publicar'),
    ).toBe(true);
  });

  it.each([
    ['el responsable', /responsable/i],
    ['los datos recogidos', /nombre, correo electrónico, número de celular/],
    ['los pedidos y comprobantes', /comprobantes/],
    ['con quién se comparten', /Google(?:.|\n)*Railway(?:.|\n)*Cloudflare R2/],
    ['D-184: los datos de quien recibe', /su nombre, celular y ciudad/],
    ['D-72: la fecha de nacimiento y su uso', /mayor de 18 años/],
    ['D-73: la eliminación sin verificar a los 30 días', /30 días desde el registro/],
    ['D-68: los plazos de retención', /sesiones cerradas o vencidas, 30 días después/],
    [
      'D-67: la anonimización del correo en el registro',
      /también tu correo en el registro de actividad/,
    ],
    ['la LOPDP del Ecuador', /Ley Orgánica de Protección de Datos Personales/],
    [
      'D-20: el correo intentado en ingresos fallidos',
      /guardamos el correo que escribió/,
    ],
  ])('menciona %s', (_tema, patron) => {
    expect(aviso.contenido).toMatch(patron);
  });

  it('DOC-01: no ofrece PayPhone mientras no exista', () => {
    expect(aviso.contenido).not.toMatch(/payphone/i);
  });
});
