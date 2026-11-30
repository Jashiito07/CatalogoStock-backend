import { Logger } from '@nestjs/common';
import type { RegistroTecnico } from '../../aplicacion/puertos/registro-tecnico.puerto.js';

/** Log técnico de la importación con el Logger de NestJS (mensajes ya redactados, sin datos). */
export class RegistroTecnicoNest implements RegistroTecnico {
  private readonly logger = new Logger('Importacion');

  advertir(mensaje: string): void {
    this.logger.warn(mensaje);
  }
}
