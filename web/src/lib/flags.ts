const CODES: Record<string, string> = {
  Australia: "AU", China: "CN", Japan: "JP", "United States": "US", USA: "US", Canada: "CA", Monaco: "MC", Spain: "ES", Austria: "AT",
  "United Kingdom": "GB", "Great Britain": "GB", Belgium: "BE", Hungary: "HU", Netherlands: "NL", Italy: "IT", Azerbaijan: "AZ", Bahrain: "BH",
  Singapore: "SG", Mexico: "MX", Brazil: "BR", Qatar: "QA", "United Arab Emirates": "AE", "Abu Dhabi": "AE", "Saudi Arabia": "SA", France: "FR",
  Germany: "DE", Russia: "RU", Portugal: "PT", Turkey: "TR", "Türkiye": "TR", Malaysia: "MY",
};
export function flag(country: string): string {
  const c = CODES[country];
  return c ? String.fromCodePoint(...[...c].map((x) => 127397 + x.charCodeAt(0))) : "";
}
