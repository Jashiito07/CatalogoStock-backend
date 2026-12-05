import { TokenGoogleInvalidoError } from '../../src/modulos/usuarios/dominio/errores-google.js';
import type {
  IdentidadGoogle,
  VerificadorGoogle,
} from '../../src/modulos/usuarios/index.js';

/**
 * Verificador de Google para las pruebas (D-83): nunca llama a Google. Acepta
 * los tokens registrados con `emitir` y rechaza cualquier otro, como el
 * verificador real con un token falso.
 */
export class GoogleFalso implements VerificadorGoogle {
  private readonly tokens = new Map<string, IdentidadGoogle>();
  private contador = 0;

  /** Registra una identidad y devuelve el token con el que la app la enviaría. */
  emitir(identidad: IdentidadGoogle): string {
    const token = `token-google-prueba-${++this.contador}`;
    this.tokens.set(token, identidad);
    return token;
  }

  verificar(idToken: string): Promise<IdentidadGoogle> {
    const identidad = this.tokens.get(idToken);
    return identidad
      ? Promise.resolve(identidad)
      : Promise.reject(new TokenGoogleInvalidoError());
  }

  reiniciar(): void {
    this.tokens.clear();
  }
}
