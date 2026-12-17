import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Publico } from '../../../../compartido/presentacion/publico.js';
import { ComprobarAccesoCasoUso } from '../../aplicacion/casos-uso/comprobar-acceso.caso-uso.js';
import type {
  EmisorTokenAcceso,
  IdentidadVerificada,
} from '../../aplicacion/puertos/emisor-token-acceso.puerto.js';
import {
  TokenAccesoAusenteError,
  TokenAccesoVencidoError,
} from '../../dominio/errores-autenticacion.js';
import {
  GuardTokenAcceso,
  type SolicitudAutenticada,
} from './guard-token-acceso.js';
import { PermitidoSinVerificar } from './permitido-sin-verificar.js';

const JWT_FALSO = 'aaa.bbb.ccc';

class ControladorFicticio {
  protegida(): void {}

  @PermitidoSinVerificar()
  sinVerificar(): void {}

  @Publico()
  publica(): void {}
}

@Publico()
class ControladorPublicoFicticio {
  cualquiera(): void {}
}

function contextoCon(
  solicitud: Partial<SolicitudAutenticada>,
  clase: object = ControladorFicticio,
  manejador: () => void = ControladorFicticio.prototype.protegida,
): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => solicitud }),
    getHandler: () => manejador,
    getClass: () => clase,
  } as unknown as ExecutionContext;
}

class EmisorFalso implements EmisorTokenAcceso {
  recibido: string | undefined;
  /** Si se define, `verificar` falla con este error (se crea al llamar). */
  error: Error | undefined;

  emitir(): never {
    throw new Error('no se usa');
  }

  verificar(token: string): Promise<IdentidadVerificada> {
    this.recibido = token;
    if (this.error) {
      return Promise.reject(this.error);
    }
    return Promise.resolve({
      idUsuario: 'id-1',
      rol: 'CLIENTE',
      familia: 'fam-1',
    });
  }
}

/** D-66: la sesión sigue vigente y el usuario activo, con el rol de la base. */
const consultaVigente = {
  accesoVigente: () =>
    Promise.resolve({ rol: 'CLIENTE' as const, correoVerificado: true }),
};
const reloj = { ahora: () => new Date('2026-12-01T12:00:00.000Z') };

describe('RF-USU-03 / CA-02: GuardTokenAcceso global (Authorization: Bearer)', () => {
  const reflector = new Reflector();
  const crearGuard = (emisor: EmisorTokenAcceso) =>
    new GuardTokenAcceso(
      new ComprobarAccesoCasoUso(emisor, consultaVigente, reloj),
      reflector,
    );

  it('con un token válido deja pasar y guarda { id, rol } en la solicitud', async () => {
    const emisor = new EmisorFalso();
    const solicitud = { headers: { authorization: `Bearer ${JWT_FALSO}` } };

    await expect(
      crearGuard(emisor).canActivate(contextoCon(solicitud)),
    ).resolves.toBe(true);
    expect(emisor.recibido).toBe(JWT_FALSO);
    expect((solicitud as SolicitudAutenticada).usuarioActual).toEqual({
      id: 'id-1',
      rol: 'CLIENTE',
    });
  });

  it.each([
    undefined,
    '',
    'Basic abc',
    `Bearer`,
    'Bearer no-es-jwt',
    `Token ${JWT_FALSO}`,
  ])(
    'sin un Bearer bien formado (%s) → NO_AUTENTICADO sin verificar nada',
    async (cabecera) => {
      const emisor = new EmisorFalso();

      await expect(
        crearGuard(emisor).canActivate(
          contextoCon({ headers: { authorization: cabecera } }),
        ),
      ).rejects.toBeInstanceOf(TokenAccesoAusenteError);
      expect(emisor.recibido).toBeUndefined();
    },
  );

  it('propaga TOKEN_VENCIDO del emisor y no guarda identidad', async () => {
    const emisor = new EmisorFalso();
    emisor.error = new TokenAccesoVencidoError();
    const solicitud: Partial<SolicitudAutenticada> = {
      headers: { authorization: `bearer ${JWT_FALSO}` },
    };

    await expect(
      crearGuard(emisor).canActivate(contextoCon(solicitud)),
    ).rejects.toMatchObject({ codigo: 'TOKEN_VENCIDO' });
    expect(solicitud.usuarioActual).toBeUndefined();
  });

  describe('@Publico()', () => {
    it('una ruta pública pasa sin token y sin verificar nada', async () => {
      const emisor = new EmisorFalso();
      const solicitud: Partial<SolicitudAutenticada> = { headers: {} };

      await expect(
        crearGuard(emisor).canActivate(
          contextoCon(
            solicitud,
            ControladorFicticio,
            ControladorFicticio.prototype.publica,
          ),
        ),
      ).resolves.toBe(true);
      expect(emisor.recibido).toBeUndefined();
      expect(solicitud.usuarioActual).toBeUndefined();
    });

    it('una ruta pública ignora un token, aunque sea inválido', async () => {
      const emisor = new EmisorFalso();
      emisor.error = new TokenAccesoAusenteError();

      await expect(
        crearGuard(emisor).canActivate(
          contextoCon(
            { headers: { authorization: `Bearer ${JWT_FALSO}` } },
            ControladorFicticio,
            ControladorFicticio.prototype.publica,
          ),
        ),
      ).resolves.toBe(true);
      expect(emisor.recibido).toBeUndefined();
    });

    it('@Publico() en el controlador abre todas sus rutas', async () => {
      await expect(
        crearGuard(new EmisorFalso()).canActivate(
          contextoCon(
            { headers: {} },
            ControladorPublicoFicticio,
            ControladorPublicoFicticio.prototype.cualquiera,
          ),
        ),
      ).resolves.toBe(true);
    });

    it('una ruta sin @Publico() en un controlador sin @Publico() exige token', async () => {
      await expect(
        crearGuard(new EmisorFalso()).canActivate(contextoCon({ headers: {} })),
      ).rejects.toMatchObject({ codigo: 'NO_AUTENTICADO' });
    });
  });
});

const solicitud = () => ({ headers: { authorization: `Bearer ${JWT_FALSO}` } });

describe('D-84: correo verificado obligatorio para el Cliente', () => {
  const reflector = new Reflector();
  const guardCon = (rol: 'CLIENTE' | 'VENDEDOR', correoVerificado: boolean) =>
    new GuardTokenAcceso(
      new ComprobarAccesoCasoUso(
        new EmisorFalso(),
        { accesoVigente: () => Promise.resolve({ rol, correoVerificado }) },
        reloj,
      ),
      reflector,
    );

  it('un Cliente sin verificar recibe 403 CORREO_NO_VERIFICADO en una ruta protegida', async () => {
    await expect(
      guardCon('CLIENTE', false).canActivate(contextoCon(solicitud())),
    ).rejects.toMatchObject({
      codigo: 'CORREO_NO_VERIFICADO',
      categoria: 'NO_AUTORIZADO',
    });
  });

  it('en una ruta @PermitidoSinVerificar() sí pasa, sin el dato del correo en la solicitud', async () => {
    const pedido = solicitud();
    await expect(
      guardCon('CLIENTE', false).canActivate(
        contextoCon(
          pedido,
          ControladorFicticio,
          ControladorFicticio.prototype.sinVerificar,
        ),
      ),
    ).resolves.toBe(true);
    expect((pedido as SolicitudAutenticada).usuarioActual).toEqual({
      id: 'id-1',
      rol: 'CLIENTE',
    });
  });

  it('el Cliente verificado y el Vendedor no se ven afectados', async () => {
    await expect(
      guardCon('CLIENTE', true).canActivate(contextoCon(solicitud())),
    ).resolves.toBe(true);
    await expect(
      guardCon('VENDEDOR', false).canActivate(contextoCon(solicitud())),
    ).resolves.toBe(true);
  });
});
