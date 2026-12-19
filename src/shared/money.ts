export const scale = 10000000n;
export function units(s: string) {
  if (typeof s !== "string" || !/^(0|[1-9]\d{0,11})(\.\d{1,7})?$/.test(s))
    throw Error("Invalid decimal amount");
  const [a, b = ""] = s.split(".");
  return BigInt(a) * scale + BigInt(b.padEnd(7, "0"));
}
export function amount(n: bigint): string {
  if (n < 0n) return "-" + amount(-n);
  return (
    String(n / scale) +
    "." +
    String(n % scale)
      .padStart(7, "0")
      .replace(/0{1,5}$/, "")
      .padEnd(2, "0")
  );
}
