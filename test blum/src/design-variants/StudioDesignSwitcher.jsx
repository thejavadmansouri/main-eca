import React from 'react';
import { Layers } from 'lucide-react';
import { STUDIO_DESIGN_VARIANTS, getDesignVariantMeta } from './studioVariants';

export function StudioDesignSwitcher({ variant = 'current', onChange }) {
  const activeMeta = getDesignVariantMeta(variant);

  return (
    <div
      className="studio-design-switcher no-print"
      data-testid="studio-design-switcher"
      dir="rtl"
    >
      <div className="studio-design-switcher__group">
        <span className="studio-design-switcher__title">
          <Layers size={13} aria-hidden="true" />
          <span>پیش‌نمایش طراحی:</span>
        </span>
        <div
          role="radiogroup"
          aria-label="انتخاب نسخه طراحی استودیو کاردو دیزاین"
          className="studio-design-switcher__pills"
        >
          {STUDIO_DESIGN_VARIANTS.map((item) => {
            const isSelected = activeMeta.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                data-testid={`design-variant-btn-${item.id}`}
                title={item.skillName}
                onClick={() => onChange?.(item.id)}
                className="studio-design-switcher__btn"
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      <div
        className="studio-design-switcher__meta"
        data-testid="studio-active-skill-label"
        aria-live="polite"
      >
        <span className="studio-design-switcher__badge">
          {activeMeta.id === 'current' ? 'مبنا' : `طرح ${activeMeta.shortLabel}`}
        </span>
        <span className="studio-design-switcher__skill">{activeMeta.skillName}</span>
      </div>
    </div>
  );
}
