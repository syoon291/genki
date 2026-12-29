// Synthetic food log entry in the same shape the app exports.
export function foodEntry(id, kcal = 100, editedAt = "2026-01-01T00:00:00.000Z") {
  return {
    id, date: "2026-01-01", meal: "lunch", source: "quick", name: "Sample",
    ref: null, amount: 1, unit: "serving", base: { kcal, protein: 5, carbs: 10, fat: 1 },
    createdAt: editedAt, editedAt,
  };
}
