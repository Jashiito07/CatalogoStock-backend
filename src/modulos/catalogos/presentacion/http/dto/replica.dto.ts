import { IsArray, IsInt } from 'class-validator';

/** Cuerpo de `POST /api/v1/catalogos/replica` (D-174). Cada ajuste lo valida el caso de uso. */
export class ReplicaDto {
  @IsInt()
  tamanioBytes: number;

  @IsArray()
  ajustes: unknown[];
}
