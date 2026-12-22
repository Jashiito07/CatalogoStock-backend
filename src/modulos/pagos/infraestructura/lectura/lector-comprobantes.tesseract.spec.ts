import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { evaluarTexto } from '../../dominio/lectura-comprobante.js';
import { LectorComprobantesTesseract } from './lector-comprobantes.tesseract.js';

function captura(lineas: string[], fondo = 'white', tinta = 'black'): Uint8Array {
  const lienzo = createCanvas(900, 1200);
  const c = lienzo.getContext('2d');
  c.fillStyle = fondo;
  c.fillRect(0, 0, 900, 1200);
  c.fillStyle = tinta;
  c.font = '44px Arial, sans-serif';
  lineas.forEach((l, i) => c.fillText(l, 50, 120 + i * 90));
  return new Uint8Array(lienzo.toBuffer('image/png'));
}

const lector = new LectorComprobantesTesseract();
const leerImagen = async (imagen: Uint8Array) => evaluarTexto(await lector.leer(imagen, 'image/png'));

/** Lector real (D-194): sin red, con los datos del idioma del paquete. */
describe('LectorComprobantesTesseract', () => {
  const lineas = ['Banco Pichincha', 'Transferencia exitosa', 'Monto', '$ 19.00'];

  it('distingue una transferencia de otra foto, también en modo oscuro', async () => {
    expect(await leerImagen(captura(lineas))).toBe('PARECE');
    expect(await leerImagen(captura(lineas, 'black', 'white'))).toBe('PARECE');
    expect(await leerImagen(captura(['Labial rojo mate', 'Nuevo color']))).toBe('NO_PARECE');
  }, 60_000);

  it('un archivo dañado o enorme no falla: se queda sin leer', async () => {
    const enorme = captura([]);
    new DataView(enorme.buffer, enorme.byteOffset).setUint32(16, 60_000);
    expect(await lector.leer(enorme, 'image/png')).toBeNull();
    expect(await lector.leer(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')).toBeNull();
    expect(await lector.leer(new TextEncoder().encode('%PDF-1.7\n%nada\n'), 'application/pdf')).toBeNull();
  }, 60_000);

  it('si tarda demasiado se rinde, y la siguiente lectura funciona', async () => {
    expect(await new LectorComprobantesTesseract(1).leer(captura(lineas), 'image/png')).toBeNull();
    expect(await lector.leer(captura(lineas), 'image/png')).toContain('Transferencia');
  }, 60_000);
});
