import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const MENSAJE_ID_TOKEN = 'Falta el comprobante de Google (idToken).';

/**
 * Cuerpo de `POST /api/v1/autenticacion/google` (contrato google-y-verificacion,
 * D-83). Solo `idToken` es obligatorio; los demás campos completan el registro
 * de una cuenta nueva y los valida el caso de uso con las reglas del dominio,
 * todos juntos (como el registro).
 */
export class IngresoGoogleDto {
  @IsString({ message: MENSAJE_ID_TOKEN })
  @IsNotEmpty({ message: MENSAJE_ID_TOKEN })
  @MaxLength(4096, { message: MENSAJE_ID_TOKEN })
  idToken: string;

  @IsOptional()
  nombre?: unknown;

  @IsOptional()
  telefono?: unknown;

  @IsOptional()
  fechaNacimiento?: unknown;

  @IsOptional()
  declaraMayorEdad?: unknown;

  @IsOptional()
  @IsBoolean({ message: 'aceptaPrivacidad debe ser verdadero o falso.' })
  aceptaPrivacidad?: boolean;

  @IsOptional()
  @IsString({ message: 'Indica la versión del aviso de privacidad.' })
  @MaxLength(50, { message: 'Indica la versión del aviso de privacidad.' })
  versionPrivacidad?: string;
}
