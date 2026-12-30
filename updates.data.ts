import { loadSiteUpdates } from './scripts/site-updates.mjs'

export interface SiteUpdate {
  hash: string
  date: string
  title: string
  url: string
}

const data: SiteUpdate[] = []

export { data }

export default {
  watch: [],
  load(): SiteUpdate[] {
    return loadSiteUpdates()
  },
}
