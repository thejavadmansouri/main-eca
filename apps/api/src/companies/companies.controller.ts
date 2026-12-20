import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { ActivateContractDto, ModuleContractDto } from './module-contract.dto';
import { CompaniesService } from './companies.service';

class CreateCompanyDto {
  @IsString() @MaxLength(40) code: string;
  @IsString() @MaxLength(160) name: string;
  @IsOptional() @IsString() @MaxLength(200) legalName?: string;
  @IsOptional() @IsString() @MaxLength(40) nationalId?: string;
  @IsOptional() @IsString() @MaxLength(40) economicCode?: string;
  @IsOptional() @IsString() @MaxLength(40) registrationNo?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(120) email?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @IsOptional() @IsString() @MaxLength(16) currency?: string;
}

class UpdateCompanyDto {
  @IsOptional() @IsString() @MaxLength(160) name?: string;
  @IsOptional() @IsString() @MaxLength(200) legalName?: string;
  @IsOptional() @IsString() @MaxLength(40) nationalId?: string;
  @IsOptional() @IsString() @MaxLength(40) economicCode?: string;
  @IsOptional() @IsString() @MaxLength(40) registrationNo?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(120) email?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @IsOptional() @IsString() @MaxLength(16) currency?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class CreateBranchDto {
  @IsString() @MaxLength(40) code: string;
  @IsString() @MaxLength(120) name: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsBoolean() isMain?: boolean;
}

class CreateFiscalYearDto {
  @IsString() @MaxLength(40) code: string;
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsString() @MaxLength(40) startDate: string;
  @IsString() @MaxLength(40) endDate: string;
  @IsOptional() @IsBoolean() isCurrent?: boolean;
  @IsOptional() @IsInt() @Min(0) year?: number;
}

@Controller('companies')
export class CompaniesController {
  constructor(private service: CompaniesService) {}

  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get('installation/modules')
  async installationModules() {
    const id = process.env.KARDO_LICENSE_COMPANY_ID;
    return { modules: id === undefined ? null : (await this.service.activeModules(id.trim())).modules };
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get(':id')
  findById(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Roles(Role.ADMIN)
  @Get(':id/active-modules')
  activeModules(@Param('id') id: string) {
    return this.service.activeModules(id);
  }

  @Roles(Role.ADMIN)
  @Post(':id/module-contracts/:contractId/activation')
  activate(@Param('id') id: string, @Param('contractId') contractId: string, @Body() dto: ActivateContractDto) {
    return this.service.activate(id, contractId, dto);
  }

  @Roles(Role.ADMIN)
  @Get(':id/module-contracts')
  contracts(@Param('id') id: string) {
    return this.service.contracts(id);
  }

  @Roles(Role.ADMIN)
  @Post(':id/module-contracts')
  saveContract(@Param('id') id: string, @Body() dto: ModuleContractDto) {
    return this.service.saveContract(id, dto);
  }

  @Roles(Role.ADMIN)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  @Post()
  create(@Body() dto: CreateCompanyDto) {
    return this.service.create(dto);
  }

  @Roles(Role.ADMIN)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCompanyDto) {
    return this.service.update(id, dto);
  }

  @Roles(Role.ADMIN)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  @Post(':id/branches')
  createBranch(@Param('id') id: string, @Body() dto: CreateBranchDto) {
    return this.service.createBranch(id, dto as any);
  }

  @Roles(Role.ADMIN)
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  @Post(':id/fiscal-years')
  createFiscalYear(@Param('id') id: string, @Body() dto: CreateFiscalYearDto) {
    return this.service.createFiscalYear(id, dto as any);
  }
}
