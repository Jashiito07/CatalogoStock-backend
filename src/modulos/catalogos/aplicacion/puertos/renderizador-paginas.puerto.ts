import type { TamanioPagina } from '../../dominio/catalogo.js';
import type { PixelesPagina } from '../../dominio/lectura/aspecto-revista.js';

/** Una página ya dibujada, en WebP, en cada tamaño. */
export type ImagenesPagina = Readonly<Record<TamanioPagina, Uint8Array>>;

/**
 * D-119: dibuja cada página del PDF como imagen para la revista. Las entrega de a una (no guarda
 * todas en memoria): `alDibujar` se espera antes de seguir con la siguiente. Devuelve el total.
 */
export interface RenderizadorPaginas {
  dibujar(
    pdf: Uint8Array,
    /** `pixeles`: la página grande en RGBA, para calcular colores y recortes (REV2). */
    alDibujar: (numero: number, imagenes: ImagenesPagina, pixeles?: PixelesPagina) => Promise<void>,
  ): Promise<number>;
}

export const RENDERIZADOR_PAGINAS = Symbol('RENDERIZADOR_PAGINAS');
