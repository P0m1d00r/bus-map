import { bigint, doublePrecision, pgEnum, pgTable, text } from 'drizzle-orm/pg-core'

export const vehicleType = pgEnum('vehicleType', ['bus'])

export const vehicles = pgTable('vehicles', {
  id: text('id').primaryKey(),
  type: vehicleType('type').notNull(),
  routeId: text('routeId').notNull(),
  lat: doublePrecision('lat').notNull(),
  lon: doublePrecision('lon').notNull(),
  bearing: doublePrecision('bearing').notNull(),
  timestamp: bigint('timestamp', { mode: 'number' }).notNull(),
})
