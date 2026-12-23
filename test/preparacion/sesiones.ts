import type { DataSource } from 'typeorm';

/**
 * D-202: hace que las sesiones ya rotadas parezcan de hace dos minutos, fuera de la tolerancia de
 * 60 segundos. Así un token usado otra vez se trata como reutilización (D-09) sin esperar.
 */
export async function envejecerRotaciones(fuente: DataSource): Promise<void> {
  await fuente.query(
    `UPDATE sesiones SET fecha_revocacion = fecha_revocacion - interval '2 minutes'
     WHERE motivo_revocacion = 'ROTADA'`,
  );
}
