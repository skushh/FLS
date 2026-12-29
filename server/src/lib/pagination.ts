export type Page<T> = { items: T[]; page: number; pageSize: number; total: number };

export const offsetOf = (page: number, pageSize: number) => (page - 1) * pageSize;

export const toPage = <T>(items: T[], total: number, page: number, pageSize: number): Page<T> => ({
  items,
  page,
  pageSize,
  total,
});

/** Escapes % and _ so user input in LIKE searches is matched literally. */
export const likeEscape = (s: string) => `%${s.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
