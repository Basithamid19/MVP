// Tiny placeholder filler for dictionary strings: fill('Pay {amount}', { amount: '€12.00' }).
// Unknown placeholders are left as-is so a missing value is visible, not silent.
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
