import type { Rol } from '../../dominio/rol.js';
import type { ConsultaAccesoVigente } from '../puertos/consulta-acceso-vigente.puerto.js';
import type {
  EmisorTokenAcceso,
  IdentidadVerificada,
} from '../puertos/emisor-token-acceso.puerto.js';
import { ComprobarAccesoCasoUso } from './comprobar-acceso.caso-uso.js';

const AHORA = new Date('2026-12-01T12:00:00.000Z');

function emisorQueDevuelve(identidad: IdentidadVerificada): EmisorTokenAcceso {
  return {
    emitir: () => Promise.reject(new Error('no se usa')),
    verificar: () => Promise.resolve(identidad),
  };
}

class ConsultaFalsa implements ConsultaAccesoVigente {
  readonly llamadas: { familia: string; idUsuario: string; ahora: Date }[] = [];

  constructor(
    private readonly rol: Rol | null,
    private readonly correoVerificado = true,
  ) {}

  accesoVigente(familia: string, idUsuario: string, ahora: Date) {
    this.llamadas.push({ familia, idUsuario, ahora });
    return Promise.resolve(
      this.rol === null
        ? null
        : { rol: this.rol, correoVerificado: this.correoVerificado },
    );
  }
}

const reloj = { ahora: () => AHORA };

describe('D-66 / S-06: ComprobarAccesoCasoUso (sesión y cuenta vigentes en cada solicitud)', () => {
  it('con sesión vigente y cuenta activa devuelve el actor con el rol de la base', async () => {
    const consulta = new ConsultaFalsa('VENDEDOR');
    const caso = new ComprobarAccesoCasoUso(
      emisorQueDevuelve({
        idUsuario: 'id-1',
        rol: 'CLIENTE',
        familia: 'fam-1',
      }),
      consulta,
      reloj,
    );

    await expect(caso.ejecutar('token')).resolves.toEqual({
      id: 'id-1',
      rol: 'VENDEDOR',
      correoVerificado: true,
    });
    expect(consulta.llamadas).toEqual([
      { familia: 'fam-1', idUsuario: 'id-1', ahora: AHORA },
    ]);
  });

  it('sesión cerrada o revocada, o cuenta desactivada o eliminada → 401 NO_AUTENTICADO', async () => {
    const caso = new ComprobarAccesoCasoUso(
      emisorQueDevuelve({
        idUsuario: 'id-1',
        rol: 'CLIENTE',
        familia: 'fam-1',
      }),
      new ConsultaFalsa(null),
      reloj,
    );

    await expect(caso.ejecutar('token')).rejects.toMatchObject({
      codigo: 'NO_AUTENTICADO',
      message: 'Tu sesión terminó. Inicia sesión de nuevo.',
    });
  });

  it('un token anterior a D-66 (sin sid) → TOKEN_VENCIDO, para que se renueve solo', async () => {
    const consulta = new ConsultaFalsa('CLIENTE');
    const caso = new ComprobarAccesoCasoUso(
      emisorQueDevuelve({ idUsuario: 'id-1', rol: 'CLIENTE', familia: null }),
      consulta,
      reloj,
    );

    await expect(caso.ejecutar('token')).rejects.toMatchObject({
      codigo: 'TOKEN_VENCIDO',
    });
    expect(consulta.llamadas).toHaveLength(0);
  });
});
