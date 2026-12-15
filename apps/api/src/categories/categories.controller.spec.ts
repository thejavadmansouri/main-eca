import { ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { ROLES_KEY } from '../auth/roles.decorator';
import { CategoriesController } from './categories.controller';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

describe('CategoriesController RBAC & DTOs (#66)', () => {
  const reflector = new Reflector();

  it('enforces @Roles on findAll and mutating handlers', () => {
    const findAllRoles = reflector.get<Role[]>(
      ROLES_KEY,
      CategoriesController.prototype.findAll,
    );
    expect(findAllRoles).toEqual(
      expect.arrayContaining([Role.ADMIN, Role.MANAGER, Role.SALES, Role.STAFF]),
    );

    for (const handler of ['create', 'update', 'delete'] as const) {
      const roles = reflector.get<Role[]>(
        ROLES_KEY,
        CategoriesController.prototype[handler],
      );
      expect(roles).toEqual([Role.ADMIN, Role.MANAGER]);
    }
  });

  it('rejects unknown fields and invalid names via ValidationPipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    const ok = await pipe.transform(
      { name: 'ترمز', code: 'BRK' },
      { metatype: CreateCategoryDto, type: 'body' },
    );
    expect(ok).toMatchObject({ name: 'ترمز', code: 'BRK' });

    await expect(
      pipe.transform(
        { name: '', extra: 1 },
        { metatype: CreateCategoryDto, type: 'body' },
      ),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      pipe.transform(
        { unknownField: 'x' },
        { metatype: UpdateCategoryDto, type: 'body' },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });
});
