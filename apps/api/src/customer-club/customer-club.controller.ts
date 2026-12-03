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
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Public } from '../auth/decorators/public.decorator';

@Controller('customer-club')
export class CustomerClubController {
  constructor(private readonly clubService: CustomerClubService) {}

  @Public()
  @Get('tiers')
  async getTiers() {
    return this.clubService.getTiers();
  }

  @UseGuards(JwtAuthGuard)
  @Post('tiers')
  async createTier(@Body() dto: UpdateLoyaltyTierDto) {
    return this.clubService.createTier(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Put('tiers/:id')
  async updateTier(@Param('id') id: string, @Body() dto: UpdateLoyaltyTierDto) {
    return this.clubService.updateTier(id, dto);
  }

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

  @UseGuards(JwtAuthGuard)
  @Put('settings')
  async updateSettings(@Body() dto: UpdateClubSettingsDto) {
    return this.clubService.updateSettings(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('customers/:id/wallet')
  async getCustomerClubProfile(@Param('id') customerId: string) {
    return this.clubService.getCustomerClubProfile(customerId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('customers/:id/adjust-points')
  async adjustCustomerPoints(
    @Param('id') customerId: string,
    @Body() dto: AdjustCustomerPointsDto,
  ) {
    return this.clubService.adjustCustomerPoints(customerId, dto);
  }
}
