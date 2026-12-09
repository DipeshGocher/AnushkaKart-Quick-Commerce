import React from 'react';
import { cn } from '@/lib/utils';
import {
  matchingVariants,
  phoneAxes,
  phoneBoxLabel,
  phoneVariantBoxes,
  pickVariantAfterTap,
  resolveVariant,
  swatchOf,
  variantInStock,
  variantPriceInfo,
} from '@shared/utils/variantMatrix';
import { applyCloudinaryTransform, IMAGE_PRESETS } from '@/core/utils/imageUtils';

const inr = (n) => Number(n || 0).toLocaleString('en-IN');

/**
 * Phone page variants (Flipkart style), two blocks:
 *   1. "Selected Color: Matte Silver" + one photo card per colour
 *   2. "Variant: 128 GB + 6 GB" + one box per variant of that colour (Storage + RAM, discount, MRP, price)
 * Tapping a colour keeps the chosen Storage / RAM when that colour has it (else the closest one) and the
 * boxes below change to that colour's variants and prices. Tapping a box keeps the colour.
 */
export default function PhoneVariantPicker({ product, selectedVariant, onSelect }) {
  const { color } = phoneAxes(product);
  const selection = selectedVariant?.options || {};
  const chosen = resolveVariant(product, selection) || selectedVariant;

  const colorPhoto = (value) => {
    const v = matchingVariants(product, { [color.name]: value }).find((x) => (x.images || [])[0]);
    return v ? v.images[0] : null;
  };

  const tapColor = (value) => {
    const next = pickVariantAfterTap(product, selection, color.name, value);
    if (next) onSelect(next);
  };

  const boxes = phoneVariantBoxes(product, selection);

  return (
    <div className="space-y-4" data-testid="phone-variant-picker">
      {color && (
        <div data-testid="phone-colors">
          <p className="mb-2.5 text-[15px] text-gray-900">
            Selected {color.name}: <span className="font-bold" data-testid="phone-color-name">{selection[color.name] || ''}</span>
          </p>
          <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
            {color.values.map((value) => {
              const isSelected = String(selection[color.name] || '').toLowerCase() === String(value).toLowerCase();
              const list = matchingVariants(product, { [color.name]: value });
              const soldOut = list.length > 0 && !list.some(variantInStock);
              const photo = colorPhoto(value);
              const dot = swatchOf(value);
              return (
                <button
                  key={value}
                  type="button"
                  title={value}
                  aria-label={value}
                  data-testid={`phone-color-${value}`}
                  data-state={isSelected ? 'selected' : soldOut ? 'soldout' : 'available'}
                  onClick={() => tapColor(value)}
                  className={cn(
                    'relative flex h-[76px] w-[64px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1 transition-all',
                    isSelected ? 'border-[3px] border-gray-700' : 'border-2 border-gray-300',
                    soldOut && !isSelected && 'opacity-50',
                  )}
                >
                  {photo ? (
                    <img src={applyCloudinaryTransform(photo, IMAGE_PRESETS.ICON)} alt={value} className="h-full w-full object-contain" />
                  ) : (
                    <span className="flex flex-col items-center gap-1 px-0.5 text-center text-[10px] font-semibold leading-tight text-gray-700">
                      {dot && <span className="h-5 w-5 rounded-full border border-gray-300" style={{ backgroundColor: dot }} />}
                      {value}
                    </span>
                  )}
                  {soldOut && <span className="absolute inset-x-0 bottom-0 bg-white/90 text-center text-[9px] font-bold text-red-500">Sold out</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div data-testid="phone-variants">
        <p className="mb-2.5 text-[15px] text-gray-900">
          Variant: <span className="font-bold" data-testid="phone-variant-name">{chosen ? phoneBoxLabel(product, chosen) : ''}</span>
        </p>
        <div className="grid grid-cols-2 gap-3">
          {boxes.map((v) => {
            const isSelected = chosen && (v.sku ? v.sku === chosen.sku : v.name === chosen.name);
            const soldOut = !variantInStock(v);
            const p = variantPriceInfo(v);
            return (
              <button
                key={v.sku || v.name}
                type="button"
                data-testid={`phone-variant-${phoneBoxLabel(product, v)}`}
                data-state={isSelected ? 'selected' : soldOut ? 'soldout' : 'available'}
                onClick={() => onSelect(v)}
                className={cn(
                  'rounded-xl border bg-white px-3 py-2.5 text-left transition-all',
                  isSelected ? 'border-2 border-gray-700 bg-gray-50' : 'border-gray-300',
                  soldOut && !isSelected && 'opacity-60',
                )}
              >
                <span className="block text-[14px] font-bold text-gray-900">{phoneBoxLabel(product, v)}</span>
                {p.hasDiscount && (
                  <span className="mt-1 flex items-center gap-1.5 text-[12px]">
                    <span className="font-bold text-green-700">↓{p.percent}%</span>
                    <span className="text-gray-500 line-through">{inr(p.mrp)}</span>
                  </span>
                )}
                <span className="mt-0.5 block text-[15px] font-extrabold text-gray-900">₹{inr(p.selling)}</span>
                {soldOut && <span className="block text-[11px] font-bold text-red-500">Sold out</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
