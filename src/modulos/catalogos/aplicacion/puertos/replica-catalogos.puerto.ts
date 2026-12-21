/** D-174: cómo va el envío de los ajustes de la revista al otro entorno. */
export interface EstadoReplica {
  /** `false` si esta API no envía ajustes (producción). */
  activa: boolean;
  /** Códigos ajustados que todavía no llegan. */
  pendientes: number;
  /** Último envío que llegó completo. */
  ultimoEnvio: Date | null;
  /** Por qué no llega (texto para el Vendedor, sin datos técnicos); `null` si todo va bien. */
  problema: string | null;
}

/**
 * D-174: lleva los ajustes del Vendedor (Pruebas) a producción, en segundo plano y con reintentos.
 * Nunca hace fallar el guardado.
 */
export interface ReplicaCatalogos {
  /** Pone en cola los códigos recién ajustados. */
  programar(idCatalogo: string, idsCodigos: readonly string[]): void;
  estado(): EstadoReplica;
}

export const REPLICA_CATALOGOS = Symbol('REPLICA_CATALOGOS');

/** Sin destino: no se envía nada. */
export const SIN_REPLICA: ReplicaCatalogos = {
  programar: () => undefined,
  estado: () => ({ activa: false, pendientes: 0, ultimoEnvio: null, problema: null }),
};
