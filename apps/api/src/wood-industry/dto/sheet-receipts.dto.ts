import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
} from 'class-validator';

export class IssueSheetsDto {
  @IsUUID() requestId: string;
  @IsString() @IsNotEmpty() productId: string;
  @IsString() @IsNotEmpty() locationId: string;
  @IsInt() @IsPositive() @Max(100000) quantity: number;
  @IsInt() @IsPositive() @Max(20000) lengthMm: number;
  @IsInt() @IsPositive() @Max(20000) widthMm: number;
  @IsNumber() @IsPositive() @Max(1000) thicknessMm: number;
}

export class ReturnSheetsDto {
  @IsUUID() requestId: string;
  @IsInt() @IsPositive() @Max(100000) quantity: number;
}

export class ReturnOffcutDto {
  @IsUUID() requestId: string;
  @IsInt() @IsPositive() @Max(20000) lengthMm: number;
  @IsInt() @IsPositive() @Max(20000) widthMm: number;
  @IsString() @IsNotEmpty() @MaxLength(160) shelfLocation: string;
  @IsOptional() @IsString() @MaxLength(100) colorCode?: string;
}
