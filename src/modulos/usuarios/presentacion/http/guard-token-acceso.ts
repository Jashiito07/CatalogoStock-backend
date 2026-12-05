import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { esRutaPublica } from '../../../../compartido/presentacion/publico.js';
import { ComprobarAccesoCasoUso } from '../../aplicacion/casos-uso/comprobar-acceso.caso-uso.js';
import {
  CorreoNoVerificadoError,
  TokenAccesoAusenteError,
} from '../../dominio/errores-autenticacion.js';
import type { ActorAutenticado } from '../../dominio/propiedad.js';
import { esPermitidoSinVerificar } from './permitido-sin-verificar.js';

/** Solicitud con la identidad ya verificada por `GuardTokenAcceso`. */
export interface SolicitudAutenticada extends Request {
  usuarioActual?: ActorAutenticado;
}

/** `Bearer <jwt>`; el esquema no distingue mayúsculas (RFC 7235). */
const CABECERA_BEARER =
  /^Bearer +([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/i;

/**
 * Guard **global** de autenticación (RF-USU-03, CA-02, subfase 1.4).
 *
 * Toda ruta exige `Authorization: Bearer <tokenAcceso>` salvo las marcadas con
 * `@Publico()`. Sin token, mal formado, con firma inválida u otro algoritmo →
 * 401 `NO_AUTENTICADO`; vencido → 401 `TOKEN_VENCIDO` (contrato de usuarios).
 *
 * Comprueba la identidad con `ComprobarAccesoCasoUso`: firma y vencimiento del
 * JWT y, en cada solicitud, que la sesión siga vigente y la cuenta activa, con
 * el rol leído de la base (D-66). Los permisos los decide `GuardRoles` y la
 * propiedad, el caso de uso. D-84: un Cliente con el correo sin verificar
 * recibe 403 `CORREO_NO_VERIFICADO` salvo en las rutas `@PermitidoSinVerificar()`. Se registra como
 * `APP_GUARD` en `ProteccionRutasModule`, **después** del límite de intentos
 * (D-17) y **antes** del guard de roles.
 */
@Injectable()
export class GuardTokenAcceso implements CanActivate {
  constructor(
    @Inject(ComprobarAccesoCasoUso)
    private readonly comprobarAcceso: ComprobarAccesoCasoUso,
    @Inject(Reflector)
    private readonly reflector: Reflector,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    if (esRutaPublica(this.reflector, contexto)) {
      return true;
    }
    const solicitud = contexto
      .switchToHttp()
      .getRequest<SolicitudAutenticada>();
    const coincidencia = CABECERA_BEARER.exec(
      solicitud.headers.authorization ?? '',
    );
    if (!coincidencia) {
      throw new TokenAccesoAusenteError();
    }
    const acceso = await this.comprobarAcceso.ejecutar(coincidencia[1]);
    // D-84: el Cliente con el correo sin verificar solo usa las rutas permitidas.
    if (
      acceso.rol === 'CLIENTE' &&
      !acceso.correoVerificado &&
      !esPermitidoSinVerificar(this.reflector, contexto)
    ) {
      throw new CorreoNoVerificadoError();
    }
    solicitud.usuarioActual = { id: acceso.id, rol: acceso.rol };
    return true;
  }
}
