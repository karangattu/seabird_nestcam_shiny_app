import { todayInputValue } from "../workspace/types";
import type { DbAnnotation } from "@/lib/annotation-queries";

export type ActiveTab = "progress" | "dropdowns" | "species_behaviors" | "templates" | "annotations" | "audit_trail";

export type AnnotationFormState = {
  id?: string;
  start_filename: string;
  end_filename: string;
  camera_location: string;
  camera_unit: string;
  retrieval_date: string;
  category: string;
  species: string;
  age: string;
  banded: string;
  behavior: string;
  quality: string;
  sequence_start_time: string;
  sequence_end_time: string;
  is_single_image: string;
  reviewer_name: string;
  notes: string;
};

export function createEmptyAnnotationForm(): AnnotationFormState {
  return {
    start_filename: "",
    end_filename: "",
    camera_location: "",
    camera_unit: "",
    retrieval_date: todayInputValue(),
    category: "seabird",
    species: "",
    age: "",
    banded: "",
    behavior: "",
    quality: "",
    sequence_start_time: "",
    sequence_end_time: "",
    is_single_image: "false",
    reviewer_name: "",
    notes: "",
  };
}

export function annotationToForm(anno: DbAnnotation): AnnotationFormState {
  return {
    id: anno.id,
    start_filename: anno.start_filename,
    end_filename: anno.end_filename,
    camera_location: anno.camera_location,
    camera_unit: anno.camera_unit,
    retrieval_date: anno.retrieval_date,
    category: anno.category,
    species: anno.species,
    age: anno.age,
    banded: anno.banded,
    behavior: anno.behavior,
    quality: anno.quality || "",
    sequence_start_time: anno.sequence_start_time || "",
    sequence_end_time: anno.sequence_end_time || "",
    is_single_image: anno.is_single_image || "false",
    reviewer_name: anno.reviewer_name,
    notes: anno.notes || "",
  };
}

export function categoryBadgeClass(category: string): string {
  const normalized = category.toLowerCase();
  if (normalized === "seabird" || normalized === "predator" || normalized === "native_bird" || normalized === "quality") {
    return normalized;
  }
  return "default-category";
}

export function downloadAnnotationsCsv(rowsToExport: DbAnnotation[], filenamePrefix = "supabase-annotations") {
  if (!rowsToExport.length) return;
  const columns = [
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
    "Created At",
  ];
  const header = columns.join(",");
  const rows = rowsToExport.map((anno) =>
    [
      anno.start_filename,
      anno.end_filename,
      anno.camera_location,
      anno.camera_unit,
      anno.retrieval_date,
      anno.category,
      anno.species,
      anno.age,
      anno.banded,
      anno.behavior,
      anno.quality || "",
      anno.sequence_start_time || "",
      anno.sequence_end_time || "",
      anno.is_single_image,
      anno.reviewer_name,
      anno.notes || "",
      anno.created_at || "",
    ]
      .map((val) => `"${String(val).replace(/"/g, '""')}"`)
      .join(","),
  );
  const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const downloadLink = document.createElement("a");
  downloadLink.href = objectUrl;
  downloadLink.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  downloadLink.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
