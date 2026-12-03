import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { DesignLibraryService } from './design-library.service';
import { SaveDesignTemplateDto, UpdateDesignTemplateDto } from './dto/design-library.dto';

@Controller('design-library')
export class DesignLibraryController {
  constructor(private readonly service: DesignLibraryService) {}

  @Get('templates')
  list(
    @Query('family') family?: string,
    @Query('style') style?: string,
    @Query('q') q?: string,
  ) {
    return this.service.list({ family, style, q });
  }

  @Get('templates/:code')
  getByCode(@Param('code') code: string) {
    return this.service.getByCode(code);
  }

  @Post('templates')
  @Roles(Role.ADMIN, Role.MANAGER)
  save(@Body() dto: SaveDesignTemplateDto, @Req() req: any) {
    const user = req?.user;
    return this.service.save(dto, {
      userId: user?.userId || user?.id,
      fullName: user?.fullName,
      username: user?.username,
    });
  }

  @Patch('templates/:id')
  @Roles(Role.ADMIN, Role.MANAGER)
  update(@Param('id') id: string, @Body() dto: UpdateDesignTemplateDto) {
    return this.service.update(id, dto);
  }

  @Delete('templates/:id')
  @Roles(Role.ADMIN, Role.MANAGER)
  archive(@Param('id') id: string) {
    return this.service.archive(id);
  }
}
