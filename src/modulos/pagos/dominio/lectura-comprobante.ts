/**
 * D-194: qué parece la imagen que subió el Cliente, según el texto que se le pudo leer. **Solo avisa**: nunca
 * bloquea el envío ni confirma un pago (RN-01); el Vendedor siempre revisa su cuenta (RN-02).
 * `SIN_LEER`: el lector falló o es un PDF escaneado, así que no se dice nada.
 */
export const LECTURAS_COMPROBANTE = ['PARECE', 'NO_PARECE', 'SIN_LEER'] as const;
export type LecturaComprobante = (typeof LECTURAS_COMPROBANTE)[number];

/** Palabras propias de un comprobante. «valor», «monto» o «referencia» también salen en una revista. */
const PALABRAS =
  /transferencia|transferiste|transferido|transferir|comprobante|deposito|depositaste|transaccion|beneficiario|acreditad|debitad|cuenta (?:de )?(?:destino|origen|ahorros?|corriente)|pago (?:exitoso|realizado)|enviaste/;

const BANCOS =
  /\bbanco\b|\bbco\b|banca|pichincha|guayaquil|produbanco|pacifico|bolivariano|internacional|austro|\bloja\b|machala|solidario|procredit|banecuador|cooperativa|\bcoop\b|\bjep\b|azuayo|cooprogreso|mushuc|\bde ?una\b|peigo|payphone/;

const MONTOS = /(?:\$|\busd\b)\s*\d|\b\d{1,5}[.,]\d{2}\b/;

/** Con dos de tres señales (palabras, banco y monto) parece un comprobante. */
export function evaluarTexto(texto: string | null): LecturaComprobante {
  if (texto === null) {
    return 'SIN_LEER';
  }
  const limpio = texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const senales = [PALABRAS, BANCOS, MONTOS].filter((patron) => patron.test(limpio)).length;
  return senales >= 2 ? 'PARECE' : 'NO_PARECE';
}
