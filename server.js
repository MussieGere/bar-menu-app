require('dotenv').config();
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const QRCode = require('qrcode');
const multer = require('multer');
const fs = require('fs');
const mongoose = require('mongoose');
const cloudinary = require('cloudinary').v2;

const app = express();
app.set('trust proxy', 1);

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SECRET = process.env.TOKEN_SECRET || process.env.SECRET || process.env.JWT_SECRET;

// --- ENV VALIDATION ---
if (!MONGODB_URI) {
  console.error('FATAL ERROR: MONGODB_URI is not defined.');
  process.exit(1);
}
if (!JWT_SECRET || !SECRET) {
  console.error('FATAL ERROR: JWT_SECRET / TOKEN_SECRET must be defined in environment.');
  process.exit(1);
}
if (!ADMIN_PASSWORD) {
  console.warn('WARNING: ADMIN_PASSWORD is not defined. Staff login will reject all attempts.');
}

// --- CLOUDINARY CONFIGURATION ---
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_NAME,
  api_key: process.env.CLOUDINARY_KEY,
  api_secret: process.env.CLOUDINARY_SECRET
});

// --- MONGODB CONNECTION ---
mongoose.connect(MONGODB_URI)
  .then(async () => {
    console.log('✦ Connected to MongoDB Atlas');
    if (require.main === module) {
      await seedDatabase();
      await syncCategoriesFromMenu();
    }
  })
  .catch(err => console.error('MongoDB connection error:', err));

// --- MONGOOSE SCHEMAS & MODELS ---

// 1. MENU ITEM SCHEMA
const placementSchema = new mongoose.Schema({
  tab: { type: String, required: true },
  category: { type: String, required: true }
}, { _id: false });

const menuItemSchema = new mongoose.Schema({
  id: String,
  tab: String,
  category: String,
  additionalPlacements: { type: [placementSchema], default: [] },
  name: String,
  price: String,
  desc: String,
  desc_it: String,
  desc_en: String,
  desc_es: String,
  desc_de: String,
  desc_fr: String,
  available: { type: Boolean, default: true },
  image: String,
  isVegetarian: { type: Boolean, default: false },
  isVegan: { type: Boolean, default: false },
  isGlutenFree: { type: Boolean, default: false },
  clicks: { type: Number, default: 0 },
  sortOrder: { type: Number, default: 999 }
}, { strict: false });
const MenuItem = mongoose.model('MenuItem', menuItemSchema);

// 2. TAB SCHEMA
const tabSchema = new mongoose.Schema({
  key: { type: String, unique: true },
  label: String,
  protected: { type: Boolean, default: true },
  sortOrder: { type: Number, default: 999 }
});
const Tab = mongoose.model('Tab', tabSchema);

// 3. CATEGORY SCHEMA
const categorySchema = new mongoose.Schema({
  tabKey: String,
  name: String,
  sortOrder: { type: Number, default: 999 }
});
const Category = mongoose.model('Category', categorySchema);

// 4. MIGRATION STATE SCHEMA (tracks idempotent one-time migrations)
const migrationStateSchema = new mongoose.Schema({
  key: { type: String, unique: true },
  appliedAt: { type: Date, default: Date.now }
});
const MigrationState = mongoose.model('MigrationState', migrationStateSchema);

// --- CURATED SIGNATURE COCKTAIL PHOTOGRAPHY (TheCocktailDB verified CDN) ---
const SIGNATURE_COCKTAIL_IMAGES = {
  'Bellini': 'https://www.thecocktaildb.com/images/media/drink/eaag491504367543.jpg',
  'Rossini': 'https://www.thecocktaildb.com/images/media/drink/deu59m1504736135.jpg',
  'Mimosa': 'https://www.thecocktaildb.com/images/media/drink/juhcuu1504370685.jpg',
  'Kir Royal': 'https://www.thecocktaildb.com/images/media/drink/yt9i7n1504370388.jpg',
  'Aperol Spritz': 'https://www.thecocktaildb.com/images/media/drink/iloasq1587661955.jpg',
  'Martini Spritz': 'https://www.thecocktaildb.com/images/media/drink/j9evx11504373665.jpg',
  'Campari Spritz': 'https://www.thecocktaildb.com/images/media/drink/xsqrup1441249130.jpg',
  'Hugo Spritz': 'https://www.thecocktaildb.com/images/media/drink/j9evx11504373665.jpg',
  'Limoncello Spritz': 'https://www.thecocktaildb.com/images/media/drink/j9evx11504373665.jpg',
  'Americano': 'https://www.thecocktaildb.com/images/media/drink/709s6m1613655124.jpg',
  'Negroni': 'https://www.thecocktaildb.com/images/media/drink/qgdu971561574065.jpg',
  'Dry Martini': 'https://www.thecocktaildb.com/images/media/drink/6ck9yi1589574317.jpg',
  'Vodka Martini': 'https://www.thecocktaildb.com/images/media/drink/qyxrqw1439906528.jpg',
  'Daiquiri': 'https://www.thecocktaildb.com/images/media/drink/mrz9091589574515.jpg',
  'Manhattan': 'https://www.thecocktaildb.com/images/media/drink/yk70e31606771240.jpg',
  'Black Russian': 'https://www.thecocktaildb.com/images/media/drink/8oxlqf1606772765.jpg',
  'French Connection': 'https://www.thecocktaildb.com/images/media/drink/zaqa381504368758.jpg',
  'God Father': 'https://www.thecocktaildb.com/images/media/drink/e5zgao1582582378.jpg',
  'God Mother': 'https://www.thecocktaildb.com/images/media/drink/quksqg1582582597.jpg',
  'Irish Coffee': 'https://www.thecocktaildb.com/images/media/drink/sywsqw1439906999.jpg',
  'Stinger': 'https://www.thecocktaildb.com/images/media/drink/2ahv791504352433.jpg',
  'Espresso Martini': 'https://www.thecocktaildb.com/images/media/drink/n0sx531504372951.jpg',
  'Caipirinha': 'https://www.thecocktaildb.com/images/media/drink/jgvn7p1582484435.jpg',
  'Caipiroska': 'https://www.thecocktaildb.com/images/media/drink/jgvn7p1582484435.jpg',
  'Daiquiri alla frutta': 'https://www.thecocktaildb.com/images/media/drink/deu59m1504736135.jpg',
  'Margarita': 'https://www.thecocktaildb.com/images/media/drink/5noda61589575158.jpg',
  'Mojito': 'https://www.thecocktaildb.com/images/media/drink/metwgh1606770327.jpg',
  'Piña Colada': 'https://www.thecocktaildb.com/images/media/drink/upgsue1668419912.jpg',
  'Tequila Sunrise': 'https://www.thecocktaildb.com/images/media/drink/quqyqp1480879103.jpg',
  'Cuba Libre': 'https://www.thecocktaildb.com/images/media/drink/wmkbfj1606853905.jpg',
  'Bloody Mary': 'https://www.thecocktaildb.com/images/media/drink/t6caa21582485702.jpg',
  'Long Island Ice Tea': 'https://www.thecocktaildb.com/images/media/drink/nkwr4c1606770558.jpg',
  'Moscow Mule': 'https://www.thecocktaildb.com/images/media/drink/3pylqc1504370988.jpg',
  'Gin Mare': 'https://www.thecocktaildb.com/images/media/drink/k0508k1668422436.jpg',
  "Gin Hendrick's": 'https://www.thecocktaildb.com/images/media/drink/k0508k1668422436.jpg',
  'Gin Bombay': 'https://www.thecocktaildb.com/images/media/drink/k0508k1668422436.jpg',
  'Gin Tanqueray': 'https://www.thecocktaildb.com/images/media/drink/k0508k1668422436.jpg',
  'Gin Beefeater': 'https://www.thecocktaildb.com/images/media/drink/k0508k1668422436.jpg',
  'Vodka Tonic / Lemon': 'https://www.thecocktaildb.com/images/media/drink/9koz3f1643821062.jpg',
  'Vodka Orange': 'https://www.thecocktaildb.com/images/media/drink/8xnyke1504352207.jpg'
};

// --- CULINARY DIETARY AUDIT & PLACEMENT SANITIZER ---
function sanitizeDietaryFlagsForItem(item) {
  const haystack = `${item.name || ''} ${item.category || ''} ${item.desc || ''} ${item.desc_it || ''} ${item.desc_en || ''}`.toLowerCase();
  const catLower = (item.category || '').toLowerCase();
  const nameLower = (item.name || '').toLowerCase();

  let isVeg = Boolean(item.isVegetarian);
  let isVegan = Boolean(item.isVegan);
  let isGf = Boolean(item.isGlutenFree);

  // 1. Basic beverages (water, coffee, soft drinks, beers, wines, spirits): do not clutter with obvious badges.
  // Preserve plant-milk coffee alternatives (soia / mandorla) as genuinely informative vegan options.
  const isBasicDrinkTab = item.tab === 'wine' || item.tab === 'cocktails';
  const isBasicBarDrinkCat = item.tab === 'bar' && (
    catLower.includes('bevande') ||
    catLower.includes('soft drink') ||
    catLower.includes('birre') ||
    catLower.includes('beer') ||
    catLower.includes('vini') ||
    catLower.includes('wine') ||
    catLower.includes('caffetteria') ||
    catLower.includes('coffee')
  );

  if (isBasicDrinkTab || isBasicBarDrinkCat) {
    const isPlantMilk = nameLower.includes('soia') || nameLower.includes('mandorla');
    if (isPlantMilk) {
      isVeg = true;
      isVegan = true;
      isGf = false;
    } else {
      isVeg = false;
      isVegan = false;
      isGf = false;
    }
    return { isVegetarian: isVeg, isVegan, isGlutenFree: isGf };
  }

  const hasWord = (text, words) => words.some(w => new RegExp(`(^|[^a-zàèéìòù])${w}([^a-zàèéìòù]|$)`, 'i').test(text));

  // 2. Gluten check (wheat, flour, bread, pastry, wafer/cone cross-contact, barley)
  const glutenKeywords = [
    'brioche', 'brioches', 'cornetto', 'cornetti', 'muffin', 'pizza', 'pizze',
    'panino', 'panini', 'burger', 'hamburger', 'cheeseburger', 'toast',
    'pasta', 'spaghetti', 'gnocchi', 'lasagne', 'tortellini', 'bruschetta',
    'tiramisu', 'tiramisù', 'cannolo', 'croissant', 'crostata', 'biscotto',
    'occhi di bue', 'zuccotto', 'cassatella', 'torta', 'cono gelato',
    'coppetta', 'coppa golosa', 'cotoletta', 'arancino', 'arancini',
    'tavola calda', 'birra', 'orzo', 'pane', 'farina', 'grano', 'hot-dog'
  ];
  if (hasWord(haystack, glutenKeywords)) {
    isGf = false;
  }

  // 3. Animal / Dairy / Egg check (cannot be Vegan)
  const nonVeganKeywords = [
    'gelato', 'brioche', 'brioches', 'cornetto', 'cornetti', 'croissant',
    'muffin', 'crostata', 'biscotto', 'occhi di bue', 'zuccotto', 'cassatella',
    'torta', 'tiramisu', 'tiramisù', 'cannolo', 'panna', 'latte', 'crema',
    'cioccolata', 'burro', 'uovo', 'uova', 'omelette', 'mozzarella', 'bufala',
    'burrata', 'ricotta', 'parmigiano', 'grana', 'formaggio', 'formaggi',
    'cheddar', 'philadelphia', 'sottiletta', 'pepato', 'prosciutto', 'crudo',
    'cotto', 'salame', 'salumi', 'salsiccia', 'wurstel', 'guanciale', 'guancale',
    'bresaola', 'pollo', 'carne', 'bistecca', 'hamburger', 'polpette', 'arrosto',
    'tonno', 'salmone', 'acciughe', 'capricciosa', 'carbonara', 'ragù',
    'amatriciana', 'alfredo', 'pistacchio'
  ];
  if (hasWord(haystack, nonVeganKeywords)) {
    isVegan = false;
  }

  // 4. Meat / Fish / Seafood check (cannot be Vegetarian or Vegan)
  const meatFishKeywords = [
    'prosciutto', 'crudo', 'cotto', 'salame', 'salumi', 'salsiccia', 'wurstel',
    'guanciale', 'guancale', 'bresaola', 'pollo', 'carne', 'bistecca', 'hamburger',
    'cheeseburger', 'egg burger', 'polpette', 'arrosto', 'tonno', 'salmone',
    'acciughe', 'ragù', 'amatriciana', 'capricciosa', 'diavola', 'vulcano',
    'gustosa', 'boscaiola', 'isola bella', 'paladino', 'orlando',
    'rinaldo', 'angelica', 'solito', 'hot-dog', 'nettuno', 'omelette farcita',
    'toast prosciutto', 'arancino', 'arancini', 'tavola calda', 'ai paladini'
  ];
  const isSavorySicilianMeat = item.tab === 'food' && hasWord(haystack, ['siciliano', 'siciliana']);
  if (hasWord(haystack, meatFishKeywords) || isSavorySicilianMeat) {
    isVeg = false;
    isVegan = false;
  }

  // 5. Explicit corrections for homemade desserts / pastries / granita
  if (nameLower.includes('tiramisu') || nameLower.includes('tiramisù')) {
    isVeg = true;
    isVegan = false;
    isGf = false;
  }
  if (hasWord(nameLower, ['occhi di bue', 'zuccotto', 'cannolo'])) {
    isVeg = true;
    isVegan = false;
    isGf = false;
  }
  if (nameLower === 'granita') {
    isVeg = true;
    isVegan = true;
    isGf = true;
  }

  // Vegan always implies Vegetarian
  if (isVegan) isVeg = true;

  return { isVegetarian: isVeg, isVegan, isGlutenFree: isGf };
}

function sanitizePlacements(placements, primaryTab, primaryCategory) {
  if (!Array.isArray(placements)) return [];
  const seen = new Set();
  const clean = [];
  for (const p of placements) {
    const t = String(p && p.tab || '').trim();
    const c = String(p && p.category || '').trim();
    if (!t || !c) continue;
    if (t === primaryTab && c === primaryCategory) continue;
    const key = `${t}::${c}`;
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push({ tab: t, category: c });
  }
  return clean;
}

async function runCulinaryAuditAndMigration() {
  try {
    // 1. Ensure 'Pasticceria / Pastries' exists as a real manageable category under 'desserts'
    const pastryCat = await Category.findOne({ tabKey: 'desserts', name: 'Pasticceria / Pastries' });
    if (!pastryCat) {
      const maxDessertCat = await Category.findOne({ tabKey: 'desserts' }).sort({ sortOrder: -1 });
      await Category.create({
        tabKey: 'desserts',
        name: 'Pasticceria / Pastries',
        sortOrder: maxDessertCat ? (maxDessertCat.sortOrder || 25) + 1 : 26
      });
      console.log('✓ Created category: desserts > Pasticceria / Pastries');
    }

    // 2. Always enforce culinary dietary safety rules across MenuItems
    const allItems = await MenuItem.find({});
    for (const item of allItems) {
      const cleanFlags = sanitizeDietaryFlagsForItem(item);
      if (
        item.isVegetarian !== cleanFlags.isVegetarian ||
        item.isVegan !== cleanFlags.isVegan ||
        item.isGlutenFree !== cleanFlags.isGlutenFree
      ) {
        item.isVegetarian = cleanFlags.isVegetarian;
        item.isVegan = cleanFlags.isVegan;
        item.isGlutenFree = cleanFlags.isGlutenFree;
        await item.save();
      }
    }

    // 3. One-time idempotent migration for pastry cross-listing & signature cocktail photography
    const migrationKey = 'v2_culinary_audit_migration';
    const alreadyMigrated = await MigrationState.findOne({ key: migrationKey });
    if (!alreadyMigrated) {
      // Move legacy duplicate 'Cornetti' (f0a33151) from Gelateria to Colazione / Breakfast so all pastries share primary+secondary placement cleanly
      const legacyCornetti = await MenuItem.findOne({ id: 'f0a33151' });
      if (legacyCornetti) {
        legacyCornetti.tab = 'bar';
        legacyCornetti.category = 'Colazione / Breakfast';
        legacyCornetti.additionalPlacements = [{ tab: 'desserts', category: 'Pasticceria / Pastries' }];
        await legacyCornetti.save();
      }

      // Cross-list sweet breakfast pastries into desserts > Pasticceria / Pastries (excluding savory eggs/omelettes)
      const breakfastPastries = await MenuItem.find({ tab: 'bar', category: 'Colazione / Breakfast' });
      for (const item of breakfastPastries) {
        const lower = (item.name || '').toLowerCase();
        if (lower.includes('uova') || lower.includes('omelette')) continue;
        const currentPlacements = Array.isArray(item.additionalPlacements) ? item.additionalPlacements : [];
        if (!currentPlacements.some(p => p.tab === 'desserts' && p.category === 'Pasticceria / Pastries')) {
          item.additionalPlacements = [...currentPlacements, { tab: 'desserts', category: 'Pasticceria / Pastries' }];
          await item.save();
        }
      }

      // Populate curated photography for signature cocktails that don't yet have an image
      const cocktails = await MenuItem.find({ tab: 'cocktails' });
      for (const drink of cocktails) {
        if (drink.image) continue;
        if (drink.category && drink.category.startsWith('Distillati')) continue;
        const curatedImg = SIGNATURE_COCKTAIL_IMAGES[drink.name];
        if (curatedImg) {
          drink.image = curatedImg;
          await drink.save();
        }
      }

      await MigrationState.create({ key: migrationKey });
      console.log('✓ Completed v2 culinary audit, pastry cross-listing & cocktail photo migration');
    }
  } catch (err) {
    console.error('Culinary audit/migration error:', err);
  }
}

// --- IDEMPOTENT STARTUP SYNC ---
async function syncCategoriesFromMenu() {
  try {
    const builtInTabs = [
      { key: 'bar', label: 'Bar & Caffetteria', sortOrder: 1 },
      { key: 'food', label: 'Pizza & Sandwiches', sortOrder: 2 },
      { key: 'restaurant', label: 'Ristorante', sortOrder: 3 },
      { key: 'cocktails', label: 'Cocktails & Spirits', sortOrder: 4 },
      { key: 'wine', label: 'Wine List', sortOrder: 5 },
      { key: 'desserts', label: 'Desserts', sortOrder: 6 }
    ];

    for (const tabData of builtInTabs) {
      const existing = await Tab.findOne({ key: tabData.key });
      if (!existing) {
        await Tab.create(tabData);
        console.log(`✓ Created tab: ${tabData.key}`);
      }
    }

    const menuItems = await MenuItem.find({});
    const categoriesByTab = {};

    menuItems.forEach(item => {
      if (item.tab && item.category) {
        if (!categoriesByTab[item.tab]) categoriesByTab[item.tab] = new Set();
        categoriesByTab[item.tab].add(item.category);
      }
      if (Array.isArray(item.additionalPlacements)) {
        item.additionalPlacements.forEach(p => {
          if (p && p.tab && p.category) {
            if (!categoriesByTab[p.tab]) categoriesByTab[p.tab] = new Set();
            categoriesByTab[p.tab].add(p.category);
          }
        });
      }
    });

    let sortIndex = 1;
    for (const [tabKey, categories] of Object.entries(categoriesByTab)) {
      for (const categoryName of categories) {
        const existing = await Category.findOne({ tabKey, name: categoryName });
        if (!existing) {
          await Category.create({ tabKey, name: categoryName, sortOrder: sortIndex });
          console.log(`✓ Created category: ${tabKey} > ${categoryName}`);
          sortIndex++;
        }
      }
    }

    for (const [tabKey, categories] of Object.entries(categoriesByTab)) {
      for (const categoryName of categories) {
        const items = await MenuItem.find({ tab: tabKey, category: categoryName });
        items.forEach((item, index) => {
          if (!item.sortOrder || item.sortOrder === 999) {
            item.sortOrder = index + 1;
            item.save().catch(err => console.error('Error saving sortOrder:', err));
          }
        });
      }
    }

    await runCulinaryAuditAndMigration();
    console.log('✓ Category sync complete!');
  } catch (err) {
    console.error('Category sync error:', err);
  }
}

// Sync runs after MongoDB connection is established (see mongoose.connect above)

// --- INITIAL MENU DATABASE ---
const initialMenuDatabase = [
  // Burgers
  { id: '1', tab: 'food', category: 'Burger / Burgers', name: 'Hamburger', price: '€ 8,50', desc: "hamburger 200gr, pomodoro, insalata, olio d'oliva, origano", available: true },
  { id: '2', tab: 'food', category: 'Burger / Burgers', name: 'Cheeseburger', price: '€ 9,00', desc: "hamburger 200gr, formaggio cheddar, pomodoro, insalata, olio d'oliva, origano", available: true },
  { id: '3', tab: 'food', category: 'Burger / Burgers', name: 'Egg Burger', price: '€ 10,00', desc: "hamburger 200gr, formaggio cheddar, pomodoro, insalata, uovo fritto, olio, origano", available: true },
  // Panini
  { id: '4', tab: 'food', category: 'Panini / Sandwiches', name: 'Caprese', price: '€ 5,50', desc: "pomodoro, mozzarella, olio d'oliva, basilico, origano", available: true, isVegetarian: true },
  { id: '5', tab: 'food', category: 'Panini / Sandwiches', name: 'Cotto', price: '€ 6,00', desc: "prosciutto cotto, pomodoro, mozzarella, olio d'oliva, origano", available: true },
  { id: '6', tab: 'food', category: 'Panini / Sandwiches', name: 'Paladino', price: '€ 6,50', desc: "salame piccante, mozzarella, tabasco, olio d'oliva, origano", available: true },
  { id: '7', tab: 'food', category: 'Panini / Sandwiches', name: 'Hot-dog', price: '€ 6,00', desc: "wurstel, ketchup, maionese", available: true },
  { id: '8', tab: 'food', category: 'Panini / Sandwiches', name: 'Solito', price: '€ 7,50', desc: "prosciutto crudo, mozzarella, pomodoro, insalata, olio d'oliva, origano", available: true },
  { id: '9', tab: 'food', category: 'Panini / Sandwiches', name: 'Tonnato', price: '€ 7,50', desc: "tonno, pomodoro, mozzarella, insalata, olio d'oliva, origano", available: true },
  { id: '10', tab: 'food', category: 'Panini / Sandwiches', name: 'Siciliano', price: '€ 7,00', desc: "pepato, olive, acciughe, olio d'oliva, pepe, origano", available: true },
  { id: '11', tab: 'food', category: 'Panini / Sandwiches', name: 'Vegetariano', price: '€ 7,50', desc: "pomodoro, mozzarella, verdure grigliate, olio, origano", available: true, isVegetarian: true },
  { id: '12', tab: 'food', category: 'Panini / Sandwiches', name: 'Orlando', price: '€ 8,50', desc: "pollo, mozzarella, pomodoro, insalata, olio d'oliva, origano", available: true },
  { id: '13', tab: 'food', category: 'Panini / Sandwiches', name: 'Rinaldo', price: '€ 10,00', desc: "philadelphia, salmone affumicato, insalata, olio d'oliva, origano", available: true },
  { id: '14', tab: 'food', category: 'Panini / Sandwiches', name: 'Angelica', price: '€ 9,50', desc: "bresaola, rucola, grana, olio d'oliva, origano", available: true },
  // Pizze
  { id: '15', tab: 'food', category: 'Pizze / Pizzas', name: 'Margherita', price: '€ 8,00', desc: "pomodoro, mozzarella, olio d'oliva, origano", available: true, isVegetarian: true },
  { id: '16', tab: 'food', category: 'Pizze / Pizzas', name: 'Capricciosa', price: '€ 12,00', desc: "pomodoro, mozzarella, funghi, prosciutto cotto, uovo, olio d'oliva, origano", available: true },
  { id: '17', tab: 'food', category: 'Pizze / Pizzas', name: 'Vegetariana', price: '€ 12,50', desc: "mozzarella, funghi, spinaci, zucchine, melanzane grigliate, olio d'oliva, origano", available: true, isVegetarian: true },
  { id: '18', tab: 'food', category: 'Pizze / Pizzas', name: 'Ai Paladini', price: '€ 12,50', desc: "pomodoro, mozzarella, crudo, burrata, olio d'oliva, origano", available: true },
  { id: '19', tab: 'food', category: 'Pizze / Pizzas', name: 'Norma', price: '€ 12,50', desc: "pomodoro, mozzarella, melanzane fritte, ricotta salata, basilico, olio d'oliva, origano", available: true, isVegetarian: true },
  { id: '20', tab: 'food', category: 'Pizze / Pizzas', name: 'Diavola', price: '€ 12,00', desc: "pomodoro, mozzarella, cipolla, salame piccante, olive nere, olio d'oliva, origano", available: true },
  { id: '21', tab: 'food', category: 'Pizze / Pizzas', name: 'Siciliana', price: '€ 12,00', desc: "pomodoro, mozzarella, acciughe, capperi, cipolla, olive nere, olio d'oliva, origano", available: true },
  { id: '22', tab: 'food', category: 'Pizze / Pizzas', name: 'Vulcano', price: '€ 14,00', desc: "mozzarella di bufala, funghi, salsiccia, olive nere, cipolla, grana, olio d'oliva, origano", available: true },
  { id: '23', tab: 'food', category: 'Pizze / Pizzas', name: 'Isola Bella', price: '€ 14,00', desc: "mozzarella di bufala, pomodorini, prosciutto crudo, rucola, grana, olio d'oliva, origano", available: true },
  { id: '24', tab: 'food', category: 'Pizze / Pizzas', name: 'Pistacchio', price: '€ 15,00', desc: "mozzarella, guancale, pistacchio, olio, origano", available: true },
  { id: '25', tab: 'food', category: 'Pizze / Pizzas', name: 'Gustosa', price: '€ 15,00', desc: "pomodoro, mozzarella, cipolla, olive nere, tonno, olio d'oliva, origano", available: true },
  { id: '26', tab: 'food', category: 'Pizze / Pizzas', name: 'Boscaiola', price: '€ 12,50', desc: "pomodoro, mozzarella, funghi, salsiccia, cipolla, olio d'oliva, origano", available: true },
  { id: '27', tab: 'food', category: 'Pizze / Pizzas', name: 'Acciughe e Burrata', price: '€ 13,00', desc: "pomodoro, acciughe, burrata, olio, origano", available: true },
  // Beers
  { id: '28', tab: 'bar', category: 'Birre / Beers', name: 'Ceres', price: '€ 4,00', desc: "", available: true },
  { id: '29', tab: 'bar', category: 'Birre / Beers', name: 'Heineken', price: '€ 4,00', desc: "", available: true },
  { id: '30', tab: 'bar', category: 'Birre / Beers', name: "Beck's", price: '€ 3,50', desc: "", available: true }
];

async function seedDatabase() {
  try {
    const count = await MenuItem.countDocuments();
    if (count === 0) {
      console.log('Database is empty. Seeding initial menu...');
      await MenuItem.insertMany(initialMenuDatabase);
      console.log('Seeding complete!');
    }
  } catch (err) {
    console.error('Seed error:', err);
  }
}

// Ensure images directory exists
const imagesDir = path.join(__dirname, 'public', 'images');
if (!fs.existsSync(imagesDir)) {
  fs.mkdirSync(imagesDir, { recursive: true });
}

// Configure multer for image uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, imagesDir),
  filename: (req, file, cb) => {
    const uniqueName = `${crypto.randomBytes(4).toString('hex')}-${Date.now()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    cb(null, allowedMimes.includes(file.mimetype));
  }
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Prevent caching on dynamic routes & HTML views
app.use((req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.endsWith('.html') || req.path === '/' || req.path === '/scan' || req.path === '/admin') {
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'Pragma': 'no-cache',
      'Expires': '0'
    });
  }
  next();
});

// --- SECURITY MIDDLEWARE ---
const requireAdmin = (req, res, next) => {
  const token = req.cookies.adminToken;
  if (!token) return res.redirect('/login.html');
  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    res.clearCookie('adminToken');
    res.redirect('/login.html');
  }
};

const requireApiAdmin = (req, res, next) => {
  const token = req.cookies.adminToken;
  if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });
  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
  }
};

// --- LOGIN / LOGOUT ROUTES ---
app.post('/api/login', (req, res) => {
  const { password } = req.body;
  if (ADMIN_PASSWORD && password === ADMIN_PASSWORD) {
    const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '12h' });
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie('adminToken', token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: 'strict',
      maxAge: 12 * 60 * 60 * 1000
    });
    res.json({ success: true });
  } else {
    res.status(401).json({ success: false, message: 'Invalid password' });
  }
});

app.post('/api/logout', (req, res) => {
  res.clearCookie('adminToken');
  res.json({ success: true });
});

// --- INTERCEPT PROTECTED ADMIN ROUTES ---
app.get('/admin.html', requireAdmin, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});
app.get('/admin', requireAdmin, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

// --- QR SESSION LOGIC (HMAC-Signed 30-Minute Tokens) ---
const SESSION_DURATION_MS = 30 * 60 * 1000;
const ALLOWED_MENUS = new Set(['main', 'wine', 'desserts', 'cocktails']);

function signPayload(payload) {
  return crypto.createHmac('sha256', SECRET).update(payload).digest('hex').slice(0, 16);
}

function generateToken() {
  const expiry = Date.now() + SESSION_DURATION_MS;
  const payload = `${crypto.randomBytes(8).toString('hex')}.${expiry}`;
  const sig = signPayload(payload);
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false };

  const [nonce, expiryStr, sig] = parts;
  if (!nonce || !expiryStr || !sig) return { valid: false };

  const expiry = Number(expiryStr);
  if (!Number.isFinite(expiry) || Date.now() > expiry) {
    return { valid: false };
  }

  const expectedSig = signPayload(`${nonce}.${expiryStr}`);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false };
  }

  return { valid: true, expiry };
}

app.get('/api/session', (req, res) => {
  const result = verifyToken(req.query.token);
  res.json(result);
});

app.get('/scan', (req, res) => {
  const token = generateToken();
  const requestedMenu = String(req.query.menu || 'main').toLowerCase();
  const menu = ALLOWED_MENUS.has(requestedMenu) ? requestedMenu : 'main';
  res.redirect(`/menu.html?token=${encodeURIComponent(token)}&menu=${encodeURIComponent(menu)}`);
});

// --- REORDER HELPER (normalizes duplicate/legacy sortOrders before swap) ---
async function reorderDocs(docs, targetIndex, direction) {
  let dirty = false;
  docs.forEach((doc, i) => {
    const desired = i + 1;
    if (doc.sortOrder !== desired) {
      doc.sortOrder = desired;
      dirty = true;
    }
  });

  const swapIndex = direction === 'up' ? targetIndex - 1 : targetIndex + 1;
  if (swapIndex >= 0 && swapIndex < docs.length) {
    const temp = docs[targetIndex].sortOrder;
    docs[targetIndex].sortOrder = docs[swapIndex].sortOrder;
    docs[swapIndex].sortOrder = temp;
    dirty = true;
  }

  if (dirty) {
    await Promise.all(docs.map(doc => doc.save()));
  }
}

// ============================================
// TABS ENDPOINTS
// ============================================

app.get('/api/tabs', async (req, res) => {
  try {
    const tabs = await Tab.find().sort({ sortOrder: 1, _id: 1 });
    res.json(tabs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tabs' });
  }
});

app.post('/api/tabs/create', requireApiAdmin, async (req, res) => {
  try {
    const key = String(req.body.key || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const label = String(req.body.label || '').trim();

    if (!key || !label) {
      return res.status(400).json({ success: false, message: 'Valid key and label are required' });
    }

    const existing = await Tab.findOne({ key });
    if (existing) {
      return res.status(400).json({ success: false, message: 'A tab with this key already exists' });
    }

    const maxTab = await Tab.findOne().sort({ sortOrder: -1 });
    const newSortOrder = maxTab ? (maxTab.sortOrder || 0) + 1 : 1;

    const newTab = new Tab({ key, label, protected: false, sortOrder: newSortOrder });
    await newTab.save();

    res.json({ success: true, tab: newTab });
  } catch (err) {
    console.error('Error creating tab:', err);
    res.status(500).json({ success: false, message: 'Failed to create tab' });
  }
});

app.post('/api/tabs/update', requireApiAdmin, async (req, res) => {
  try {
    const { key, newLabel } = req.body;
    const label = String(newLabel || '').trim();
    if (!label) return res.status(400).json({ success: false, message: 'Label is required' });

    const tab = await Tab.findOne({ key });
    if (!tab) return res.status(404).json({ success: false, message: 'Tab not found' });

    tab.label = label;
    await tab.save();

    res.json({ success: true, tab });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update tab' });
  }
});

app.post('/api/tabs/delete', requireApiAdmin, async (req, res) => {
  try {
    const { key } = req.body;
    const tab = await Tab.findOne({ key });
    if (!tab) return res.status(404).json({ success: false, message: 'Tab not found' });
    if (tab.protected) return res.status(403).json({ success: false, message: 'Cannot delete protected tabs' });

    const otherTab = await Tab.findOne({ key: { $ne: key } });
    if (otherTab) {
      await MenuItem.updateMany({ tab: key }, { tab: otherTab.key });
    }
    await Category.deleteMany({ tabKey: key });
    await Tab.deleteOne({ key });

    res.json({ success: true, message: 'Tab deleted successfully' });
  } catch (err) {
    console.error('Error deleting tab:', err);
    res.status(500).json({ success: false, message: 'Failed to delete tab' });
  }
});

app.post('/api/tabs/reorder', requireApiAdmin, async (req, res) => {
  try {
    const { key, direction } = req.body;
    if (!['up', 'down'].includes(direction)) return res.status(400).json({ success: false });

    const tabs = await Tab.find().sort({ sortOrder: 1, _id: 1 });
    const idx = tabs.findIndex(t => t.key === key);
    if (idx === -1) return res.status(404).json({ success: false });

    await reorderDocs(tabs, idx, direction);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

// ============================================
// CATEGORIES ENDPOINTS
// ============================================

app.get('/api/categories/:tabKey', async (req, res) => {
  try {
    const { tabKey } = req.params;
    const categories = await Category.find({ tabKey }).sort({ sortOrder: 1, _id: 1 });
    res.json(categories);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

app.post('/api/categories/create', requireApiAdmin, async (req, res) => {
  try {
    const { tabKey } = req.body;
    const name = String(req.body.name || '').trim();

    if (!tabKey || !name) {
      return res.status(400).json({ success: false, message: 'Tab key and category name are required' });
    }

    const tab = await Tab.findOne({ key: tabKey });
    if (!tab) return res.status(404).json({ success: false, message: 'Tab not found' });

    const existing = await Category.findOne({ tabKey, name });
    if (existing) {
      return res.status(400).json({ success: false, message: 'This category already exists in this tab' });
    }

    const maxCat = await Category.findOne({ tabKey }).sort({ sortOrder: -1 });
    const newSortOrder = maxCat ? (maxCat.sortOrder || 0) + 1 : 1;

    const newCategory = new Category({ tabKey, name, sortOrder: newSortOrder });
    await newCategory.save();

    res.json({ success: true, category: newCategory });
  } catch (err) {
    console.error('Error creating category:', err);
    res.status(500).json({ success: false, message: 'Failed to create category' });
  }
});

app.post('/api/categories/update', requireApiAdmin, async (req, res) => {
  try {
    const { categoryId } = req.body;
    const newName = String(req.body.newName || '').trim();
    if (!newName) return res.status(400).json({ success: false, message: 'Category name is required' });

    const category = await Category.findById(categoryId);
    if (!category) return res.status(404).json({ success: false, message: 'Category not found' });

    const oldName = category.name;
    category.name = newName;
    await category.save();

    await MenuItem.updateMany(
      { tab: category.tabKey, category: oldName },
      { category: newName }
    );
    await MenuItem.updateMany(
      { 'additionalPlacements.tab': category.tabKey, 'additionalPlacements.category': oldName },
      { $set: { 'additionalPlacements.$[elem].category': newName } },
      { arrayFilters: [{ 'elem.tab': category.tabKey, 'elem.category': oldName }] }
    );

    res.json({ success: true, category });
  } catch (err) {
    console.error('Error updating category:', err);
    res.status(500).json({ success: false, message: 'Failed to update category' });
  }
});

app.post('/api/categories/delete', requireApiAdmin, async (req, res) => {
  try {
    const { categoryId } = req.body;
    const category = await Category.findById(categoryId);
    if (!category) return res.status(404).json({ success: false, message: 'Category not found' });

    const itemsInCategory = await MenuItem.find({ tab: category.tabKey, category: category.name });

    if (itemsInCategory.length > 0) {
      const otherCategory = await Category.findOne({
        tabKey: category.tabKey,
        _id: { $ne: categoryId }
      });

      if (otherCategory) {
        await MenuItem.updateMany(
          { tab: category.tabKey, category: category.name },
          { category: otherCategory.name }
        );
      } else {
        await MenuItem.deleteMany({ tab: category.tabKey, category: category.name });
      }
    }

    await MenuItem.updateMany(
      {},
      { $pull: { additionalPlacements: { tab: category.tabKey, category: category.name } } }
    );
    await Category.findByIdAndDelete(categoryId);
    res.json({ success: true, message: 'Category deleted successfully' });
  } catch (err) {
    console.error('Error deleting category:', err);
    res.status(500).json({ success: false, message: 'Failed to delete category' });
  }
});

app.post('/api/categories/reorder', requireApiAdmin, async (req, res) => {
  try {
    const { categoryId, direction } = req.body;
    if (!['up', 'down'].includes(direction)) return res.status(400).json({ success: false });

    const category = await Category.findById(categoryId);
    if (!category) return res.status(404).json({ success: false });

    const cats = await Category.find({ tabKey: category.tabKey }).sort({ sortOrder: 1, _id: 1 });
    const idx = cats.findIndex(c => String(c._id) === String(categoryId));
    if (idx === -1) return res.status(404).json({ success: false });

    await reorderDocs(cats, idx, direction);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

// ============================================
// MENU ITEMS ENDPOINTS
// ============================================

app.get('/api/menu', async (req, res) => {
  try {
    const menu = await MenuItem.find({}).sort({ sortOrder: 1, _id: 1 });
    res.json(menu);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch menu' });
  }
});

app.post('/api/menu/toggle', requireApiAdmin, async (req, res) => {
  try {
    const { id } = req.body;
    const item = await MenuItem.findOne({ id });
    if (item) {
      item.available = !item.available;
      await item.save();
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

app.post('/api/menu/add', requireApiAdmin, async (req, res) => {
  try {
    const {
      tab,
      category,
      additionalPlacements,
      name,
      price,
      desc_it,
      desc_en,
      desc_es,
      desc_de,
      desc_fr,
      image,
      available,
      isVegetarian,
      isVegan,
      isGlutenFree
    } = req.body;

    if (!tab || !category || !name || !price) {
      return res.status(400).json({ success: false, message: 'Tab, category, name, and price are required' });
    }

    const newId = crypto.randomBytes(4).toString('hex');
    const lastItem = await MenuItem.findOne({ tab, category }).sort({ sortOrder: -1 });
    const newSortOrder = lastItem && Number.isFinite(lastItem.sortOrder) && lastItem.sortOrder !== 999
      ? lastItem.sortOrder + 1
      : (await MenuItem.countDocuments({ tab, category })) + 1;

    const cleanPlacements = sanitizePlacements(additionalPlacements, tab, category);
    const cleanFlags = sanitizeDietaryFlagsForItem({
      tab,
      category,
      name: String(name).trim(),
      desc_it,
      desc_en,
      isVegetarian,
      isVegan,
      isGlutenFree
    });

    const newItem = new MenuItem({
      id: newId,
      tab,
      category,
      additionalPlacements: cleanPlacements,
      name: String(name).trim(),
      price: String(price).trim(),
      desc_it: desc_it || '',
      desc_en: desc_en || '',
      desc_es: desc_es || '',
      desc_de: desc_de || '',
      desc_fr: desc_fr || '',
      image: image || '',
      available: available !== false,
      isVegetarian: cleanFlags.isVegetarian,
      isVegan: cleanFlags.isVegan,
      isGlutenFree: cleanFlags.isGlutenFree,
      clicks: 0,
      sortOrder: newSortOrder
    });

    await newItem.save();
    res.json({ success: true, item: newItem });
  } catch (err) {
    console.error('Error adding item:', err);
    res.status(500).json({ success: false, message: 'Failed to add item' });
  }
});

// UPLOAD IMAGE TO CLOUDINARY
app.post('/api/menu/upload-image', requireApiAdmin, upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'No valid image file uploaded' });

  try {
    const result = await cloudinary.uploader.upload(req.file.path, {
      folder: 'ai-paladini-menu'
    });
    res.json({ success: true, imagePath: result.secure_url });
  } catch (err) {
    console.error('Cloudinary upload error:', err);
    res.status(500).json({ success: false, message: 'Cloud upload failed' });
  } finally {
    if (req.file && req.file.path && fs.existsSync(req.file.path)) {
      fs.unlink(req.file.path, () => {});
    }
  }
});

// UPDATE IMAGE (supports both `imagePath` and `image` keys)
app.post('/api/menu/update-image', requireApiAdmin, async (req, res) => {
  try {
    const { id, imagePath, image, isVegetarian, isVegan, isGlutenFree } = req.body;
    const resolvedImage = imagePath || image;

    if (!id || !resolvedImage) {
      return res.status(400).json({ success: false, message: 'Item id and image URL are required' });
    }

    const updateData = { image: resolvedImage };
    if (typeof isVegetarian === 'boolean') updateData.isVegetarian = isVegetarian;
    if (typeof isVegan === 'boolean') updateData.isVegan = isVegan;
    if (typeof isGlutenFree === 'boolean') updateData.isGlutenFree = isGlutenFree;

    const updated = await MenuItem.findOneAndUpdate({ id }, { $set: updateData }, { new: true });
    if (!updated) return res.status(404).json({ success: false, message: 'Item not found' });

    res.json({ success: true, item: updated });
  } catch (err) {
    console.error('Error updating image:', err);
    res.status(500).json({ success: false, message: 'Failed to update image' });
  }
});

// UPDATE ITEM FULL DETAILS (name, price, multilingual descriptions, dietary flags, secondary placements, optional image)
app.post('/api/menu/update-item', requireApiAdmin, async (req, res) => {
  try {
    const {
      id,
      name,
      price,
      desc_it,
      desc_en,
      desc_es,
      desc_de,
      desc_fr,
      image,
      isVegetarian,
      isVegan,
      isGlutenFree,
      additionalPlacements
    } = req.body;

    if (!id) return res.status(400).json({ success: false, message: 'Item id is required' });

    const existing = await MenuItem.findOne({ id });
    if (!existing) return res.status(404).json({ success: false, message: 'Item not found' });

    const updateData = {};
    if (typeof name === 'string' && name.trim()) updateData.name = name.trim();
    if (typeof price === 'string' && price.trim()) updateData.price = price.trim();
    if (typeof desc_it === 'string') updateData.desc_it = desc_it;
    if (typeof desc_en === 'string') updateData.desc_en = desc_en;
    if (typeof desc_es === 'string') updateData.desc_es = desc_es;
    if (typeof desc_de === 'string') updateData.desc_de = desc_de;
    if (typeof desc_fr === 'string') updateData.desc_fr = desc_fr;
    if (typeof image === 'string' && image.trim()) updateData.image = image.trim();
    if (Array.isArray(additionalPlacements)) {
      updateData.additionalPlacements = sanitizePlacements(additionalPlacements, existing.tab, existing.category);
    }

    const candidate = {
      tab: existing.tab,
      category: existing.category,
      name: updateData.name || existing.name,
      desc: existing.desc,
      desc_it: updateData.desc_it !== undefined ? updateData.desc_it : existing.desc_it,
      desc_en: updateData.desc_en !== undefined ? updateData.desc_en : existing.desc_en,
      isVegetarian: typeof isVegetarian === 'boolean' ? isVegetarian : existing.isVegetarian,
      isVegan: typeof isVegan === 'boolean' ? isVegan : existing.isVegan,
      isGlutenFree: typeof isGlutenFree === 'boolean' ? isGlutenFree : existing.isGlutenFree
    };
    const cleanFlags = sanitizeDietaryFlagsForItem(candidate);
    updateData.isVegetarian = cleanFlags.isVegetarian;
    updateData.isVegan = cleanFlags.isVegan;
    updateData.isGlutenFree = cleanFlags.isGlutenFree;

    const updated = await MenuItem.findOneAndUpdate({ id }, { $set: updateData }, { new: true });
    res.json({ success: true, item: updated });
  } catch (err) {
    console.error('Error updating item:', err);
    res.status(500).json({ success: false, message: 'Failed to update item' });
  }
});

// UPDATE PRICE & DIETARY INFO (preserved for compatibility)
app.post('/api/menu/update-price', requireApiAdmin, async (req, res) => {
  try {
    const { id, price, image, isVegetarian, isVegan, isGlutenFree } = req.body;

    const updateData = {
      price,
      isVegetarian: Boolean(isVegetarian),
      isVegan: Boolean(isVegan),
      isGlutenFree: Boolean(isGlutenFree)
    };

    if (image) {
      updateData.image = image;
    }

    await MenuItem.findOneAndUpdate({ id }, { $set: updateData });
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to update item' });
  }
});

// UPDATE CATEGORY
app.post('/api/menu/update-category', requireApiAdmin, async (req, res) => {
  try {
    const { id, tab, category } = req.body;
    const lastItem = await MenuItem.findOne({ tab, category }).sort({ sortOrder: -1 });
    const nextOrder = lastItem && Number.isFinite(lastItem.sortOrder) && lastItem.sortOrder !== 999
      ? lastItem.sortOrder + 1
      : (await MenuItem.countDocuments({ tab, category })) + 1;

    await MenuItem.findOneAndUpdate(
      { id },
      {
        $set: { tab, category, sortOrder: nextOrder },
        $pull: { additionalPlacements: { tab, category } }
      }
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

// RESET ANALYTICS
app.post('/api/menu/reset-analytics', requireApiAdmin, async (req, res) => {
  try {
    await MenuItem.updateMany({}, { $set: { clicks: 0 } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

// DELETE ITEM
app.post('/api/menu/delete', requireApiAdmin, async (req, res) => {
  try {
    const { id } = req.body;
    const result = await MenuItem.deleteOne({ id });
    if (result.deletedCount > 0) {
      res.json({ success: true });
    } else {
      res.status(404).json({ success: false, message: 'Item not found' });
    }
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

// REORDER ITEMS WITHIN CATEGORY
app.post('/api/menu/reorder-items', requireApiAdmin, async (req, res) => {
  try {
    const { itemId, direction } = req.body;
    if (!['up', 'down'].includes(direction)) return res.status(400).json({ success: false });

    const item = await MenuItem.findOne({ id: itemId });
    if (!item) return res.status(404).json({ success: false });

    const items = await MenuItem.find({ tab: item.tab, category: item.category }).sort({ sortOrder: 1, _id: 1 });
    const idx = items.findIndex(i => i.id === itemId);
    if (idx === -1) return res.status(404).json({ success: false });

    await reorderDocs(items, idx, direction);
    res.json({ success: true });
  } catch (err) {
    console.error('Error reordering items:', err);
    res.status(500).json({ success: false });
  }
});

// TRACK CLICKS
app.post('/api/menu/track', async (req, res) => {
  try {
    const { id } = req.body;
    await MenuItem.findOneAndUpdate({ id }, { $inc: { clicks: 1 } });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

// --- ADMIN QR GENERATORS ---
function buildScanUrl(req, menuType) {
  return `${req.protocol}://${req.get('host')}/scan?menu=${menuType}`;
}

app.get('/api/admin-qr', requireApiAdmin, async (req, res) => {
  const scanUrl = buildScanUrl(req, 'main');
  const qrDataUrl = await QRCode.toDataURL(scanUrl, { color: { dark: '#0C0A08', light: '#ffffff' } });
  res.json({ scanUrl, qrDataUrl });
});

app.get('/api/admin-qr-wine', requireApiAdmin, async (req, res) => {
  const scanUrl = buildScanUrl(req, 'wine');
  const qrDataUrl = await QRCode.toDataURL(scanUrl, { color: { dark: '#4A0E17', light: '#ffffff' } });
  res.json({ scanUrl, qrDataUrl });
});

app.get('/api/admin-qr-desserts', requireApiAdmin, async (req, res) => {
  const scanUrl = buildScanUrl(req, 'desserts');
  const qrDataUrl = await QRCode.toDataURL(scanUrl, { color: { dark: '#8B5A2B', light: '#FFFDF7' } });
  res.json({ scanUrl, qrDataUrl });
});

app.get('/api/admin-qr-cocktails', requireApiAdmin, async (req, res) => {
  const scanUrl = buildScanUrl(req, 'cocktails');
  const qrDataUrl = await QRCode.toDataURL(scanUrl, { color: { dark: '#1A1714', light: '#ffffff' } });
  res.json({ scanUrl, qrDataUrl });
});

// --- PRINTABLE FLYER SVG QR GENERATOR ---
app.get('/api/flyer-qrs', async (req, res) => {
  try {
    const requestedOrigin = String(req.query.origin || '').trim();
    const isValidOrigin = /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(requestedOrigin);
    const origin = isValidOrigin ? requestedOrigin : `${req.protocol}://${req.get('host')}`;

    const payloads = {
      main: `${origin}/scan?menu=main`,
      cocktails: `${origin}/scan?menu=cocktails`,
      wine: `${origin}/scan?menu=wine`,
      desserts: `${origin}/scan?menu=desserts`,
      wifi: 'WIFI:T:WPA;S:AI PALADINI LOUNGE BAR;P:aipaladini3@;H:false;;'
    };

    const svgOpts = (darkColor) => ({
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: darkColor, light: '#FFFFFF' }
    });

    const [mainSvg, cocktailsSvg, wineSvg, dessertsSvg, wifiSvg] = await Promise.all([
      QRCode.toString(payloads.main, svgOpts('#1A1714')),
      QRCode.toString(payloads.cocktails, svgOpts('#1A1714')),
      QRCode.toString(payloads.wine, svgOpts('#4A0E17')),
      QRCode.toString(payloads.desserts, svgOpts('#6E441F')),
      QRCode.toString(payloads.wifi, svgOpts('#1A1714'))
    ]);

    res.json({
      origin,
      qrs: {
        main: { payload: payloads.main, svg: mainSvg },
        cocktails: { payload: payloads.cocktails, svg: cocktailsSvg },
        wine: { payload: payloads.wine, svg: wineSvg },
        desserts: { payload: payloads.desserts, svg: dessertsSvg },
        wifi: { payload: payloads.wifi, svg: wifiSvg }
      }
    });
  } catch (err) {
    console.error('Flyer QR generation error:', err);
    res.status(500).json({ error: 'Failed to generate flyer QR codes' });
  }
});

// --- PAGE ROUTING ---
app.get('/', (req, res) => res.redirect('/admin.html'));
app.get('/admin', (req, res) => res.redirect('/admin.html'));
app.use((req, res) => res.status(404).send('Page not found. Are you looking for /admin.html?'));

if (require.main === module) {
  app.listen(PORT, () => console.log(`\n✦ Ai Paladini Server running at http://localhost:${PORT}`));
}

module.exports = { app, MenuItem, Tab, Category, syncCategoriesFromMenu, runCulinaryAuditAndMigration };
