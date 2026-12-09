import GtfsRealtimeBuildings from 'gtfs-realtime-bindings'

interface RawData {
  key: string
  data: ArrayBuffer | undefined
  type: 'bus' | undefined
}

interface Bus {
  type: 'bus'
  id: string
  tripId: string
  lat: number
  lon: number
  bearing: number | null | undefined
  timestamp: number | null | undefined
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
      res = await fetch(source.url)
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
        const vehicles: Bus[] = []
        for (const entity of data.entity) {
          const v = entity.vehicle
          if (!(v?.vehicle?.id && v?.position && v?.trip?.tripId)) {
            continue
          }
          const vehicle: Bus = {
            type: 'bus',
            id: v.vehicle.id,
            tripId: v.trip.tripId,
            lat: v.position.latitude,
            lon: v.position.longitude,
            bearing: v.position.bearing,
            timestamp: Number(v.timestamp),
          }
          vehicles.push(vehicle)
        }
        vehicleData.push({ key: rawData.key, type: 'bus', vehicles })
      }
    }
  }
  // TODO: add db to store it
}

export default defineNitroPlugin(() => {
  updateDatabase()
  setInterval(updateDatabase, 15_000)
})
