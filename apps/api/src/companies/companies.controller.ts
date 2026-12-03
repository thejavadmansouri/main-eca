import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { ActivateContractDto, ModuleContractDto } from './module-contract.dto';
import { CompaniesService } from './companies.service';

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
  @Post()
  create(@Body() dto: any) {
    return this.service.create(dto);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: any) {
    return this.service.update(id, dto);
  }

  @Roles(Role.ADMIN)
  @Post(':id/branches')
  createBranch(@Param('id') id: string, @Body() dto: any) {
    return this.service.createBranch(id, dto);
  }

  @Roles(Role.ADMIN)
  @Post(':id/fiscal-years')
  createFiscalYear(@Param('id') id: string, @Body() dto: any) {
    return this.service.createFiscalYear(id, dto);
  }
}
