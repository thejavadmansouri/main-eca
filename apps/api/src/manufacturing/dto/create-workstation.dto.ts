import { IsBoolean, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateWorkstationDto {
  @IsString()
  code!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsNumber()
  hourlyRate?: number;

  @IsOptional()
  @IsNumber()
  capacityMinutesPerDay?: number;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsBoolean()
  isDedicatedMachineStation?: boolean;
}
