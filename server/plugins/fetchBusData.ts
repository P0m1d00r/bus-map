import { db } from '@nuxthub/db'
import { eq, lt, or } from 'drizzle-orm'
import GtfsRealtimeBuildings from 'gtfs-realtime-bindings'
import { vehicles } from '#server/db/schema.ts'

interface RawData {
  key: string
  data: ArrayBuffer | undefined
  type: 'bus' | undefined
}

interface Bus {
  type: 'bus'
  id: string
  routeId: string
  lat: number
  lon: number
  bearing: number | null | undefined
  timestamp: number | null
}

interface VehicleGroup { key: string, type: 'bus', vehicles: Bus[] }

async function updateDatabase() {
  const data = [
    { key: 'bus-cracow', url: 'https://gtfs.ztp.krakow.pl/VehiclePositions_A.pb', type: 'bus' },
  ]

  const rawDataArray: RawData[] = []
  for (const source of data) {
    let res
    let rawData
    try {
      res = await fetch(source.url, { signal: AbortSignal.timeout(10_000) })
      rawData = await res.arrayBuffer()
    } catch {
      rawDataArray.push({ key: source.key, data: undefined, type: undefined })
      continue
    }
    if (!res.ok) {
      rawDataArray.push({ key: source.key, data: undefined, type: undefined })
      continue
    }
    // add elifs when adding trams
    if (source.type === 'bus') {
      rawDataArray.push({ key: source.key, data: rawData, type: 'bus' })
    } else {
      rawDataArray.push({ key: source.key, data: rawData, type: undefined })
    }
  }

  const vehicleData: VehicleGroup[] = []

  for (const rawData of rawDataArray) {
    if (rawData.data !== undefined) {
      const bytes = new Uint8Array(rawData.data)
      let data
      try {
        data = GtfsRealtimeBuildings.transit_realtime.FeedMessage.decode(bytes)
      } catch {
        continue
      }
      if (rawData.type === 'bus') {
        const parsedVehicles: Bus[] = []
        for (const entity of data.entity) {
          const v = entity.vehicle
          if (!(v?.vehicle?.id && v?.position && v?.trip?.routeId && v.vehicle.licensePlate)) {
            continue
          }
          const vehicle: Bus = {
            type: 'bus',
            id: v.vehicle.licensePlate,
            routeId: v.trip.routeId,
            lat: v.position.latitude,
            lon: v.position.longitude,
            bearing: v.position.bearing,
            timestamp: v.timestamp != null ? Number(v.timestamp) : null,
          }
          parsedVehicles.push(vehicle)
        }
        vehicleData.push({ key: rawData.key, type: 'bus', vehicles: parsedVehicles })
      }
    }
  }
  const now = Math.floor(Date.now() / 1000)
  for (const vehicleList of vehicleData) {
    const type = vehicleList.type
    for (const vehicle of vehicleList.vehicles) {
      if (vehicle.id) {
        try {
          await db.insert(vehicles).values({
            id: vehicle.id,
            type,
            routeId: vehicle.routeId,
            lat: vehicle.lat,
            lon: vehicle.lon,
            bearing: vehicle.bearing ?? 0,
            timestamp: vehicle.timestamp ?? now,
          }).onConflictDoUpdate({
            target: vehicles.id,
            set: {
              type,
              routeId: vehicle.routeId,
              lat: vehicle.lat,
              lon: vehicle.lon,
              bearing: vehicle.bearing ?? 0,
              timestamp: vehicle.timestamp ?? now,
            },
          })
        } catch (error) {
          console.error(error)
        }
      }
    }
  }
  try {
    await db.delete(vehicles).where(or(eq(vehicles.lon, 0), eq(vehicles.lat, 0)))
    await db.delete(vehicles).where(lt(vehicles.timestamp, now - 600))
  } catch (error) {
    console.error(error)
  }
}

export default defineNitroPlugin(() => {
  updateDatabase()
  setInterval(updateDatabase, 30_000)
})
