/**
 * Log técnico de la importación (no es la bitácora). Solo recibe mensajes
 * redactados por la aplicación: qué falló y la clase del error, nunca datos
 * personales, nombres de archivo, rutas ni contenido del PDF (D-20).
 */
export interface RegistroTecnico {
  advertir(mensaje: string): void;
}

export const REGISTRO_TECNICO_IMPORTACION = Symbol(
  'REGISTRO_TECNICO_IMPORTACION',
);
