import type { UsuarioRepositorio } from '../puertos/usuario.repositorio.js';

/**
 * El **único** Vendedor de la tienda (D-01). Lo usan otros módulos que necesitan saber de quién es la
 * tienda sin leer las tablas de usuarios, por ejemplo el programa de fidelidad (FID).
 */
export class ConsultarVendedorTiendaCasoUso {
  constructor(private readonly usuarios: UsuarioRepositorio) {}

  /** Id del Vendedor, o `null` si todavía no hay ninguno. */
  async idVendedor(): Promise<string | null> {
    return (await this.usuarios.buscarVendedor())?.id ?? null;
  }
}
