import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { ROLES_KEY } from '../auth/roles.decorator';
import { DesignPhotoAnalyzerService } from './design-photo-analyzer.service';
import { AnalyzeDesignPhotoDto } from './dto/wood-industry.dto';
import { WORKSHOP_STATION_ORDER } from './piece-routing';
import { WoodIndustryController } from './wood-industry.controller';

function expectCanonicalStationOrder(stations: string[]) {
  expect(stations.length).toBeGreaterThan(0);
  const indices = stations.map((code) => WORKSHOP_STATION_ORDER.indexOf(code));
  expect(indices.every((i) => i >= 0)).toBe(true);
  for (let i = 1; i < indices.length; i++) {
    expect(indices[i]).toBeGreaterThan(indices[i - 1]);
  }
}

describe('DesignPhotoAnalyzerService', () => {
  let service: DesignPhotoAnalyzerService;
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    service = new DesignPhotoAnalyzerService();
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  describe('Heuristic analysis', () => {
    it('identifies arched dark+oak coffee bar from visual hints alone with inset doors and full luxury workshop route', async () => {
      const result = await service.analyzeDesignPhoto({
        visualHints: {
          widthPx: 900,
          heightPx: 1200,
          aspectRatio: 0.75,
          isDarkDominant: true,
          hasWarmWood: true,
          isWhiteDominant: false,
          dominantHex: '#23201e',
        },
      });

      expect(result.mode).toBe('heuristic');
      expect(result.templateId).toBe('ut_coffee_bar_arched');
      expect(result.unitType).toBe('coffee_bar');
      expect(result.categoryId).toBe('coffee_bar');
      expect(result.title).toContain('کافی‌بار آرک‌دار');
      expect(result.dimensions).toEqual({
        width: 1200,
        height: 2150,
        depth: 500,
        upperDepth: 340,
      });
      expect(result.overlayMode).toBe('inset');
      expect(result.features.hasArch).toBe(true);
      expect(result.features.hasGlassDoors).toBe(true);
      expect(result.features.hasLedLiner).toBe(true);
      expect(result.features.hasStemwareRack).toBe(true);
      expect(result.features.hasScallopedPlinth).toBe(true);
      expect(result.features.hasVeneerWood).toBe(true);

      expect(result.suggestedStations).toEqual(
        expect.arrayContaining([
          'SAW',
          'VENEER_PRESS',
          'CNC',
          'SANDING',
          'GLASS',
          'ASSM',
          'QC_PACK',
          'LOAD',
        ]),
      );
      expect(result.suggestedStations).not.toContain('PAINT');
      expectCanonicalStationOrder(result.suggestedStations);
      expect(result.detectedFeaturesFa.length).toBeGreaterThan(0);
      expect(result.productionNotesFa.length).toBeGreaterThan(0);
    });

    it('identifies arched coffee bar from Persian hint (کافی‌بار آرک‌دار با شیشه و گیلاس‌خور)', async () => {
      const result = await service.analyzeDesignPhoto({
        hint: 'کافی‌بار آرک‌دار شیشه‌خور با گیلاس‌خور و روکش بلوط',
      });

      expect(result.mode).toBe('heuristic');
      expect(result.templateId).toBe('ut_coffee_bar_arched');
      expect(result.overlayMode).toBe('inset');
      expect(result.suggestedStations).toEqual(
        expect.arrayContaining([
          'SAW',
          'VENEER_PRESS',
          'CNC',
          'SANDING',
          'GLASS',
          'ASSM',
          'QC_PACK',
          'LOAD',
        ]),
      );
      expect(result.suggestedStations).not.toContain('PAINT');
      expectCanonicalStationOrder(result.suggestedStations);
    });

    it('identifies office desk from Persian/English hint', async () => {
      const result = await service.analyzeDesignPhoto({
        hint: 'میز کار اداری مدرن ۳ کشو',
      });

      expect(result.mode).toBe('heuristic');
      expect(result.templateId).toBe('ut_desk_office');
      expect(result.unitType).toBe('desk_office');
      expect(result.categoryId).toBe('desks_tables');
      expect(result.features.hasDrawers).toBe(true);
      expect(result.features.drawerCount).toBe(3);
      expect(result.suggestedStations).toEqual(
        expect.arrayContaining(['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK', 'LOAD']),
      );
      expectCanonicalStationOrder(result.suggestedStations);
    });

    it('identifies dining table with veneer press route (without paint)', async () => {
      const result = await service.analyzeDesignPhoto({
        hint: 'میز ناهارخوری ۸ نفره چوب بلوط',
      });

      expect(result.mode).toBe('heuristic');
      expect(result.templateId).toBe('ut_table_dining');
      expect(result.unitType).toBe('table_dining');
      expect(result.categoryId).toBe('desks_tables');
      expect(result.features.hasVeneerWood).toBe(true);
      expect(result.finishId).toBe('finish_veneer_press');
      expect(result.suggestedStations).toEqual(
        expect.arrayContaining(['SAW', 'VENEER_PRESS', 'SANDING', 'ASSM', 'QC_PACK', 'LOAD']),
      );
      expect(result.suggestedStations).not.toContain('PAINT');
      expectCanonicalStationOrder(result.suggestedStations);
    });

    it('identifies waterproof PVC bathroom vanity', async () => {
      const result = await service.analyzeDesignPhoto({
        hint: 'کابینت روشویی سرویس بهداشتی ضدآب',
      });

      expect(result.mode).toBe('heuristic');
      expect(result.templateId).toBe('ut_bathroom_vanity');
      expect(result.unitType).toBe('bathroom_vanity');
      expect(result.categoryId).toBe('vanity_entry');
      expect(result.carcassMaterialId).toBe('pvc_16');
      expect(result.doorMaterialId).toBe('pvc_16');
      expect(result.suggestedStations).toEqual(
        expect.arrayContaining(['SAW', 'CNC', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK', 'LOAD']),
      );
      expectCanonicalStationOrder(result.suggestedStations);
    });

    it('identifies commercial reception counter with miter 45 and LED liner', async () => {
      const result = await service.analyzeDesignPhoto({
        hint: 'کانتر پذیرش مدرن با نور مخفی و فارسی ۴۵ درجه',
      });

      expect(result.mode).toBe('heuristic');
      expect(result.templateId).toBe('ut_reception_counter');
      expect(result.unitType).toBe('reception_counter');
      expect(result.categoryId).toBe('commercial_counter');
      expect(result.features.hasMiter45).toBe(true);
      expect(result.features.hasLedLiner).toBe(true);
      expect(result.suggestedStations).toEqual(
        expect.arrayContaining(['SAW', 'CNC', 'MITER', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK', 'LOAD']),
      );
      expectCanonicalStationOrder(result.suggestedStations);
    });

    it('identifies vacuum membrane unit and routes through CNC, SANDING, GLUE, VACUUM', async () => {
      const result = await service.analyzeDesignPhoto({
        hint: 'کابینت زمینی درب وکیوم ممبران کلاسیک',
      });

      expect(result.mode).toBe('heuristic');
      expect(result.finishId).toBe('finish_vacuum');
      expect(result.doorMaterialId).toBe('raw_18');
      expect(result.doorStyle).not.toBe('flat');
      expect(result.suggestedStations).toEqual(
        expect.arrayContaining(['SAW', 'CNC', 'SANDING', 'GLUE', 'VACUUM', 'ASSM', 'QC_PACK', 'LOAD']),
      );
      expect(result.suggestedStations).not.toContain('EDGE');
      expect(result.suggestedStations).not.toContain('PAINT');
      expectCanonicalStationOrder(result.suggestedStations);
    });

    it('identifies wide low image without text hint as TV console', async () => {
      const result = await service.analyzeDesignPhoto({
        visualHints: {
          widthPx: 1800,
          heightPx: 900,
          aspectRatio: 2.0,
          hasWarmWood: true,
        },
      });

      expect(result.mode).toBe('heuristic');
      expect(result.templateId).toBe('ut_tv_console');
      expect(result.categoryId).toBe('tv_console');
      expectCanonicalStationOrder(result.suggestedStations);
    });
  });

  describe('Vision provider calls and safe fallback', () => {
    it('stays in heuristic mode and does not call fetch when no API key is configured', async () => {
      const fetchSpy = jest.fn();
      global.fetch = fetchSpy as any;

      const result = await service.analyzeDesignPhoto({
        imageBase64: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        hint: 'میز کار اداری',
      });

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(result.mode).toBe('heuristic');
      expect(result.templateId).toBe('ut_desk_office');
    });

    it('uses Gemini when GEMINI_API_KEY and imageBase64 are provided and normalizes output', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini-key';
      const fetchSpy = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      confidence: 0.94,
                      templateId: 'ut_coffee_bar_arched',
                      title: 'کافی‌بار آرک‌دار شیشه‌خور',
                      dimensions: { width: 1250, height: 2200, depth: 520, upperDepth: 350 },
                      overlayMode: 'inset',
                      doorStyle: 'arch',
                      carcassMaterialId: 'oak_18',
                      doorMaterialId: 'raw_18',
                      finishId: 'finish_veneer_press',
                      features: {
                        hasArch: true,
                        hasGlassDoors: true,
                        hasLedLiner: true,
                        hasStemwareRack: true,
                        hasScallopedPlinth: true,
                        hasMiter45: false,
                        hasVeneerWood: true,
                        hasDrawers: true,
                        drawerCount: 2,
                      },
                    }),
                  },
                ],
              },
            },
          ],
        }),
      });
      global.fetch = fetchSpy as any;

      const result = await service.analyzeDesignPhoto({
        imageBase64: 'data:image/png;base64,iVBORw0KGgo=',
        hint: 'coffee bar',
      });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toContain('gemini-2.5-flash:generateContent');
      expect(result.mode).toBe('gemini');
      expect(result.confidence).toBe(0.94);
      expect(result.templateId).toBe('ut_coffee_bar_arched');
      expect(result.dimensions.width).toBe(1250);
      expect(result.suggestedStations).toEqual(
        expect.arrayContaining([
          'SAW',
          'VENEER_PRESS',
          'CNC',
          'SANDING',
          'GLASS',
          'ASSM',
          'QC_PACK',
          'LOAD',
        ]),
      );
      expect(result.suggestedStations).not.toContain('PAINT');
      expectCanonicalStationOrder(result.suggestedStations);
    });

    it('falls back safely to heuristic when Gemini fetch fails', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini-key';
      const fetchSpy = jest.fn().mockRejectedValue(new Error('network timeout'));
      global.fetch = fetchSpy as any;

      const result = await service.analyzeDesignPhoto({
        imageBase64: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        hint: 'میز ناهارخوری چوبی',
      });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(result.mode).toBe('heuristic');
      expect(result.templateId).toBe('ut_table_dining');
      expectCanonicalStationOrder(result.suggestedStations);
    });

    it('uses OpenAI when OPENAI_API_KEY is set (without Gemini) and falls back safely on HTTP error', async () => {
      process.env.OPENAI_API_KEY = 'test-openai-key';
      const okFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  confidence: 0.91,
                  templateId: 'ut_reception_counter',
                  title: 'کانتر پذیرش مدرن',
                  dimensions: { width: 2200, height: 1100, depth: 650 },
                  overlayMode: 'full_overlay',
                  doorStyle: 'fluted',
                  carcassMaterialId: 'white_16',
                  doorMaterialId: 'walnut_18',
                  finishId: 'finish_polyurethane',
                  features: {
                    hasArch: false,
                    hasGlassDoors: false,
                    hasLedLiner: true,
                    hasStemwareRack: false,
                    hasScallopedPlinth: false,
                    hasMiter45: true,
                    hasVeneerWood: false,
                    hasDrawers: true,
                    drawerCount: 2,
                  },
                }),
              },
            },
          ],
        }),
      });
      global.fetch = okFetch as any;

      const okRes = await service.analyzeDesignPhoto({
        imageBase64: 'iVBORw0KGgo=',
        mimeType: 'image/png',
      });
      expect(okRes.mode).toBe('openai');
      expect(okRes.templateId).toBe('ut_reception_counter');
      expectCanonicalStationOrder(okRes.suggestedStations);

      // Now simulate HTTP 503 failure -> safe heuristic fallback
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
      }) as any;

      const fallbackRes = await service.analyzeDesignPhoto({
        imageBase64: 'iVBORw0KGgo=',
        hint: 'کانتر پذیرش',
      });
      expect(fallbackRes.mode).toBe('heuristic');
      expect(fallbackRes.templateId).toBe('ut_reception_counter');
    });
  });

  describe('DTO ValidationPipe and controller RBAC', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    it('accepts valid AnalyzeDesignPhotoDto with nested visualHints', async () => {
      const payload = {
        imageBase64: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        mimeType: 'image/jpeg',
        hint: 'کافی‌بار آرک‌دار',
        visualHints: {
          widthPx: 1000,
          heightPx: 1400,
          aspectRatio: 0.71,
          isDarkDominant: true,
          hasWarmWood: true,
          isWhiteDominant: false,
          dominantHex: '#1f1c1a',
        },
      };

      const validated = await pipe.transform(payload, {
        type: 'body',
        metatype: AnalyzeDesignPhotoDto,
      });

      expect(validated).toBeInstanceOf(AnalyzeDesignPhotoDto);
      expect(validated.hint).toBe('کافی‌بار آرک‌دار');
      expect(validated.visualHints?.isDarkDominant).toBe(true);
    });

    it('rejects unknown top-level fields and invalid nested visualHints', async () => {
      await expect(
        pipe.transform(
          {
            hint: 'میز کار',
            injectedField: 'evil',
          },
          { type: 'body', metatype: AnalyzeDesignPhotoDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            visualHints: {
              aspectRatio: -2,
              isDarkDominant: 'not-a-boolean',
            },
          },
          { type: 'body', metatype: AnalyzeDesignPhotoDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            visualHints: {
              extraNestedField: 123,
            },
          },
          { type: 'body', metatype: AnalyzeDesignPhotoDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('grants ADMIN, MANAGER, STAFF, SALES access to POST ai/analyze-design-photo', () => {
      const reflector = new Reflector();
      const roles = reflector.get<Role[]>(
        ROLES_KEY,
        WoodIndustryController.prototype.analyzeDesignPhoto,
      );
      expect(roles).toEqual(
        expect.arrayContaining([Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES]),
      );
    });
  });
});
