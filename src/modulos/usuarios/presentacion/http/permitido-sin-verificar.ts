import { type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

const CLAVE = 'catalogostock:permitido-sin-verificar';

/**
 * D-84: la ruta admite a un Cliente con el correo sin verificar (su perfil, la
 * verificación del correo, cambiar la clave, eliminar la cuenta y cerrar sesión).
 * En las demás rutas protegidas, ese Cliente recibe 403 `CORREO_NO_VERIFICADO`.
 */
export const PermitidoSinVerificar = () => SetMetadata(CLAVE, true);

export function esPermitidoSinVerificar(
  reflector: Reflector,
  contexto: ExecutionContext,
): boolean {
  return (
    reflector.getAllAndOverride<boolean | undefined>(CLAVE, [
      contexto.getHandler(),
      contexto.getClass(),
    ]) === true
  );
}
