import { formatMoney, maskMoney, type MoneyFormat } from "../privacy";

/**
 * An amount that privacy mode hides. Both versions are rendered and the `privacy` class on
 * `<html>` picks one in CSS, so it works in server components and never mismatches on hydration.
 */
export function Money({ cents, format = "brl" }: { cents: number; format?: MoneyFormat }) {
  return (
    <>
      <span className="privacy:hidden">{formatMoney(cents, format)}</span>
      <span className="hidden privacy:inline">{maskMoney(cents, format)}</span>
    </>
  );
}
