import React from 'react';
import { cn } from '@/lib/utils';
import {
  matchingVariants,
  phoneAxes,
  phoneBoxLabel,
  phoneVariantChoices,
  pickVariantAfterTap,
  resolveVariant,
  samePhoneChoice,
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
  const { color, storage, ram, others } = phoneAxes(product);
  const hasBoxes = Boolean(storage || ram || (others && others.length > 0)); // a product with only a colour has no variant boxes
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

  const boxes = phoneVariantChoices(product, selection);

  return (
    <div className="space-y-3" data-testid="phone-variant-picker">
      {color && (
        <div data-testid="phone-colors">
          <p className="mb-2 text-[13px] text-gray-900">
            <span className="font-bold">Selected {color.name}:</span> <span data-testid="phone-color-name">{selection[color.name] || ''}</span>
          </p>
          <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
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
                    'relative flex h-[56px] w-[48px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-0.5 transition-all',
                    isSelected ? 'border-2 border-gray-800' : 'border border-gray-300',
                    soldOut && !isSelected && 'opacity-50',
                  )}
                >
                  {photo ? (
                    <img src={applyCloudinaryTransform(photo, IMAGE_PRESETS.ICON)} alt={value} className="h-full w-full object-contain" />
                  ) : (
                    <span className="flex flex-col items-center gap-1 px-0.5 text-center text-[9px] font-semibold leading-tight text-gray-700">
                      {dot && <span className="h-4 w-4 rounded-full border border-gray-300" style={{ backgroundColor: dot }} />}
                      {value}
                    </span>
                  )}
                  {soldOut && <span className="absolute inset-x-0 bottom-0 bg-white/90 text-center text-[8px] font-bold text-red-500">Sold out</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {hasBoxes && (
      <div data-testid="phone-variants">
        <p className="mb-2 text-[13px] text-gray-900">
          <span className="font-bold">Variant:</span> <span data-testid="phone-variant-name">{chosen ? phoneBoxLabel(product, chosen) : ''}</span>
        </p>
        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {boxes.map(({ variant: v, inStock }) => {
            const isSelected = chosen && samePhoneChoice(product, v, chosen);
            const soldOut = !inStock;
            const p = variantPriceInfo(v);
            return (
              <button
                key={v.sku || v.name}
                type="button"
                data-testid={`phone-variant-${phoneBoxLabel(product, v)}`}
                data-state={isSelected ? 'selected' : soldOut ? 'soldout' : 'available'}
                onClick={() => onSelect(v)}
                className={cn(
                  'min-w-[92px] shrink-0 rounded-lg border bg-white px-2.5 py-1 text-left leading-tight transition-all',
                  isSelected ? 'border-2 border-gray-800 bg-gray-50' : 'border-gray-300',
                  soldOut && !isSelected && 'opacity-60',
                )}
              >
                <span className="block text-[12px] font-bold leading-tight text-gray-900">{phoneBoxLabel(product, v)}</span>
                {p.hasDiscount && (
                  <span className="flex items-center gap-1 text-[10px] leading-tight">
                    <span className="font-bold text-green-700">↓{p.percent}%</span>
                    <span className="text-gray-500 line-through">{inr(p.mrp)}</span>
                  </span>
                )}
                <span className="block text-[12px] font-extrabold leading-tight text-gray-900">₹{inr(p.selling)}</span>
                {soldOut && <span className="block text-[10px] font-bold text-red-500">Sold out</span>}
              </button>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}

/** Same look for a product whose variants are a plain list ("1 piece", "500 g"): one box per variant. */
export function FlatVariantPicker({ variants, selectedVariant, onSelect }) {
  const list = (variants || []).filter((v) => v && v.name);
  if (list.length === 0) return null;
  const chosen = list.find((v) => (selectedVariant?.sku && v.sku === selectedVariant.sku) || v.name === selectedVariant?.name) || null;
  return (
    <div data-testid="flat-variants">
      <p className="mb-2 text-[13px] text-gray-900">
        <span className="font-bold">Variant:</span> <span data-testid="flat-variant-name">{chosen?.name || ''}</span>
      </p>
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {list.map((v, i) => {
          const isSelected = chosen === v;
          const soldOut = typeof v.stock === "number" && v.stock <= 0;
          const p = variantPriceInfo(v);
          return (
            <button
              key={v.sku || `${v.name}-${i}`}
              type="button"
              data-testid={`flat-variant-${v.name}`}
              data-state={isSelected ? "selected" : soldOut ? "soldout" : "available"}
              onClick={() => onSelect(v)}
              className={cn(
                "min-w-[92px] shrink-0 rounded-lg border bg-white px-2.5 py-1 text-left leading-tight transition-all",
                isSelected ? "border-2 border-gray-800 bg-gray-50" : "border-gray-300",
                soldOut && !isSelected && "opacity-60",
              )}
            >
              <span className="block text-[12px] font-bold leading-tight text-gray-900">{v.name}</span>
              {p.hasDiscount && (
                <span className="flex items-center gap-1 text-[10px] leading-tight">
                  <span className="font-bold text-green-700">↓{p.percent}%</span>
                  <span className="text-gray-500 line-through">{inr(p.mrp)}</span>
                </span>
              )}
              {p.selling > 0 && <span className="block text-[12px] font-extrabold leading-tight text-gray-900">₹{inr(p.selling)}</span>}
              {soldOut && <span className="block text-[10px] font-bold text-red-500">Sold out</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
