import { client } from '../../../contracts/generated/admin/client.gen.js'
import { parseBaseUrl } from './base-url'

client.setConfig({ baseUrl: parseBaseUrl(import.meta.env.VITE_API_BASE_URL) })
