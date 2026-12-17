import type { ConfigService } from '@nestjs/config';
import {
  crearAlmacenObjetosR2,
  type AlmacenObjetosR2,
} from '../compartido/infraestructura/almacenamiento/almacen-objetos.r2.js';
import type { VariablesEntorno } from './variables-entorno.js';

/**
 * D-148, D-150: si ALMACENAMIENTO=r2 devuelve el almacenamiento de objetos de R2; si es `disco`
 * (por defecto: desarrollo, pruebas, presentación y CI), `null` y cada módulo usa la carpeta.
 */
export function almacenR2Desde(
  configuracion: ConfigService<VariablesEntorno, true>,
): AlmacenObjetosR2 | null {
  if (configuracion.get('ALMACENAMIENTO', { infer: true }) !== 'r2') {
    return null;
  }
  return crearAlmacenObjetosR2({
    R2_CUENTA_ID: configuracion.get('R2_CUENTA_ID', { infer: true }),
    R2_LLAVE_ID: configuracion.get('R2_LLAVE_ID', { infer: true }),
    R2_LLAVE_SECRETA: configuracion.get('R2_LLAVE_SECRETA', { infer: true }),
    R2_BUCKET: configuracion.get('R2_BUCKET', { infer: true }),
  });
}
