import { IsOptional } from 'class-validator';
import {
  MENSAJE_NOMBRE_INVALIDO,
  NombreUsuario,
} from '../../../dominio/nombre-usuario.js';
import {
  MENSAJE_TELEFONO_INVALIDO,
  Telefono,
} from '../../../dominio/telefono.js';
import { CumpleReglaDominio } from './regla-dominio.js';

/**
 * Cuerpo de `PATCH /api/v1/usuarios/yo` (contrato perfil-cliente, D-71).
 * Solo nombre y celular: con `forbidNonWhitelisted`, enviar el correo, la
 * fecha de nacimiento o cualquier otro campo responde 400 `DATOS_INVALIDOS`.
 */
export class MisDatosDto {
  @IsOptional()
  @CumpleReglaDominio(
    (valor) => NombreUsuario.crear(valor),
    MENSAJE_NOMBRE_INVALIDO,
  )
  nombre?: string;

  @IsOptional()
  @CumpleReglaDominio(
    (valor) => Telefono.crear(valor),
    MENSAJE_TELEFONO_INVALIDO,
  )
  telefono?: string;
}
