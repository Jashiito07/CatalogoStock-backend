/**
 * Lo que cada módulo hace con los datos personales de un Cliente que elimina su cuenta (RF-USU-06, PA-21).
 *
 * Los módulos que guardan datos del Cliente dependen de `usuarios`, así que `usuarios` no puede llamarlos:
 * cada uno registra aquí su limpiador al iniciar y `EliminadorCuenta` los ejecuta **dentro de su
 * transacción**. Si uno falla, la cuenta no se elimina a medias.
 */
export interface LimpiadorDatosCliente {
  borrarDatosPersonales(idCliente: string): Promise<void>;
}

export class LimpiadoresCuenta {
  private readonly limpiadores: LimpiadorDatosCliente[] = [];

  registrar(limpiador: LimpiadorDatosCliente): void {
    this.limpiadores.push(limpiador);
  }

  async ejecutar(idCliente: string): Promise<void> {
    for (const limpiador of this.limpiadores) {
      await limpiador.borrarDatosPersonales(idCliente);
    }
  }
}
