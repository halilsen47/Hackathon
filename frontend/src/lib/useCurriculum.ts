import { useEffect, useState } from "react";
import { curriculumApi } from "../api/endpoints";
import type { CurriculumTopic, EducationLevel } from "../api/types";

// Müfredat nadiren değişir; aynı istekleri tekrar atmamak için bellekte tutulur.
const subjectCache = new Map<string, Promise<string[]>>();
const topicCache = new Map<string, Promise<CurriculumTopic[]>>();

function cached<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
  let p = cache.get(key);
  if (!p) {
    p = load().catch((e) => { cache.delete(key); throw e; });
    cache.set(key, p);
  }
  return p;
}

/** Kademedeki ders adları: GET /api/curriculum/subjects?level= */
export function useSubjects(level: EducationLevel | undefined): string[] {
  const [data, setData] = useState<{ key: string; list: string[] }>({ key: "", list: [] });
  const key = level ?? "";
  useEffect(() => {
    let alive = true;
    cached(subjectCache, key, () => curriculumApi.subjects(level))
      .then((list) => { if (alive) setData({ key, list }); })
      .catch(() => { if (alive) setData({ key, list: [] }); });
    return () => { alive = false; };
  }, [key, level]);
  return data.key === key ? data.list : [];
}

/** Kademe + derse ait konular: GET /api/curriculum?level=&subject= */
export function useTopics(level: EducationLevel | undefined, subject: string | undefined): CurriculumTopic[] {
  const [data, setData] = useState<{ key: string; list: CurriculumTopic[] }>({ key: "", list: [] });
  const key = level && subject ? `${level}|${subject}` : "";
  useEffect(() => {
    if (!key) return;
    let alive = true;
    cached(topicCache, key, () => curriculumApi.topics({ level, subject }))
      .then((list) => { if (alive) setData({ key, list }); })
      .catch(() => { if (alive) setData({ key, list: [] }); });
    return () => { alive = false; };
  }, [key, level, subject]);
  return key && data.key === key ? data.list : [];
}
