import { supabase } from "./supabase";

export interface DbAnnotation {
  id: string;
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
  quality?: string | null;
  sequence_start_time?: string | null;
  sequence_end_time?: string | null;
  is_single_image: string;
  reviewer_name: string;
  notes?: string | null;
  created_at: string;
}

export type AnnotationCursor = Pick<DbAnnotation, "id" | "created_at">;
export type AnnotationFilters = {
  cameraUnit: string;
  cameraLocation: string;
  category: string;
  date: string;
  search: string;
};

export const ANNOTATION_PAGE_SIZE = 50;
const SEARCH_COLUMNS = [
  "species",
  "behavior",
  "age",
  "banded",
  "quality",
  "category",
  "reviewer_name",
  "start_filename",
  "end_filename",
  "notes",
  "camera_unit",
  "camera_location",
];

export async function fetchAnnotationPage(filters: AnnotationFilters, cursor: AnnotationCursor | null = null, size = ANNOTATION_PAGE_SIZE) {
  let query = supabase.from("annotations").select("*").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(size + 1);
  if (filters.cameraUnit) query = query.eq("camera_unit", filters.cameraUnit);
  if (filters.cameraLocation) query = query.eq("camera_location", filters.cameraLocation);
  if (filters.category) query = query.eq("category", filters.category);
  if (filters.date) query = query.eq("retrieval_date", filters.date);
  const clauses: string[] = [];
  if (filters.search.trim()) {
    const pattern = JSON.stringify(`%${filters.search.trim().replace(/[\\%_]/g, "\\$&")}%`);
    clauses.push(`or(${SEARCH_COLUMNS.map((column) => `${column}.ilike.${pattern}`).join(",")})`);
  }
  if (cursor) {
    const date = JSON.stringify(cursor.created_at), id = JSON.stringify(cursor.id);
    clauses.push(`or(created_at.lt.${date},and(created_at.eq.${date},id.lt.${id}))`);
  }
  if (clauses.length) query = query.or(`and(${clauses.join(",")})`);
  const { data, error } = await query;
  if (error) throw error;
  return { rows: (data ?? []).slice(0, size) as DbAnnotation[], hasNext: (data?.length ?? 0) > size };
}

export async function fetchReviewedMarkers(batch: import("./review").Batch) {
  const rows: import("./review").Marker[] = [];
  let lastId: string | undefined;
  for (;;) {
    let query = supabase.from("annotations").select("id,start_filename,end_filename,camera_location,camera_unit,retrieval_date,sequence_start_time,sequence_end_time,created_at")
      .eq("camera_location", batch.camera_location).eq("camera_unit", batch.camera_unit)
      .eq("retrieval_date", batch.retrieval_date).order("id").limit(500);
    if (lastId) query = query.gt("id", lastId);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 500) return rows;
    lastId = data[data.length - 1].id;
  }
}
