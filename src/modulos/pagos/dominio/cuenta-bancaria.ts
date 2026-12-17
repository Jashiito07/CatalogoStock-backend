import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';

/**
 * Cuentas del Vendedor para recibir transferencias (RF-PAG-02, D-120). TypeScript puro.
 * No son credenciales bancarias: nunca se guardan claves, tarjetas ni códigos (RN-16).
 */
export const TIPOS_CUENTA = ['AHORROS', 'CORRIENTE'] as const;
export type TipoCuenta = (typeof TIPOS_CUENTA)[number];

export const MAXIMO_CUENTAS = 3;

export interface DatosCuentaBancaria {
  banco: string;
  tipo: TipoCuenta;
  numero: string;
  titular: string;
  identificacion: string;
}

export interface CuentaBancaria extends DatosCuentaBancaria {
  id: string;
  idVendedor: string;
  orden: number;
}

export const MENSAJE_CUENTAS = `Envía una lista de 0 a ${MAXIMO_CUENTAS} cuentas.`;
export const MENSAJE_BANCO = 'Escribe el nombre del banco (2 a 60 caracteres).';
export const MENSAJE_TIPO = 'El tipo de cuenta debe ser AHORROS o CORRIENTE.';
export const MENSAJE_NUMERO = 'El número de cuenta debe tener de 5 a 20 dígitos.';
export const MENSAJE_TITULAR = 'Escribe el nombre del titular (3 a 80 caracteres).';
export const MENSAJE_IDENTIFICACION = 'La identificación debe ser una cédula de 10 dígitos o un RUC de 13.';
export const MENSAJE_CUENTA_REPETIDA = 'Esa cuenta ya está en la lista.';

function texto(valor: unknown, minimo: number, maximo: number): string | null {
  if (typeof valor !== 'string') {
    return null;
  }
  const limpio = valor.replace(/\s+/g, ' ').trim();
  return limpio.length >= minimo && limpio.length <= maximo ? limpio : null;
}

function digitos(valor: unknown): string | null {
  return typeof valor === 'string' ? valor.replace(/[\s-]/g, '') : null;
}

function validarCuenta(entrada: unknown, indice: number): DatosCuentaBancaria {
  const campo = (nombre: string) => `cuentas[${indice}].${nombre}`;
  if (typeof entrada !== 'object' || entrada === null) {
    throw errorDeCampo(`cuentas[${indice}]`, MENSAJE_CUENTAS);
  }
  const datos = entrada as Record<string, unknown>;
  const banco = texto(datos['banco'], 2, 60);
  if (banco === null) {
    throw errorDeCampo(campo('banco'), MENSAJE_BANCO);
  }
  const tipo = datos['tipo'];
  if (typeof tipo !== 'string' || !(TIPOS_CUENTA as readonly string[]).includes(tipo)) {
    throw errorDeCampo(campo('tipo'), MENSAJE_TIPO);
  }
  const numero = digitos(datos['numero']);
  if (numero === null || !/^\d{5,20}$/.test(numero)) {
    throw errorDeCampo(campo('numero'), MENSAJE_NUMERO);
  }
  const titular = texto(datos['titular'], 3, 80);
  if (titular === null) {
    throw errorDeCampo(campo('titular'), MENSAJE_TITULAR);
  }
  const identificacion = digitos(datos['identificacion']);
  if (identificacion === null || !/^(\d{10}|\d{13})$/.test(identificacion)) {
    throw errorDeCampo(campo('identificacion'), MENSAJE_IDENTIFICACION);
  }
  return { banco, tipo: tipo as TipoCuenta, numero, titular, identificacion };
}

/** D-120: de 0 a 3 cuentas válidas, sin repetir el mismo banco y número. */
export function validarCuentas(entrada: unknown): DatosCuentaBancaria[] {
  if (!Array.isArray(entrada) || entrada.length > MAXIMO_CUENTAS) {
    throw errorDeCampo('cuentas', MENSAJE_CUENTAS);
  }
  const cuentas = entrada.map((cuenta, indice) => validarCuenta(cuenta, indice));
  const vistas = new Set<string>();
  cuentas.forEach((cuenta, indice) => {
    const clave = `${cuenta.banco.toLowerCase()}|${cuenta.numero}`;
    if (vistas.has(clave)) {
      throw errorDeCampo(`cuentas[${indice}].numero`, MENSAJE_CUENTA_REPETIDA);
    }
    vistas.add(clave);
  });
  return cuentas;
}
