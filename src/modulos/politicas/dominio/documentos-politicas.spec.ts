import { AVISO_PRIVACIDAD_VIGENTE } from '../../usuarios/infraestructura/privacidad/aviso-privacidad.provisional.js';
import {
  paginaEliminarCuenta,
  paginaPrivacidad,
  paginaTerminos,
  VERSION_PRIVACIDAD,
} from './documentos-politicas.js';

describe('RF-USU-07: textos de las políticas', () => {
  it.each([
    ['privacidad', paginaPrivacidad],
    ['términos', paginaTerminos],
    ['eliminar cuenta', paginaEliminarCuenta],
  ])('DOC-01: %s no ofrece PayPhone mientras no exista', (_nombre, pagina) => {
    expect(pagina()).not.toMatch(/payphone/i);
  });

  it('DOC-02: la política nombra a quien recibe y a los servicios que participan', () => {
    const html = paginaPrivacidad();
    for (const texto of ['Datos de quien recibe', 'Google', 'Railway', 'Cloudflare R2']) {
      expect(html).toContain(texto);
    }
  });

  it('DOC-05: explica cómo eliminar la cuenta si se entra con Google', () => {
    expect(paginaEliminarCuenta()).toContain('Si entras con Google y no creaste una clave');
  });

  it('la política y el aviso del registro tienen la misma versión', () => {
    expect(VERSION_PRIVACIDAD).toBe(AVISO_PRIVACIDAD_VIGENTE.version);
  });
});
