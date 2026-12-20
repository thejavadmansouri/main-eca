import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { CurrencyUnit } from '../common/money';

const SINGLETON = 'singleton';

/** مشخصات مغازه — روی سربرگ همه‌ی برگه‌های چاپی. */
export interface ShopSettingsInput {
  name?: string;
  phone?: string;
  address?: string;
  cardNumber?: string;
  cardHolder?: string;
  footer?: string;
  chequeRateBp?: number;
  chequeRateMode?: 'FLAT' | 'MONTHLY';
  storedUnit?: CurrencyUnit;
  panelUnit?: CurrencyUnit;
  siteUnit?: CurrencyUnit;
  showUnpriced?: boolean;
  watermarkEnabled?: boolean;
  watermarkText?: string;
  watermarkOpacity?: number;
  watermarkPosition?: 'bottom-right' | 'bottom-left' | 'center';
  autoPublishOnline?: boolean;
  shortageNotificationUserIds?: string[];
}

@Injectable()
export class ShopService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * خواندن تنظیمات.
   *
   * اگر ردیف نبود ساخته می‌شود، تا صفحه‌ی چاپ هیچ‌وقت با «تنظیمات پیدا نشد»
   * روبه‌رو نشود — برگه باید حتی روی نصبِ تازه هم چاپ شود.
   */
  async getPublic() {
    const settings = await this.get();
    const {
      shortageNotificationUserIds: _omitShortageIds,
      ...publicView
    } = settings as any;
    return publicView;
  }

  async get() {
    return this.prisma.shopSettings.upsert({
      where: { id: SINGLETON },
      update: {},
      create: { id: SINGLETON },
    });
  }

  async update(input: ShopSettingsInput) {
    const data = {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
      ...(input.address !== undefined ? { address: input.address.trim() } : {}),
      // فاصله و خط تیره‌ی شماره کارت حذف می‌شود تا نمایشش همه‌جا یکدست باشد.
      ...(input.cardNumber !== undefined
        ? { cardNumber: input.cardNumber.replace(/[\s-]/g, '') }
        : {}),
      ...(input.cardHolder !== undefined
        ? { cardHolder: input.cardHolder.trim() }
        : {}),
      ...(input.footer !== undefined ? { footer: input.footer.trim() } : {}),
      ...(input.chequeRateBp !== undefined
        ? { chequeRateBp: input.chequeRateBp }
        : {}),
      ...(input.chequeRateMode !== undefined
        ? { chequeRateMode: input.chequeRateMode }
        : {}),
      ...(input.storedUnit !== undefined
        ? { storedUnit: input.storedUnit }
        : {}),
      ...(input.panelUnit !== undefined ? { panelUnit: input.panelUnit } : {}),
      ...(input.siteUnit !== undefined ? { siteUnit: input.siteUnit } : {}),
      ...(input.showUnpriced !== undefined
        ? { showUnpriced: input.showUnpriced }
        : {}),
      ...(input.watermarkEnabled !== undefined
        ? { watermarkEnabled: input.watermarkEnabled }
        : {}),
      ...(input.watermarkText !== undefined
        ? { watermarkText: input.watermarkText.trim() }
        : {}),
      ...(input.watermarkOpacity !== undefined
        ? { watermarkOpacity: input.watermarkOpacity }
        : {}),
      ...(input.watermarkPosition !== undefined
        ? { watermarkPosition: input.watermarkPosition }
        : {}),
      ...(input.autoPublishOnline !== undefined
        ? { autoPublishOnline: input.autoPublishOnline }
        : {}),
      ...(input.shortageNotificationUserIds !== undefined
        ? {
            shortageNotificationUserIds: [
              ...new Set(
                input.shortageNotificationUserIds
                  .map((id) => id.trim())
                  .filter(Boolean),
              ),
            ],
          }
        : {}),
    };

    return this.prisma.shopSettings.upsert({
      where: { id: SINGLETON },
      update: data,
      create: { id: SINGLETON, ...data },
    });
  }
}
