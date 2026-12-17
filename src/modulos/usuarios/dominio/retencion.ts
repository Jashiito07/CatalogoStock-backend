/**
 * Plazos de retención de datos (D-68, DEC-27; política de privacidad).
 * TypeScript puro.
 */
const MILISEGUNDOS_POR_HORA = 60 * 60 * 1000;
const MILISEGUNDOS_POR_DIA = 24 * MILISEGUNDOS_POR_HORA;

/** Sesiones vencidas o revocadas: se borran 30 días después. */
export const DIAS_RETENCION_SESIONES = 30;
/** Códigos vencidos, usados o invalidados: se borran 24 horas después. */
export const HORAS_RETENCION_CODIGOS = 24;
/** Registros de la bitácora con un correo intentado: se borran a los 90 días. */
export const DIAS_RETENCION_CORREOS_INTENTADOS = 90;

export interface LimitesRetencion {
  sesiones: Date;
  codigos: Date;
  correosIntentados: Date;
}

/** Fechas límite: se borra lo que sea anterior a cada una. */
export function limitesRetencion(ahora: Date): LimitesRetencion {
  const t = ahora.getTime();
  return {
    sesiones: new Date(t - DIAS_RETENCION_SESIONES * MILISEGUNDOS_POR_DIA),
    codigos: new Date(t - HORAS_RETENCION_CODIGOS * MILISEGUNDOS_POR_HORA),
    correosIntentados: new Date(
      t - DIAS_RETENCION_CORREOS_INTENTADOS * MILISEGUNDOS_POR_DIA,
    ),
  };
}
