/**
 * Pone en cola la lectura del PDF de un catálogo (D-91). Las lecturas corren en
 * segundo plano, de una en una, para no frenar las solicitudes; quien llama no espera.
 */
export interface PlanificadorLecturas {
  programar(idCatalogo: string): void;
}

export const PLANIFICADOR_LECTURAS = Symbol('PLANIFICADOR_LECTURAS');
