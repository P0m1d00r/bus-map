import { z } from 'zod'

export const zUsername = z
  .string({ message: 'username is required' })
  .min(6, { message: 'Username must be at least 6 characters long' })
  .max(32, { message: 'Username must not exceed 32 characters' })
