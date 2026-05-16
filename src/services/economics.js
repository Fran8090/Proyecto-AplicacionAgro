export const DEFAULT_CROP_PROFILES = {
  soy: {
    label: "Soja",
    seedCostPerHa: 92,
    operatingCostPerHa: 210,
    expectedYieldTnHa: 3.1,
    cropPricePerTon: 285,
  },
  corn: {
    label: "Maiz",
    seedCostPerHa: 145,
    operatingCostPerHa: 335,
    expectedYieldTnHa: 8.5,
    cropPricePerTon: 198,
  },
  wheat: {
    label: "Trigo",
    seedCostPerHa: 78,
    operatingCostPerHa: 188,
    expectedYieldTnHa: 4.2,
    cropPricePerTon: 236,
  },
  sunflower: {
    label: "Girasol",
    seedCostPerHa: 84,
    operatingCostPerHa: 172,
    expectedYieldTnHa: 2.4,
    cropPricePerTon: 310,
  },
};

export function getCropOptions(cropProfiles) {
  return Object.entries(cropProfiles).map(([value, profile]) => ({
    value,
    label: profile.label,
  }));
}

export function getCellAssignment(assignments, cellId) {
  return assignments?.[cellId] ?? null;
}

export function computeCellEconomics(cell, assignment, cropProfiles) {
  if (!assignment?.cropKey) {
    return null;
  }

  const profile = cropProfiles[assignment.cropKey];
  if (!profile) {
    return null;
  }

  const areaHectares = cell.areaHectares ?? 1;
  const revenue = profile.expectedYieldTnHa * profile.cropPricePerTon * areaHectares;
  const cost = (profile.seedCostPerHa + profile.operatingCostPerHa) * areaHectares;
  const profit = revenue - cost;
  const profitabilityPercent = cost > 0 ? (profit / cost) * 100 : 0;

  return {
    cropKey: assignment.cropKey,
    cropLabel: profile.label,
    areaHectares,
    revenue,
    cost,
    profit,
    profitabilityPercent,
    seedCost: profile.seedCostPerHa * areaHectares,
    operatingCost: profile.operatingCostPerHa * areaHectares,
    expectedYieldTn: profile.expectedYieldTnHa * areaHectares,
    cropPricePerTon: profile.cropPricePerTon,
  };
}

export function computeFieldEconomics(cells, assignments, cropProfiles) {
  const perCell = cells
    .map((cell) => ({
      cell,
      economics: computeCellEconomics(cell, getCellAssignment(assignments, cell.id), cropProfiles),
    }))
    .filter((entry) => entry.economics);

  const totals = perCell.reduce(
    (accumulator, entry) => {
      accumulator.assignedCells += 1;
      accumulator.assignedHectares += entry.economics.areaHectares;
      accumulator.revenue += entry.economics.revenue;
      accumulator.cost += entry.economics.cost;
      accumulator.profit += entry.economics.profit;
      return accumulator;
    },
    {
      assignedCells: 0,
      assignedHectares: 0,
      revenue: 0,
      cost: 0,
      profit: 0,
    },
  );

  return {
    perCell,
    totals: {
      ...totals,
      profitabilityPercent: totals.cost > 0 ? (totals.profit / totals.cost) * 100 : 0,
    },
  };
}
