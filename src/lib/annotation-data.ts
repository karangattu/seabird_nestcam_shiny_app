export type LookupItem = {
  id?: string;
  name: string;
};

export type SpeciesItem = {
  id?: string;
  species_code: string;
  common_name: string;
  scientific_name: string;
  category: string;
};

export type AgeItem = {
  id?: string;
  age: string;
  code: string;
};

export type BandedItem = {
  id?: string;
  banded: string;
  notes: string;
};

export type QualityItem = {
  id?: string;
  quality: string;
};

export type AnnotationTemplate = {
  id?: string;
  label: string;
  species: string;
  age: string;
  behavior: string;
  banded: string;
  notes?: string;
};

export const ANNOTATION_COLUMNS = [
  "Start Filename",
  "End Filename",
  "Camera Location",
  "Camera Unit",
  "Retrieval Date",
  "Category",
  "Species",
  "Age",
  "Banded",
  "Behavior",
  "Quality",
  "Sequence Start Time",
  "Sequence End Time",
  "Is Single Image",
  "Reviewer Name",
  "Notes",
] as const;

export type AnnotationColumn = (typeof ANNOTATION_COLUMNS)[number];
export type AnnotationRecord = Record<AnnotationColumn, string> & {
  id?: string;
};

export interface DynamicChoices {
  cameras: LookupItem[];
  locations: LookupItem[];
  species: SpeciesItem[];
  behaviors: LookupItem[];
  ages: AgeItem[];
  banded: BandedItem[];
  qualities: QualityItem[];
  templates: AnnotationTemplate[];
  teamMembers: LookupItem[];
}

export function formatCategoryLabel(category: string): string {
  if (!category) return "";
  return category
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatSpeciesLabel(species: SpeciesItem): string {
  const name = species.common_name.replaceAll("_", " ");
  return species.scientific_name
    ? `${species.species_code} — ${name} (${species.scientific_name.replaceAll("_", " ")})`
    : `${species.species_code} — ${name}`;
}

export function buildTemplateLabel(
  template: Pick<AnnotationTemplate, "species" | "age" | "behavior" | "banded">,
): string {
  return `${template.species} - ${template.age} - ${template.behavior} (banded: ${template.banded})`;
}

export function buildSpeciesCodeMap(species: readonly SpeciesItem[]): Map<string, SpeciesItem> {
  const map = new Map<string, SpeciesItem>();
  for (const item of species) {
    map.set(item.species_code, item);
  }
  return map;
}

export const DEFAULT_CAMERAS: LookupItem[] = [
  { name: "KDOFAW015" },
  { name: "LEH003" },
  { name: "KDOFAW033" },
  { name: "NU001" },
  { name: "WPS03" },
  { name: "KESRP001" },
];

export const DEFAULT_LOCATIONS: LookupItem[] = [
  { name: "WAIA_TC_RED1884" },
  { name: "WAIA_TC_RED1856" },
  { name: "SHIP_TC_CAT01" },
  { name: "POHA_TC_RED955" },
  { name: "PIHE_TC_RED699" },
  { name: "MOKU_WTSH" },
];

export const DEFAULT_SPECIES: SpeciesItem[] = [
  { species_code: "NESH", common_name: "newells_shearwater", scientific_name: "puffinus_newelli", category: "seabird" },
  { species_code: "HAPE", common_name: "hawaiian_petrel", scientific_name: "pterodroma_sandwichensis", category: "seabird" },
  { species_code: "UNPE", common_name: "unknown_petrel", scientific_name: "procellariidae", category: "seabird" },
  { species_code: "WTSH", common_name: "wedge_tailed_shearwater", scientific_name: "ardenna_pacifica", category: "seabird" },
  { species_code: "BFAL", common_name: "black_footed_albatross", scientific_name: "phoebastria_nigripes", category: "seabird" },
  { species_code: "LAAL", common_name: "laysan_albatross", scientific_name: "phoebastria_immutabilis", category: "seabird" },
  { species_code: "RFBO", common_name: "red_footed_booby", scientific_name: "sula_sula", category: "seabird" },
  { species_code: "BRBO", common_name: "brown_booby", scientific_name: "sula_leucogaster", category: "seabird" },
  { species_code: "COBO", common_name: "cocos_booby", scientific_name: "sula_brewsteri", category: "seabird" },
  { species_code: "SOTE", common_name: "sooty_tern", scientific_name: "onychoprion_fuscatus", category: "seabird" },
  { species_code: "BANP", common_name: "band_rumped_storm_petrel", scientific_name: "hydrobates_castro", category: "seabird" },
  { species_code: "BUPE", common_name: "bulwers_petrel", scientific_name: "bulweria_bulwerii", category: "seabird" },
  { species_code: "RTTR", common_name: "red_tailed_tropicbird", scientific_name: "phaethon_rubricauda", category: "seabird" },
  { species_code: "WTTR", common_name: "white_tailed_tropicbird", scientific_name: "phaethon_lepturus", category: "seabird" },
  { species_code: "KOLE", common_name: "kolea", scientific_name: "pluvialis_fulva", category: "native_bird" },
  { species_code: "PUEO", common_name: "pueo", scientific_name: "asio_flammeus_sandwichensis", category: "native_bird" },
  { species_code: "AKEK", common_name: "akeke'e", scientific_name: "loxops_caeruleirostris", category: "native_bird" },
  { species_code: "AKIK", common_name: "akikiki", scientific_name: "oreomystis_bairdi", category: "native_bird" },
  { species_code: "PUAI", common_name: "puaiohi", scientific_name: "myadestes_palmeri", category: "native_bird" },
  { species_code: "IIWI", common_name: "i'iwi", scientific_name: "depranis_coccinea", category: "native_bird" },
  { species_code: "APAP", common_name: "apapane", scientific_name: "himatione_sanguinea", category: "native_bird" },
  { species_code: "ANIA", common_name: "anianiau", scientific_name: "magumma_parva", category: "native_bird" },
  { species_code: "ELEP", common_name: "elepaio", scientific_name: "chasiempis_sclateri", category: "native_bird" },
  { species_code: "AMAK", common_name: "Kaua'i 'amakihi", scientific_name: "chlorodrepanis_stejnegeri", category: "native_bird" },
  { species_code: "BANO", common_name: "barn_owl", scientific_name: "tyto_alba", category: "predator" },
  { species_code: "CAEG", common_name: "cattle_egret", scientific_name: "ardea_ibis", category: "predator" },
  { species_code: "PORA", common_name: "polynesian_rat", scientific_name: "rattus_exulans", category: "predator" },
  { species_code: "UNRA", common_name: "unknown_rat", scientific_name: "rattus_sp", category: "predator" },
  { species_code: "FECA", common_name: "feral_cat", scientific_name: "felis_catus", category: "predator" },
  { species_code: "BLRA", common_name: "black_rat", scientific_name: "rattus_rattus", category: "predator" },
  { species_code: "NORA", common_name: "norwegian_rat", scientific_name: "rattus_norvegicus", category: "predator" },
  { species_code: "HOMO", common_name: "house_mouse", scientific_name: "mus_musculus", category: "predator" },
  { species_code: "GOAT", common_name: "goat (domestic)", scientific_name: "capra_hircus", category: "predator" },
  { species_code: "DEER", common_name: "deer (columbian black-tailed)", scientific_name: "odocoileus_hemionus", category: "predator" },
  { species_code: "PIG", common_name: "pig", scientific_name: "sus_scrofa", category: "predator" },
  { species_code: "DOG", common_name: "dog", scientific_name: "canis_familiaris", category: "predator" },
];

export const DEFAULT_BEHAVIORS: LookupItem[] = [
  { name: "sight" },
  { name: "pair" },
  { name: "ground_call" },
  { name: "in" },
  { name: "out" },
  { name: "fledgling" },
  { name: "emergence" },
  { name: "tidying" },
  { name: "egg" },
  { name: "fighting" },
  { name: "preening" },
];

export const DEFAULT_AGES: AgeItem[] = [
  { age: "after_hatch_year", code: "AHY" },
  { age: "hatch_year", code: "HY" },
  { age: "unknown", code: "UNK" },
];

export const DEFAULT_BANDED: BandedItem[] = [
  { banded: "yes", notes: "classify right or left" },
  { banded: "no", notes: "" },
];

export const PRIMARY_PLACEMENT_QUALITIES = ["good_placement", "bad_placement"] as const;

export function formatQualityLabel(quality: string): string {
  if (!quality) return "";
  return quality
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function buildQualityOptions(qualities: readonly QualityItem[]): QualityItem[] {
  const seen = new Set<string>();
  const result: QualityItem[] = [];
  for (const primary of PRIMARY_PLACEMENT_QUALITIES) {
    seen.add(primary);
    result.push({ quality: primary });
  }
  for (const item of qualities) {
    if (!item.quality || seen.has(item.quality)) continue;
    seen.add(item.quality);
    result.push(item);
  }
  return result;
}

export const DEFAULT_QUALITIES: QualityItem[] = [
  { quality: "good_placement" },
  { quality: "bad_placement" },
  { quality: "start_good" },
  { quality: "end_good" },
  { quality: "start_bad" },
  { quality: "end_bad" },
  { quality: "malfunction" },
  { quality: "constant_trigger" },
  { quality: "no_flash" },
];

export const DEFAULT_TEAM_MEMBERS: LookupItem[] = [
  { name: "maddy_hartshorn" },
  { name: "dilek_sahin" },
  { name: "violet_wu" },
  { name: "kylie_smith" },
  { name: "erin_leal" },
  { name: "spencer_poling" },
];

export const ANNOTATION_TEMPLATES: AnnotationTemplate[] = [
  { label: "NESH - AHY - sight (banded: no)", species: "NESH", age: "AHY", behavior: "sight", banded: "no" },
  { label: "NESH - HY - sight (banded: no)", species: "NESH", age: "HY", behavior: "sight", banded: "no" },
  { label: "NESH - AHY - pair (banded: no)", species: "NESH", age: "AHY", behavior: "pair", banded: "no" },
  { label: "NESH - AHY - ground_call (banded: no)", species: "NESH", age: "AHY", behavior: "ground_call", banded: "no" },
  { label: "NESH - HY - ground_call (banded: no)", species: "NESH", age: "HY", behavior: "ground_call", banded: "no" },
  { label: "NESH - AHY - in (banded: no)", species: "NESH", age: "AHY", behavior: "in", banded: "no" },
  { label: "NESH - AHY - out (banded: no)", species: "NESH", age: "AHY", behavior: "out", banded: "no" },
  { label: "NESH - HY - fledgling (banded: no)", species: "NESH", age: "HY", behavior: "fledgling", banded: "no" },
  { label: "NESH - HY - emergence (banded: no)", species: "NESH", age: "HY", behavior: "emergence", banded: "no" },
  { label: "NESH - AHY - tidying (banded: no)", species: "NESH", age: "AHY", behavior: "tidying", banded: "no" },
  { label: "NESH - HY - tidying (banded: no)", species: "NESH", age: "HY", behavior: "tidying", banded: "no" },
  { label: "NESH - HY - egg (banded: no)", species: "NESH", age: "HY", behavior: "egg", banded: "no" },
  { label: "HAPE - AHY - sight (banded: no)", species: "HAPE", age: "AHY", behavior: "sight", banded: "no" },
  { label: "HAPE - HY - sight (banded: no)", species: "HAPE", age: "HY", behavior: "sight", banded: "no" },
  { label: "HAPE - AHY - pair (banded: no)", species: "HAPE", age: "AHY", behavior: "pair", banded: "no" },
  { label: "HAPE - AHY - ground_call (banded: no)", species: "HAPE", age: "AHY", behavior: "ground_call", banded: "no" },
  { label: "HAPE - HY - ground_call (banded: no)", species: "HAPE", age: "HY", behavior: "ground_call", banded: "no" },
  { label: "HAPE - AHY - in (banded: no)", species: "HAPE", age: "AHY", behavior: "in", banded: "no" },
  { label: "HAPE - AHY - out (banded: no)", species: "HAPE", age: "AHY", behavior: "out", banded: "no" },
  { label: "HAPE - HY - fledgling (banded: no)", species: "HAPE", age: "HY", behavior: "fledgling", banded: "no" },
  { label: "HAPE - HY - emergence (banded: no)", species: "HAPE", age: "HY", behavior: "emergence", banded: "no" },
  { label: "HAPE - AHY - tidying (banded: no)", species: "HAPE", age: "AHY", behavior: "tidying", banded: "no" },
  { label: "HAPE - HY - tidying (banded: no)", species: "HAPE", age: "HY", behavior: "tidying", banded: "no" },
  { label: "HAPE - HY - egg (banded: no)", species: "HAPE", age: "HY", behavior: "egg", banded: "no" },
  { label: "NESH - AHY - sight (banded: yes)", species: "NESH", age: "AHY", behavior: "sight", banded: "yes" },
  { label: "NESH - HY - sight (banded: yes)", species: "NESH", age: "HY", behavior: "sight", banded: "yes" },
  { label: "NESH - AHY - pair (banded: yes)", species: "NESH", age: "AHY", behavior: "pair", banded: "yes" },
  { label: "NESH - AHY - ground_call (banded: yes)", species: "NESH", age: "AHY", behavior: "ground_call", banded: "yes" },
  { label: "NESH - HY - ground_call (banded: yes)", species: "NESH", age: "HY", behavior: "ground_call", banded: "yes" },
  { label: "NESH - AHY - in (banded: yes)", species: "NESH", age: "AHY", behavior: "in", banded: "yes" },
  { label: "NESH - AHY - out (banded: yes)", species: "NESH", age: "AHY", behavior: "out", banded: "yes" },
  { label: "NESH - HY - fledgling (banded: yes)", species: "NESH", age: "HY", behavior: "fledgling", banded: "yes" },
  { label: "NESH - HY - emergence (banded: yes)", species: "NESH", age: "HY", behavior: "emergence", banded: "yes" },
  { label: "NESH - AHY - tidying (banded: yes)", species: "NESH", age: "AHY", behavior: "tidying", banded: "yes" },
  { label: "NESH - HY - tidying (banded: yes)", species: "NESH", age: "HY", behavior: "tidying", banded: "yes" },
  { label: "NESH - HY - egg (banded: yes)", species: "NESH", age: "HY", behavior: "egg", banded: "yes" },
  { label: "HAPE - AHY - sight (banded: yes)", species: "HAPE", age: "AHY", behavior: "sight", banded: "yes" },
  { label: "HAPE - HY - sight (banded: yes)", species: "HAPE", age: "HY", behavior: "sight", banded: "yes" },
  { label: "HAPE - AHY - pair (banded: yes)", species: "HAPE", age: "AHY", behavior: "pair", banded: "yes" },
  { label: "HAPE - AHY - ground_call (banded: yes)", species: "HAPE", age: "AHY", behavior: "ground_call", banded: "yes" },
  { label: "HAPE - HY - ground_call (banded: yes)", species: "HAPE", age: "HY", behavior: "ground_call", banded: "yes" },
  { label: "HAPE - AHY - in (banded: yes)", species: "HAPE", age: "AHY", behavior: "in", banded: "yes" },
  { label: "HAPE - AHY - out (banded: yes)", species: "HAPE", age: "AHY", behavior: "out", banded: "yes" },
  { label: "HAPE - HY - fledgling (banded: yes)", species: "HAPE", age: "HY", behavior: "fledgling", banded: "yes" },
  { label: "HAPE - HY - emergence (banded: yes)", species: "HAPE", age: "HY", behavior: "emergence", banded: "yes" },
  { label: "HAPE - AHY - tidying (banded: yes)", species: "HAPE", age: "AHY", behavior: "tidying", banded: "yes" },
  { label: "HAPE - HY - tidying (banded: yes)", species: "HAPE", age: "HY", behavior: "tidying", banded: "yes" },
];

export const fallbackChoices: DynamicChoices = {
  cameras: DEFAULT_CAMERAS,
  locations: DEFAULT_LOCATIONS,
  species: DEFAULT_SPECIES,
  behaviors: DEFAULT_BEHAVIORS,
  ages: DEFAULT_AGES,
  banded: DEFAULT_BANDED,
  qualities: DEFAULT_QUALITIES,
  templates: ANNOTATION_TEMPLATES,
  teamMembers: DEFAULT_TEAM_MEMBERS,
};
