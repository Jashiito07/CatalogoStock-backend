/**
 * Revisión del cuerpo JSON ya leído, antes de class-transformer (S-17, S-22).
 *
 * - **Profundidad:** un JSON con miles de niveles agotaba la pila de
 *   class-transformer (500). Se admite hasta `PROFUNDIDAD_MAXIMA_JSON`; los
 *   contratos de la API no pasan de 4 niveles.
 * - **Claves peligrosas:** `__proto__`, `constructor` y `prototype` no son
 *   campos de ningún contrato y podrían contaminar prototipos en código futuro.
 *
 * El recorrido es iterativo: no usa la pila de llamadas aunque el JSON sea profundo.
 */
export const PROFUNDIDAD_MAXIMA_JSON = 32;

const CLAVES_PROHIBIDAS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export type ProblemaEstructuraJson = 'PROFUNDIDAD' | 'CLAVE_PROHIBIDA';

interface Pendiente {
  valor: unknown;
  nivel: number;
}

export function revisarEstructuraJson(
  valor: unknown,
  profundidadMaxima = PROFUNDIDAD_MAXIMA_JSON,
): ProblemaEstructuraJson | null {
  const pendientes: Pendiente[] = [{ valor, nivel: 0 }];
  let actual = pendientes.pop();
  while (actual !== undefined) {
    if (typeof actual.valor === 'object' && actual.valor !== null) {
      const nivel = actual.nivel + 1;
      if (nivel > profundidadMaxima) {
        return 'PROFUNDIDAD';
      }
      if (Array.isArray(actual.valor)) {
        for (const elemento of actual.valor as unknown[]) {
          pendientes.push({ valor: elemento, nivel });
        }
      } else {
        const objeto = actual.valor as Record<string, unknown>;
        for (const clave of Object.keys(objeto)) {
          if (CLAVES_PROHIBIDAS.has(clave)) {
            return 'CLAVE_PROHIBIDA';
          }
          pendientes.push({ valor: objeto[clave], nivel });
        }
      }
    }
    actual = pendientes.pop();
  }
  return null;
}
