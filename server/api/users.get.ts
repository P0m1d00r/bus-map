import { db } from '@nuxthub/db'

export default defineEventHandler(async () => {
  return await db.query.users.findMany()
})
