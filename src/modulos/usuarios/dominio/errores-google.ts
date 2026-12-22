import {
  ConflictoError,
  ErrorDominio,
  NoAutenticadoError,
  ReglaNegocioError,
  ServicioNoDisponibleError,
} from '../../../compartido/dominio/errores.js';

/** 401 `TOKEN_GOOGLE_INVALIDO`: el ID token de Google no es válido para esta app (D-83). */
export class TokenGoogleInvalidoError extends NoAutenticadoError {
  constructor() {
    super(
      'TOKEN_GOOGLE_INVALIDO',
      'No pudimos comprobar tu cuenta de Google. Inténtalo de nuevo.',
    );
  }
}

/** 422 `CORREO_GOOGLE_NO_VERIFICADO`: Google no confirma que el correo sea de la persona. */
export class CorreoGoogleNoVerificadoError extends ReglaNegocioError {
  constructor() {
    super(
      'CORREO_GOOGLE_NO_VERIFICADO',
      'Tu cuenta de Google no tiene el correo verificado. Usa otra cuenta o crea una con tu correo.',
    );
  }
}

/**
 * 422 `REGISTRO_INCOMPLETO`: cuenta nueva con Google; faltan los datos del
 * registro. `detalles` lleva el nombre y el correo de Google para prellenar el
 * formulario de la app.
 */
export class RegistroIncompletoError extends ReglaNegocioError {
  constructor(nombre: string | null, correo: string) {
    super('REGISTRO_INCOMPLETO', 'Completa tus datos para crear la cuenta.', {
      nombre,
      correo,
    });
  }
}

/**
 * 409 `CUENTA_CON_CLAVE_PROPIA` (D-183): la persona tiene su propia clave, así que ingresa con ella y no
 * solo con Google. `detalles.correo` prellena el formulario de la app.
 */
export class CuentaConClavePropiaError extends ConflictoError {
  constructor(correo: string) {
    super(
      'CUENTA_CON_CLAVE_PROPIA',
      'Esta cuenta tiene su propia clave, porque la creaste o la cambiaste. Escríbela para ingresar. Si no la recuerdas, toca «¿Olvidaste tu clave?».',
      { correo },
    );
  }
}

/** 503 `GOOGLE_NO_CONFIGURADO`: falta `GOOGLE_CLIENT_ID_WEB` en el servidor. */
export class GoogleNoConfiguradoError extends ServicioNoDisponibleError {
  constructor() {
    super(
      'GOOGLE_NO_CONFIGURADO',
      'El ingreso con Google no está disponible por ahora. Ingresa con tu correo y clave.',
    );
  }
}

/** 403 `NO_AUTORIZADO`: la cuenta del Vendedor no ingresa a la app con Google (D-19). */
export class VendedorConGoogleError extends ErrorDominio {
  readonly categoria = 'NO_AUTORIZADO';

  constructor() {
    super(
      'NO_AUTORIZADO',
      'Esta cuenta es la del vendedor: ingresa desde el panel web.',
    );
  }
}
