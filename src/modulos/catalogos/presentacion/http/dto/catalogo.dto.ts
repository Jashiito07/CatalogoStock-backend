import { IsUUID } from 'class-validator';
import { CumpleReglaDominio } from '../../../../../compartido/presentacion/regla-dominio.js';
import {
  MENSAJE_MARCA_ID_INVALIDO,
  MENSAJE_NOMBRE_CATALOGO_INVALIDO,
  validarNombreCatalogo,
} from '../../../dominio/catalogo.js';

/**
 * Campos de texto del `multipart/form-data` de `POST /api/v1/catalogos`
 * (junto con el archivo). Con `forbidNonWhitelisted`, un campo no declarado
 * responde 400 `DATOS_INVALIDOS`.
 */
export class PublicarCatalogoDto {
  @IsUUID(undefined, { message: MENSAJE_MARCA_ID_INVALIDO })
  marcaId: string;

  @CumpleReglaDominio(validarNombreCatalogo, MENSAJE_NOMBRE_CATALOGO_INVALIDO)
  nombre: string;
}
