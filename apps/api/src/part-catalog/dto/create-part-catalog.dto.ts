import { IsArray, IsOptional, IsString } from 'class-validator';

export class CreatePartCatalogDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  aliases?: string[];

  @IsOptional()
  @IsString()
  unit?: string;
}
