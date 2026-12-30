// Все значения здесь — DRAFT до балансировочных тестов. См. GDD.docx.
export const CONFIG = Object.freeze({
  calendar: { startDate: '2027-03-01' },
  classes: {
    poor: { parentsMinMonths: 3, parentsMaxMonths: 9, warningMonths: 1 },
    middle: {
      moneyChance: 0.35, moneyMin: 10000, moneyMax: 80000,
      apartmentChance: 0.20, carChance: 0.15, businessChance: 0.08,
      valuablesChance: 0.20, valuableMin: 5000, valuableMax: 20000,
    },
  },
  courier: {
    minRoll: 100, maxRoll: 300,
    limits: { base: 30, comfort: 50, homeless: 10 },
  },
  transport: {
    foot: { name: 'Пеший', price: 0, minOrder: 100, purchasable: false },
    bicycle: { name: 'Велосипед', price: 15000, minOrder: 160, purchasable: true },
    scooter: { name: 'Скутер', price: 60000, minOrder: 260, purchasable: true },
    car: { name: 'Машина (стартовый актив)', price: 0, minOrder: 350, purchasable: false },
  },
  items: {
    thermobag: { name: 'Термосумка', price: 8000, bonus: 0.10 },
    dispatcherKit: { name: 'Набор диспетчера', price: 12000, bonus: 0.05 },
  },
  career: {
    requiredMonths: 6,
    promotionChance: 0.08,
    guaranteeStreak: 20,
  },
  dispatcher: {
    couriers: 3, maxParties: 10, minParty: 200, maxParty: 500,
    salary: 8000, courierWage: 1000, courierFixedCost: 150,
  },
  business: {
    purchaseCost: 150000, additionalPointCost: 120000, maxPoints: 3,
    pointUpgradeCosts: { 2: 60000, 3: 120000 },
    levelDemandMultipliers: [1, 1.5, 2],
    grillCapacities: [40, 70, 100],
    grillUpgradeCosts: { 2: 35000, 3: 80000 },
    displayCapacities: [100, 180, 300],
    displayUpgradeCosts: { 2: 25000, 3: 60000 },
    baseIngredientCost: 70,
    employeeHireCost: 5000, employeeSalary: 30000,
    maxEmployeesPerPoint: 2, maxSkill: 5, skillCostMultiplier: 10000,
    salesBaseCapacity: 40, salesCapacityPerSkill: 20,
    minPrice: 100, maxPrice: 300, priceStep: 10,
    employeeNames: ['Алекс', 'Марина', 'Ильдар', 'София', 'Тимур', 'Алина'],
  },
  market: {
    minIndex: 0.85, maxIndex: 1.15, targetIndex: 1,
    reversion: 0.10, randomStep: 0.03,
    baseDemand: 40, basePrice: 180, elasticity: 0.8,
  },
  loan: {
    minPrincipal: 20000, maxPrincipal: 200000, step: 10000,
    terms: [6, 12], monthlyRate: 0.03,
  },
  tax: { businessRevenueRate: 0.06 },
  expenses: {
    ownHousingCost: 5000,
    deficitMonthsBeforeHomeless: 2,
    presets: {
      economic: { name: 'Экономный', limit: 30, housing: 8000, food: 5000, transport: 1000, communication: 500, leisure: 500 },
      balance: { name: 'Баланс', limit: 30, housing: 15000, food: 8000, transport: 3000, communication: 1000, leisure: 3000 },
      comfort: { name: 'Комфорт', limit: 50, housing: 25000, food: 12000, transport: 5000, communication: 2000, leisure: 6000 },
    },
    categories: ['housing', 'food', 'transport', 'communication', 'leisure'],
  },
  events: {
    dailyChance: 0.10, negativeCooldownDays: 7, logLimit: 50,
    ingredientModifier: 0.20, ingredientDurationDays: 7,
    deliveryPenalty: 0.20,
    complaintMin: 500, complaintMax: 1500,
    breakdownMin: 1000, breakdownMax: 5000,
    bonusMin: 1000, bonusMax: 3000,
  },
  reports: { historyLimit: 12 },
  save: {
    schemaVersion: 1,
    key: 'shaurma-life/save',
    backupKey: 'shaurma-life/backup',
  },
});

export const EXPENSE_LABELS = Object.freeze({
  housing: 'Жильё', food: 'Еда', transport: 'Транспорт',
  communication: 'Связь', leisure: 'Досуг',
});

export const INCOME_LABELS = Object.freeze({
  work: 'Работа', business: 'Бизнес', personal: 'Личные поступления',
  events: 'События', loan: 'Кредит', assetSale: 'Продажа вещей',
});

export const EXPENSE_TOTAL_LABELS = Object.freeze({
  work: 'Расходы на работе', life: 'Жизнь', business: 'Ингредиенты',
  employees: 'Зарплаты сотрудников', loan: 'Кредит', tax: 'Налоги',
  events: 'События', capital: 'Капитальные покупки', personal: 'Личные покупки',
});
