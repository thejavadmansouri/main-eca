import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { CustomerClubService } from './customer-club.service';
import {
  UpdateLoyaltyTierDto,
  UpdateClubSettingsDto,
  AdjustCustomerPointsDto,
} from './dto/customer-club.dto';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { Public } from '../auth/decorators/public.decorator';

@Controller('customer-club')
export class CustomerClubController {
  constructor(private readonly clubService: CustomerClubService) {}

  @Public()
  @Get('tiers')
  async getTiers() {
    return this.clubService.getTiers();
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @UseGuards(JwtAuthGuard)
  @Post('tiers')
  async createTier(@Body() dto: UpdateLoyaltyTierDto) {
    return this.clubService.createTier(dto);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @UseGuards(JwtAuthGuard)
  @Put('tiers/:id')
  async updateTier(@Param('id') id: string, @Body() dto: UpdateLoyaltyTierDto) {
    return this.clubService.updateTier(id, dto);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @UseGuards(JwtAuthGuard)
  @Delete('tiers/:id')
  async deleteTier(@Param('id') id: string) {
    return this.clubService.deleteTier(id);
  }

  @Public()
  @Get('settings')
  async getSettings() {
    return this.clubService.getSettings();
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @UseGuards(JwtAuthGuard)
  @Put('settings')
  async updateSettings(@Body() dto: UpdateClubSettingsDto) {
    return this.clubService.updateSettings(dto);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @UseGuards(JwtAuthGuard)
  @Get('customers/:id/wallet')
  async getCustomerClubProfile(@Param('id') customerId: string) {
    return this.clubService.getCustomerClubProfile(customerId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @UseGuards(JwtAuthGuard)
  @Post('customers/:id/adjust-points')
  async adjustCustomerPoints(
    @Param('id') customerId: string,
    @Body() dto: AdjustCustomerPointsDto,
  ) {
    return this.clubService.adjustCustomerPoints(customerId, dto);
  }
}
