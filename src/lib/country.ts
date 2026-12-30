import { useEffect } from "react";
import * as Location from "expo-location";
import { countries } from "../content/countries";

const aliases: Record<string, string> = {
  "united states of america": "United States",
  usa: "United States",
  "great britain": "United Kingdom",
  "congo, democratic republic of the": "Democratic Republic of the Congo",
  "congo-kinshasa": "Democratic Republic of the Congo",
  "congo-brazzaville": "Republic of the Congo",
  tanzania: "Tanzania",
  "united republic of tanzania": "Tanzania",
};

export function matchCountryName(value?: string | null) {
  if (!value) return "";
  const needle = value.trim().toLowerCase();
  if (aliases[needle]) return aliases[needle];
  const exact = countries.find((country) => country.toLowerCase() === needle);
  if (exact) return exact;
  return countries.find((country) => needle.includes(country.toLowerCase()) || country.toLowerCase().includes(needle)) ?? "";
}

export function useDetectedCountry(current: string, onDetect: (country: string) => void) {
  useEffect(() => {
    if (current) return;
    let cancelled = false;
    (async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) return;
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const places = await Location.reverseGeocodeAsync({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      const match = matchCountryName(places[0]?.country) || matchCountryName(places[0]?.isoCountryCode);
      if (!cancelled && match) onDetect(match);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [current, onDetect]);
}
