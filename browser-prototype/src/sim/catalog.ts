/** Åsland Superstore catalog. Invented Port Verran SKUs only (interfaces section 8). */
export const SKUS = [
  'SHELF-70',
  'DESK-120',
  'SOFA-300',
  'WARD-210',
  'MIRR-80',
  'LAMP-40',
  'BIRCH-PALLET',
  'BISTRO-PLATE',
  'CUP-06',
] as const;
export type Sku = (typeof SKUS)[number];

/** Where units physically sit. BAY_1 splits into lower and upper racks because water only reaches the lower ones. */
export const STOCK_LOCATIONS = ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'BAY1_LOW', 'BAY1_HIGH', 'BAY2', 'BISTRO', 'MARKET', 'SECOND'] as const;
export type StockLoc = (typeof STOCK_LOCATIONS)[number];

export type Category = 'shelving' | 'desks' | 'sofas' | 'wardrobes' | 'mirrors' | 'lamps' | 'birch' | 'bistro' | 'cups';

export interface SkuSpec {
  sku: Sku;
  name: string;
  /** What it says on the tag, in the biggest letters. */
  title: string;
  finish: string;
  home: string;
  category: Category;
  /** Reference shelf price in cents. Unit cost is derived from it via the gross margin. */
  refPrice: number;
  /** The face shoppers pick from, and where it is refilled from. */
  pickLoc: StockLoc;
  reserveLoc: StockLoc | null;
  shelfCap: number;
  reserveCap: number;
  perPallet: number;
  /** Share of basket lines. Together with prices these give the ~$85 mean basket in spec section 3. */
  demandWeight: number;
  /** Bulky items need a flatbed trolley and a wide checkout lane. */
  bulky: boolean;
  /** Cartons per unit: a desk really does come in three boxes. */
  cartons: number;
}

export const CATALOG: Record<Sku, SkuSpec> = {
  'SHELF-70': {
    sku: 'SHELF-70',
    name: 'Modular Cube Shelf',
    title: 'Someday',
    finish: 'Birch / Slate',
    home: 'Self-Serve Aisle 05',
    category: 'shelving',
    refPrice: 7900,
    pickLoc: 'A05',
    reserveLoc: 'BAY2',
    shelfCap: 96,
    reserveCap: 160,
    perPallet: 12,
    demandWeight: 0.16,
    bulky: false,
    cartons: 1,
  },
  'DESK-120': {
    sku: 'DESK-120',
    name: 'Worktable Desk 120cm',
    title: 'Good Intentions',
    finish: 'Birch / Charcoal',
    home: 'Self-Serve Aisle 02 / Workspaces',
    category: 'desks',
    refPrice: 14900,
    pickLoc: 'A02',
    reserveLoc: 'BAY2',
    shelfCap: 48,
    reserveCap: 72,
    perPallet: 8,
    demandWeight: 0.06,
    bulky: false,
    cartons: 3,
  },
  'SOFA-300': {
    sku: 'SOFA-300',
    name: 'Fjord 3-Seat Modular Sofa',
    title: 'Long Sunday',
    finish: 'Sage / Linen',
    home: 'Self-Serve Aisle 01 / Showroom B1',
    category: 'sofas',
    refPrice: 48900,
    pickLoc: 'A01',
    reserveLoc: 'BAY2',
    shelfCap: 16,
    reserveCap: 20,
    perPallet: 2,
    demandWeight: 0.0105,
    bulky: true,
    cartons: 2,
  },
  'WARD-210': {
    sku: 'WARD-210',
    name: 'Sliding Storage Wardrobe',
    title: 'Other Coat',
    finish: 'Oak / Matte Onyx',
    home: 'Self-Serve Aisle 06',
    category: 'wardrobes',
    refPrice: 32900,
    pickLoc: 'A06',
    reserveLoc: 'BAY2',
    shelfCap: 24,
    reserveCap: 36,
    perPallet: 4,
    demandWeight: 0.0155,
    bulky: true,
    cartons: 3,
  },
  'MIRR-80': {
    sku: 'MIRR-80',
    name: 'Frame Wall Mirror 80cm',
    title: 'Second Opinion',
    finish: 'Birch frame',
    home: 'Self-Serve Aisle 03 / Showroom B2',
    category: 'mirrors',
    refPrice: 6400,
    pickLoc: 'A03',
    reserveLoc: 'BAY2',
    shelfCap: 72,
    reserveCap: 120,
    perPallet: 15,
    demandWeight: 0.1,
    bulky: false,
    cartons: 1,
  },
  'LAMP-40': {
    sku: 'LAMP-40',
    name: 'Industrial Task Lamp',
    title: 'Small Moon',
    finish: 'Powder-coat steel',
    home: 'Self-Serve Aisle 04 / Market Hall',
    category: 'lamps',
    refPrice: 4500,
    pickLoc: 'A04',
    reserveLoc: 'BAY2',
    shelfCap: 180,
    reserveCap: 300,
    perPallet: 30,
    demandWeight: 0.215,
    bulky: false,
    cartons: 1,
  },
  'BIRCH-PALLET': {
    sku: 'BIRCH-PALLET',
    name: 'Bulk Birch Flatpack Pallet',
    title: 'The Whole Tree',
    finish: 'Strapped birch',
    home: 'Warehouse Bay 1',
    category: 'birch',
    refPrice: 22000,
    pickLoc: 'BAY1_LOW',
    reserveLoc: 'BAY1_HIGH',
    shelfCap: 20,
    reserveCap: 24,
    perPallet: 1,
    demandWeight: 0.0155,
    bulky: true,
    cartons: 1,
  },
  'BISTRO-PLATE': {
    sku: 'BISTRO-PLATE',
    name: 'Nordic Bistro Hot Plate',
    title: 'Plate of the Day',
    finish: 'Served warm',
    home: 'Åsland Bistro',
    category: 'bistro',
    refPrice: 1100,
    pickLoc: 'BISTRO',
    reserveLoc: null,
    shelfCap: 420,
    reserveCap: 0,
    perPallet: 120,
    demandWeight: 0.345,
    bulky: false,
    cartons: 0,
  },
  'CUP-06': {
    sku: 'CUP-06',
    name: 'Stoneware Cups, Set of Six',
    title: 'Five and a Spare',
    finish: 'Glazed by hand, mostly',
    home: 'Market Hall',
    category: 'cups',
    refPrice: 2400,
    pickLoc: 'MARKET',
    reserveLoc: 'BAY2',
    shelfCap: 120,
    reserveCap: 200,
    perPallet: 40,
    demandWeight: 0.1065,
    bulky: false,
    cartons: 1,
  },
};

export const CATEGORY_SKU: Record<Category, Sku> = {
  shelving: 'SHELF-70',
  desks: 'DESK-120',
  sofas: 'SOFA-300',
  wardrobes: 'WARD-210',
  mirrors: 'MIRR-80',
  lamps: 'LAMP-40',
  birch: 'BIRCH-PALLET',
  bistro: 'BISTRO-PLATE',
  cups: 'CUP-06',
};

export const isSku = (value: unknown): value is Sku => typeof value === 'string' && (SKUS as readonly string[]).includes(value);
