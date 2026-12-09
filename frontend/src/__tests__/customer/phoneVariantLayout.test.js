import {
  phoneAxes,
  phoneBoxLabel,
  phoneVariantChoices,
  samePhoneChoice,
  phoneTitleSuffix,
  variantPriceInfo,
  pickVariantAfterTap,
} from '@shared/utils/variantMatrix';

const axes = [
  { name: 'RAM', values: ['6 GB', '8 GB'], hasImages: false },
  { name: 'Storage', values: ['64 GB', '128 GB', '256 GB'], hasImages: false },
  { name: 'Color', values: ['Matte Silver', 'Green'], hasImages: true },
];
const mk = (ram, storage, color, price, salePrice, stock = 5) => ({
  sku: `${ram}-${storage}-${color}`,
  name: `${ram} / ${storage} / ${color}`,
  options: { RAM: ram, Storage: storage, Color: color },
  price, salePrice, stock,
});
const product = {
  name: 'P4x 5G',
  variantOptions: axes,
  variants: [
    mk('6 GB', '128 GB', 'Matte Silver', 38999, 23999),
    mk('8 GB', '128 GB', 'Matte Silver', 43999, 24999),
    mk('6 GB', '64 GB', 'Matte Silver', 30999, 20999),
    mk('6 GB', '128 GB', 'Green', 38999, 25999),
    mk('8 GB', '256 GB', 'Green', 50999, 30999, 0),
  ],
};

describe('phone (Flipkart style) variant helpers', () => {
  test('finds colour / storage / RAM axes, phone layout on', () => {
    const a = phoneAxes(product);
    expect(a.color.name).toBe('Color');
    expect(a.storage.name).toBe('Storage');
    expect(a.ram.name).toBe('RAM');
    expect(a.isPhone).toBe(true);
  });

  test('clothes (Size + Color) are not the phone layout', () => {
    const p = { variantOptions: [{ name: 'Size', values: ['M'] }, { name: 'Color', values: ['Red'], hasImages: true }] };
    expect(phoneAxes(p).isPhone).toBe(false);
  });

  test('box label is Storage + RAM', () => {
    expect(phoneBoxLabel(product, product.variants[0])).toBe('128 GB + 6 GB');
  });

  test('ALL Storage + RAM choices are shown side by side, small to big (not only the chosen colour)', () => {
    const labels = (sel) => phoneVariantChoices(product, sel).map((c) => phoneBoxLabel(product, c.variant));
    expect(labels({ Color: 'Matte Silver' })).toEqual(['64 GB + 6 GB', '128 GB + 6 GB', '128 GB + 8 GB', '256 GB + 8 GB']);
    expect(labels({ Color: 'Green' })).toEqual(['64 GB + 6 GB', '128 GB + 6 GB', '128 GB + 8 GB', '256 GB + 8 GB']);
  });

  test('a box missing in the chosen colour stands for a colour that sells it (so tapping moves the colour)', () => {
    const green = phoneVariantChoices(product, { Color: 'Green' });
    const c64 = green.find((c) => phoneBoxLabel(product, c.variant) === '64 GB + 6 GB');
    expect(c64.inChosenColor).toBe(false);
    expect(c64.variant.options.Color).toBe('Matte Silver');
    const c128 = green.find((c) => phoneBoxLabel(product, c.variant) === '128 GB + 6 GB');
    expect(c128.inChosenColor).toBe(true);
    expect(c128.variant.options.Color).toBe('Green');
  });

  test('selected box = same Storage + RAM whatever the colour', () => {
    expect(samePhoneChoice(product, product.variants[0], product.variants[3])).toBe(true); // 6/128 silver vs 6/128 green
    expect(samePhoneChoice(product, product.variants[0], product.variants[1])).toBe(false);
  });

  test('title suffix: (Colour, Storage) (RAM)', () => {
    expect(phoneTitleSuffix(product, product.variants[0])).toBe('(Matte Silver, 128 GB) (6 GB RAM)');
  });

  test('price info: discount percent from MRP and selling price', () => {
    const p = variantPriceInfo(product.variants[0]);
    expect(p).toMatchObject({ selling: 23999, mrp: 38999, percent: 38, hasDiscount: true });
    expect(variantPriceInfo({ price: 1000, salePrice: 0 })).toMatchObject({ selling: 1000, percent: 0, hasDiscount: false });
  });

  test('tapping a colour keeps RAM + Storage when that colour has them', () => {
    const next = pickVariantAfterTap(product, product.variants[0].options, 'Color', 'Green');
    expect(next.options).toEqual({ RAM: '6 GB', Storage: '128 GB', Color: 'Green' });
  });

  test('tapping a colour without the same RAM/Storage moves to its closest in-stock one', () => {
    const next = pickVariantAfterTap(product, product.variants[1].options, 'Color', 'Green'); // 8GB/128 silver -> green
    expect(next.options.Color).toBe('Green');
    expect(next.stock).toBeGreaterThan(0);
  });
});
