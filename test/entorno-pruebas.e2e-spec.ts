import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  asegurarBasePruebas,
  variablesEntornoPruebas,
} from './preparacion/entorno-pruebas.js';

describe('D-23: las pruebas e2e solo usan la base _e2e_pruebas', () => {
  it.each([
    'catalogostock',
    'catalogostock_produccion',
    'pruebas',
    // La base donde se revisa a mano (D-205): el e2e la vaciaría.
    'catalogostock_pruebas',
    '',
    undefined,
  ])('aborta con la base "%s"', (nombre) => {
    expect(() => asegurarBasePruebas(nombre)).toThrow('PELIGRO');
  });

  it('acepta una base que termina en _e2e_pruebas', () => {
    expect(asegurarBasePruebas('catalogostock_e2e_pruebas')).toBe(
      'catalogostock_e2e_pruebas',
    );
  });

  it('la conexión sale de .env.e2e, nunca de las variables BD_* del entorno', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'cs-pruebas-'));
    const anterior = process.env.BD_NOMBRE;
    try {
      process.env.BD_NOMBRE = 'catalogostock';
      expect(variablesEntornoPruebas(carpeta).BD_NOMBRE).toBe(
        'base_sin_configurar_e2e_pruebas',
      );

      writeFileSync(
        join(carpeta, '.env.e2e'),
        'BD_NOMBRE=otra_e2e_pruebas\nJWT_SECRETO=no-se-lee\n',
      );
      const variables = variablesEntornoPruebas(carpeta);
      expect(variables.BD_NOMBRE).toBe('otra_e2e_pruebas');
      expect(variables.JWT_SECRETO).not.toBe('no-se-lee');
    } finally {
      process.env.BD_NOMBRE = anterior;
      rmSync(carpeta, { recursive: true, force: true });
    }
  });

  it('esta ejecución está conectada a una base _e2e_pruebas', () => {
    expect(process.env.BD_NOMBRE).toMatch(/_e2e_pruebas$/);
  });
});
