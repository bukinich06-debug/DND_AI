/**
 * Models have no `createdAt` column. A Prisma `cuid()` id keeps the creation time
 * in base36 right after the leading `c`.
 */
export const getCreatedAt = (id: string) => new Date(parseInt(id.slice(1, 9), 36)).toISOString();
