import { bigint, doublePrecision, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

export const vehicleType = pgEnum('vehicleType', ['bus', 'tram'])

export const vehicles = pgTable('vehicles', {
  id: text('id').primaryKey(),
  type: vehicleType('type').notNull(),
  routeId: text('routeId').notNull(),
  lat: doublePrecision('lat').notNull(),
  lon: doublePrecision('lon').notNull(),
  bearing: doublePrecision('bearing').notNull(),
  timestamp: bigint('timestamp', { mode: 'number' }).notNull(),
})

export const gtfsData = pgTable('gtfsData', {
  key: text('key').primaryKey(),
  lastModified: timestamp('lastModified', { withTimezone: true }).notNull(),
})

export const tripData = pgTable('tripData', {
  tripId: text('tripId').primaryKey(),
  key: text('key').notNull(),
  routeId: text('routeId').notNull(),
})
