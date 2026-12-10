import { db } from '@nuxthub/db'
import { eq, lt, or, sql } from 'drizzle-orm'
import { strFromU8, unzipSync } from 'fflate'
import GtfsRealtimeBuildings from 'gtfs-realtime-bindings'
import { gtfsData, tripData, vehicles } from '#server/db/schema.ts'

let isDatabaseUpdateing = false

interface RawData {
  key: string
  data: ArrayBuffer | undefined
  type: 'bus' | 'tram' | undefined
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

interface Tram {
  type: 'tram'
  id: string
  routeId: string
  lat: number
  lon: number
  bearing: number | null | undefined
  timestamp: number | null
}

interface VehicleGroup { key: string, type: 'bus' | 'tram', vehicles: Bus[] | Tram[] }

async function updateDatabase() {
  const data = [
    { key: 'bus-cracow', url: 'https://gtfs.ztp.krakow.pl/VehiclePositions_A.pb', type: 'bus' },
    { key: 'tram-cracow', url: 'https://gtfs.ztp.krakow.pl/VehiclePositions_T.pb', type: 'tram' },
  ]
  const tripsUrls = [
    { key: 'tram-cracow', url: 'https://gtfs.ztp.krakow.pl/GTFS_KRK_T.zip' },
  ]

  for (const tripUrl of tripsUrls) {
    let tripsServerLastModified: Date | undefined
    try {
      const tramTripsFetchHead = await fetch(tripUrl.url, { method: 'HEAD', signal: AbortSignal.timeout(10_000) })
      const date = tramTripsFetchHead.headers.get('last-modified')
      if (date) {
        tripsServerLastModified = new Date(Date.parse(date))
      }
    } catch (err) {
      console.error(err)
    }
    let tripsLocalLastModified
    try {
      tripsLocalLastModified = (await db.query.gtfsData.findFirst({ where: eq(gtfsData.key, tripUrl.key) }))?.lastModified
    } catch (err) {
      console.error(err)
    }
    tripsLocalLastModified ??= new Date(0)
    if (tripsServerLastModified && tripsServerLastModified > tripsLocalLastModified) {
      let tripsRes
      try {
        tripsRes = await fetch(tripUrl.url, { signal: AbortSignal.timeout(60_000) })
      } catch (err) {
        console.error(err)
      }
      if (!(tripsRes && tripsRes.ok)) {
        console.error('error while fetching trips zip')
        continue
      }
      let zip
      try {
        zip = new Uint8Array(await tripsRes.arrayBuffer())
      } catch (err) {
        console.error(err)
        continue
      }
      let files
      try {
        files = unzipSync(zip, {
          filter: file => file.name === 'trips.txt' || file.name === 'routes.txt',
        })
      } catch (err) {
        console.error(err)
        continue
      }
      if (!(files['trips.txt'] && files['routes.txt'])) {
        console.error('no trips.txt or route.txt found in zip file')
        continue
      }
      const tripsFile = strFromU8(files['trips.txt'])
      const routesFile = strFromU8(files['routes.txt'])

      const trips = tripsFile.split(/\r?\n/).slice(1)
      const tripsHead = tripsFile.split(/\r?\n/)[0]
      if (tripsHead) {
        const tripsHeadArray = tripsHead.split(',')
        if (!(tripsHeadArray[0] && tripsHeadArray[1] && tripsHeadArray[0] === 'trip_id' && tripsHeadArray[1] === 'route_id')) {
          console.error('trips.txt properties order changed')
          continue
        }
      } else {
        console.error('trips file empty')
        continue
      }

      const routes = routesFile.split(/\r?\n/).slice(1)
      const routesHead = routesFile.split(/\r?\n/)[0]
      if (routesHead) {
        const routesHeadArray = routesHead.split(',')
        if (!(routesHeadArray[0] && routesHeadArray[2] && routesHeadArray[0] === 'route_id' && routesHeadArray[2] === 'route_short_name')) {
          console.error('routes.txt properties order changed')
          continue
        }
      } else {
        console.error('routes file empty')
        continue
      }
      const routesShort: { routeId: string, routeShortName: string }[] = []
      const tripsShort: { tripId: string, routeId: string }[] = []

      for (const trip of trips) {
        const tripArray = trip.split(',')
        if (tripArray[0] && tripArray[1]) {
          const tripId = tripArray[0]
          const routeId = tripArray[1]
          tripsShort.push({ tripId, routeId })
        }
      }
      for (const route of routes) {
        const routeArray = route.split(',')
        if (routeArray[0] && routeArray[2]) {
          const routeId = routeArray[0]
          const routeShortName = routeArray[2].replaceAll('\"', '')
          routesShort.push({ routeId, routeShortName })
        }
      }

      const routeToLine = new Map(routesShort.map(r => [r.routeId, r.routeShortName]))
      const tripToLine = new Map(tripsShort.map(t => [t.tripId, routeToLine.get(t.routeId)]))
      try {
        await db.delete(tripData).where(eq(tripData.key, tripUrl.key))
      } catch (err) {
        console.error(err)
        continue
      }
      try {
        const dbTrips = tripsShort.map(t => ({
          tripId: t.tripId,
          key: tripUrl.key,
          routeId: tripToLine.get(t.tripId) ?? '',
        }))
        const chunk = 5000
        for (let i = 0; i < dbTrips.length; i += chunk) {
          await db
            .insert(tripData)
            .values(dbTrips.slice(i, i + chunk))
            .onConflictDoUpdate({
              target: tripData.tripId,
              set: {
                key: sql`excluded.key`,
                routeId: sql`excluded."routeId"`,
              },
            })
        }
      } catch (err) {
        console.error(err)
        continue
      }

      try {
        await db.insert(gtfsData).values({
          key: tripUrl.key,
          lastModified: tripsServerLastModified,
        }).onConflictDoUpdate({ target: gtfsData.key, set: { lastModified: tripsServerLastModified } })
      } catch (err) {
        console.error(err)
      }
    }
  }
  const rawDataArray: RawData[] = []
  for (const source of data) {
    let res
    let rawData
    try {
      res = await fetch(source.url, { signal: AbortSignal.timeout(10_000) })
      try {
        rawData = await res.arrayBuffer()
      } catch (err) {
        console.error(err)
      }
    } catch {
      rawDataArray.push({ key: source.key, data: undefined, type: undefined })
      continue
    }
    if (!res.ok) {
      rawDataArray.push({ key: source.key, data: undefined, type: undefined })
      continue
    }
    if (source.type === 'bus') {
      rawDataArray.push({ key: source.key, data: rawData, type: 'bus' })
    } else if (source.type === 'tram') {
      rawDataArray.push({ key: source.key, data: rawData, type: 'tram' })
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
      } else if (rawData.type === 'tram') {
        let trips: { key: string, tripId: string, routeId: string }[] = []
        try {
          trips = await db.query.tripData.findMany({ where: eq(tripData.key, rawData.key) })
        } catch (err) {
          console.error(err)
          continue
        }
        const tripsToLineNumber = new Map(trips.map(t => [t.tripId, t.routeId]))
        const parsedVehicles: Tram[] = []
        for (const entity of data.entity) {
          const v = entity.vehicle
          if (!(v?.vehicle?.id && v?.position && v?.trip?.tripId && v.vehicle.licensePlate)) {
            continue
          }
          const lineNumber = tripsToLineNumber.get(v.trip.tripId)
          if (!lineNumber) {
            console.warn('skipping tram due to lack of lineNumber')
            continue
          }
          const vehicle: Tram = {
            type: 'tram',
            id: v.vehicle.licensePlate,
            routeId: lineNumber,
            lat: v.position.latitude,
            lon: v.position.longitude,
            bearing: v.position.bearing,
            timestamp: v.timestamp != null ? Number(v.timestamp) : null,
          }
          parsedVehicles.push(vehicle)
        }
        vehicleData.push({ key: rawData.key, type: 'tram', vehicles: parsedVehicles })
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

async function startDatabaseUpdate() {
  if (!isDatabaseUpdateing) {
    isDatabaseUpdateing = true
    try {
      await updateDatabase()
    } catch (err) {
      console.error('UPDATE DATABASE FAIL', err)
    } finally {
      isDatabaseUpdateing = false
    }
  }
}
export default defineNitroPlugin(() => {
  startDatabaseUpdate()
  setInterval(startDatabaseUpdate, 30_000)
})
