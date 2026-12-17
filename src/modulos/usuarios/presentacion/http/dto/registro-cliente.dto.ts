import {
  IsBoolean,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateBy,
} from 'class-validator';
import {
  MENSAJE_CLAVE_DEBIL,
  validarFortalezaClave,
} from '../../../dominio/clave.js';
import { Correo, MENSAJE_CORREO_INVALIDO } from '../../../dominio/correo.js';
import { FechaNacimiento } from '../../../dominio/fecha-nacimiento.js';
import {
  MENSAJE_NOMBRE_INVALIDO,
  NombreUsuario,
} from '../../../dominio/nombre-usuario.js';
import {
  MENSAJE_TELEFONO_INVALIDO,
  Telefono,
} from '../../../dominio/telefono.js';
import { CumpleReglaDominio } from './regla-dominio.js';
import {
  MENSAJE_DECLARACION_MAYORIA_EDAD,
  validarDeclaracionMayoriaEdad,
} from '../../../dominio/mayoria-edad.js';

/** Mensaje del dominio para la fecha recibida, o `null` si es válida (D-72). */
function problemaFechaNacimiento(valor: unknown): string | null {
  try {
    FechaNacimiento.crear(valor, new Date());
    return null;
  } catch (error) {
    const detalles = (
      error as { detalles?: { errores?: { errores?: string[] }[] } }
    ).detalles;
    return (
      detalles?.errores?.[0]?.errores?.[0] ?? 'Ingresa tu fecha de nacimiento.'
    );
  }
}

function FechaNacimientoValida(): PropertyDecorator {
  return ValidateBy({
    name: 'fechaNacimientoValida',
    validator: {
      validate: (valor: unknown) => problemaFechaNacimiento(valor) === null,
      defaultMessage: (argumentos) =>
        problemaFechaNacimiento(argumentos?.value) ?? '',
    },
  });
}

export const MENSAJE_ACEPTA_PRIVACIDAD =
  'Indique si acepta el aviso de privacidad.';
export const MENSAJE_VERSION_PRIVACIDAD =
  'Indique la versión del aviso de privacidad que aceptó.';

/**
 * Cuerpo de `POST /api/v1/usuarios/registro` (contrato de usuarios).
 *
 * No declara `rol`: con `forbidNonWhitelisted` cualquier campo no declarado,
 * incluido un intento de enviar `rol`, responde 400 `DATOS_INVALIDOS` (D-07).
 */
export class RegistroClienteDto {
  @CumpleReglaDominio(
    (valor) => NombreUsuario.crear(valor),
    MENSAJE_NOMBRE_INVALIDO,
  )
  nombre: string;

  @CumpleReglaDominio((valor) => Correo.crear(valor), MENSAJE_CORREO_INVALIDO)
  correo: string;

  @CumpleReglaDominio(
    (valor) => Telefono.crear(valor),
    MENSAJE_TELEFONO_INVALIDO,
  )
  telefono: string;

  @CumpleReglaDominio(validarFortalezaClave, MENSAJE_CLAVE_DEBIL)
  clave: string;

  /**
   * D-72: `AAAA-MM-DD` de un mayor de 18 años. Se valida con la regla del
   * dominio para listarla junto con los demás campos; el caso de uso vuelve a
   * validarla con el reloj del servidor.
   */
  @FechaNacimientoValida()
  fechaNacimiento: string;

  /** D-85: «Declaro que soy mayor de 18 años y que mis datos son verdaderos»; solo `true`. */
  @CumpleReglaDominio(
    validarDeclaracionMayoriaEdad,
    MENSAJE_DECLARACION_MAYORIA_EDAD,
  )
  declaraMayorEdad: boolean;

  /** Debe ser booleano; si es `false` el caso de uso responde 422 `PRIVACIDAD_NO_ACEPTADA`. */
  @IsBoolean({ message: MENSAJE_ACEPTA_PRIVACIDAD })
  aceptaPrivacidad: boolean;

  @IsString({ message: MENSAJE_VERSION_PRIVACIDAD })
  @IsNotEmpty({ message: MENSAJE_VERSION_PRIVACIDAD })
  @MaxLength(50, { message: MENSAJE_VERSION_PRIVACIDAD })
  versionPrivacidad: string;
}
