import type { DynamicChoices } from "./annotation-data";

export type FieldDefaults = {
  banded: string;
  age: string;
  quality: string;
};

export const FIELD_DEFAULTS_STORAGE_KEY = "nest-field-defaults-v1";

export const DEFAULT_FIELD_RULES: FieldDefaults = {
  banded: "no",
  age: "",
  quality: "",
};

export function readFieldDefaults(): FieldDefaults {
  if (typeof window === "undefined") {
    return { ...DEFAULT_FIELD_RULES };
  }
  try {
    const raw = window.localStorage.getItem(FIELD_DEFAULTS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FIELD_RULES };
    const parsed = JSON.parse(raw) as Partial<FieldDefaults>;
    return {
      banded: typeof parsed.banded === "string" ? parsed.banded : DEFAULT_FIELD_RULES.banded,
      age: typeof parsed.age === "string" ? parsed.age : DEFAULT_FIELD_RULES.age,
      quality: typeof parsed.quality === "string" ? parsed.quality : DEFAULT_FIELD_RULES.quality,
    };
  } catch {
    return { ...DEFAULT_FIELD_RULES };
  }
}

export function writeFieldDefaults(defaults: FieldDefaults) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FIELD_DEFAULTS_STORAGE_KEY, JSON.stringify(defaults));
  } catch {
  }
}

export function clearFieldDefaults() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(FIELD_DEFAULTS_STORAGE_KEY);
  } catch {
  }
}

function matchOption(values: readonly string[], candidate: string): string {
  if (!candidate) return "";
  const lower = candidate.toLowerCase();
  return values.find((item) => item.toLowerCase() === lower) ?? "";
}

export function resolveFieldDefaults(
  choices: Pick<DynamicChoices, "banded" | "ages" | "qualities">,
  rules: FieldDefaults = DEFAULT_FIELD_RULES,
): FieldDefaults {
  const bandedValues = choices.banded.map((item) => item.banded);
  const ageValues = choices.ages.map((item) => item.code);
  const qualityValues = choices.qualities.map((item) => item.quality);
  return {
    banded: matchOption(bandedValues, rules.banded) || matchOption(bandedValues, DEFAULT_FIELD_RULES.banded) || rules.banded,
    age: matchOption(ageValues, rules.age),
    quality: rules.quality === "good_placement" || rules.quality === "bad_placement"
      ? rules.quality
      : matchOption(qualityValues, rules.quality),
  };
}
