import { IsString, MaxLength } from 'class-validator';

/** Campo de `POST` y consulta de `DELETE /api/v1/catalogos/{id}/fotos` (D-187). */
export class FotoCodigosDto {
  /** Ids de los códigos separados por comas (50 como máximo). */
  @IsString()
  @MaxLength(2_000)
  codigos: string;
}

/** Campos de `POST /api/v1/catalogos/replica/foto` (D-174, D-187); los valida el caso de uso. */
export class FotoReplicaDto {
  @IsString()
  @MaxLength(20)
  tamanioBytes: string;

  @IsString()
  @MaxLength(36)
  foto: string;

  @IsString()
  @MaxLength(2_000)
  codigos: string;
}
